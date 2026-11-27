#!/usr/bin/env bash
# Arkael Clipper - pasang otomatis di VPS Ubuntu/Debian (server + login + tunnel Cloudflare)
# Pakai:  curl -fsSL https://raw.githubusercontent.com/Arkael-Dev/Arkael-Cliper/main/install-vps.sh | sudo env PASS='KataSandiWeb' bash
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan sudo."; exit 1; }
[ -n "${PASS:-}" ] || { echo "Isi PASS dulu, contoh: sudo env PASS='KataSandiWeb' bash install-vps.sh"; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "==> Memasang paket"
apt-get update
apt-get install -y git ffmpeg python3-pip curl caddy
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
http://127.0.0.1:8080 {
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

echo "==> Menunggu alamat tunnel"
sleep 12
curl -s localhost:3000/api/health && echo " server OK"
URL=$(journalctl -u cftunnel --no-pager | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -1 || true)
echo
echo "ALAMAT WEB: ${URL:-belum muncul, jalankan: journalctl -u cftunnel --no-pager | tail -20}"
echo "Login: username arkael + kata sandi PASS Anda"
