#!/usr/bin/env bash
# Arkael Clipper - pasang otomatis di VPS Ubuntu/Debian (server + login + tunnel Cloudflare)
# Opsional notifikasi Telegram: tambahkan TG_TOKEN='...' TG_CHAT='...' setelah PASS=...
# Pakai:  curl -fsSL https://raw.githubusercontent.com/Arkael-Dev/Arkael-Cliper/main/install-vps.sh | sudo env PASS='KataSandiWeb' bash
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan sudo."; exit 1; }
[ -n "${PASS:-}" ] || { echo "Isi PASS dulu, contoh: sudo env PASS='KataSandiWeb' bash install-vps.sh"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "==> Memasang paket"
apt-get update
apt-get install -y git ffmpeg python3-pip curl caddy cmake build-essential
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
pip install -U yt-dlp --break-system-packages
if ! command -v cloudflared >/dev/null; then
  curl -fL -o /tmp/cf.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
  dpkg -i /tmp/cf.deb
fi

echo "==> Memasang aplikasi"
id clip >/dev/null 2>&1 || useradd -m clip
su - clip -c "rm -rf clipweb && git clone https://github.com/Arkael-Dev/Arkael-Cliper.git clipweb && cd clipweb && npm ci"
echo "==> Memasang whisper.cpp (subtitle per kata)"
su - clip -c "bash clipweb/install-whisper.sh" || echo "Whisper gagal dipasang, jalankan manual: su - clip -c 'bash clipweb/install-whisper.sh'"

echo "==> Membuat layanan"
cat >/etc/systemd/system/clipweb.service <<'EOF'
[Unit]
Description=Arkael Clipper
After=network.target
[Service]
User=clip
WorkingDirectory=/home/clip/clipweb
Environment=YTDLP_JS=1
ExecStart=/usr/bin/node server.js
Restart=always
[Install]
WantedBy=multi-user.target
EOF

HASH=$(caddy hash-password --plaintext "$PASS")
cat >/etc/caddy/Caddyfile <<EOF
{
  auto_https off
}
http://:8080 {
  bind 127.0.0.1
  basicauth {
    arkael $HASH
  }
  reverse_proxy localhost:3000
}
EOF

cat >/etc/systemd/system/cftunnel.service <<'EOF'
[Unit]
Description=Cloudflare quick tunnel
After=network-online.target clipweb.service
[Service]
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8080
Restart=always
[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now clipweb
systemctl restart caddy
systemctl enable --now cftunnel

echo "==> Pembersihan otomatis (hasil render lebih dari 24 jam dihapus)"
apt-get install -y cron
cat >/etc/cron.d/clipweb-clean <<'EOF'
0 * * * * root find /home/clip/clipweb/out -type f -mmin +1440 -delete 2>/dev/null
EOF

if [ -n "${TG_TOKEN:-}" ] && [ -n "${TG_CHAT:-}" ]; then
  echo "==> Notifikasi Telegram"
  umask 077
  printf 'TG_TOKEN=%s\nTG_CHAT=%s\n' "$TG_TOKEN" "$TG_CHAT" >/etc/clipweb.env
  chmod 600 /etc/clipweb.env
  umask 022
  cat >/usr/local/bin/cf-notify.sh <<'EOF'
#!/usr/bin/env bash
STATE=/var/lib/clipweb/last_url
mkdir -p /var/lib/clipweb
while true; do
  URL=$(journalctl -u cftunnel --no-pager -o cat 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1)
  if [ -n "$URL" ] && [ "$URL" != "$(cat "$STATE" 2>/dev/null)" ]; then
    if curl -fsS -m 20 "https://api.telegram.org/bot${TG_TOKEN}/sendMessage" \
        --data-urlencode "chat_id=${TG_CHAT}" \
        --data-urlencode "text=Arkael Clipper - alamat web baru:
$URL
Login: username arkael" >/dev/null; then
      echo "$URL" >"$STATE"
    fi
  fi
  sleep 20
done
EOF
  chmod 755 /usr/local/bin/cf-notify.sh
  cat >/etc/systemd/system/cfnotify.service <<'EOF'
[Unit]
Description=Kirim alamat tunnel baru ke Telegram
After=network-online.target cftunnel.service
[Service]
EnvironmentFile=/etc/clipweb.env
ExecStart=/usr/local/bin/cf-notify.sh
Restart=always
[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now cfnotify
else
  echo "(TG_TOKEN/TG_CHAT tidak diisi, notifikasi Telegram dilewati)"
fi

if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != "root" ]; then
  echo "==> Skrip deploy untuk GitHub Actions (user: $SUDO_USER)"
  cat >/usr/local/bin/clipweb-deploy <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
su - clip -c "cd clipweb && git pull --ff-only && npm ci"
systemctl restart clipweb
echo "deploy selesai"
EOF
  chown root:root /usr/local/bin/clipweb-deploy
  chmod 755 /usr/local/bin/clipweb-deploy
  echo "$SUDO_USER ALL=(root) NOPASSWD: /usr/local/bin/clipweb-deploy" >/etc/sudoers.d/clipweb-deploy
  chmod 440 /etc/sudoers.d/clipweb-deploy
  visudo -cf /etc/sudoers.d/clipweb-deploy
fi

echo "==> Menunggu alamat tunnel"
sleep 12
curl -s localhost:3000/api/health && echo " server OK"
URL=$(journalctl -u cftunnel --no-pager | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1 || true)
echo
echo "ALAMAT WEB: ${URL:-belum muncul, jalankan: journalctl -u cftunnel --no-pager | tail -20}"
echo "Login: username arkael + kata sandi PASS Anda"
