# Arkael Clipper

🇬🇧 English · [🇮🇩 Bahasa Indonesia](README.id.md)

A small web app that cuts a video into vertical 9:16 clips. It runs on your Android phone
inside **Termux** (Node.js + `yt-dlp` + `ffmpeg`) and is opened from a browser through a
Cloudflare tunnel.

## Install (from scratch, in Termux)

Use Termux from F-Droid or GitHub (the old Play Store version is outdated).

```bash
# 1. Storage permission (optional, to read/write the Download folder)
termux-setup-storage

# 2. Update packages
pkg update && pkg upgrade -y

# 3. Install requirements
pkg install -y git nodejs python ffmpeg cloudflared
pip install yt-dlp

# 4. Get the project
git clone https://github.com/Arkael-Dev/Arkael-Cliper.git ~/clipweb
cd ~/clipweb

# 5. Install Node dependencies
npm install
```

## Run

```bash
cd ~/clipweb
yt-dlp --help 2>/dev/null | grep -q -- '--js-runtimes' && export YTDLP_JS=1
(nohup node server.js > server.log 2>&1 &)
termux-wake-lock
cloudflared tunnel --url http://localhost:3000
```

Open the `https://xxxx.trycloudflare.com` address printed in the terminal.
The address **changes every time** you restart the tunnel.

Health check: `curl -s localhost:3000/api/health`

## Stop

```bash
pkill -f "node server.js"; pkill cloudflared
```

## Update

```bash
cd ~/clipweb
git pull
npm install
```

Then run it again as shown in "Run".

## Security notes

- The **VPS / RDP manual** panel stores entries, including passwords, as plain text in
  `vps.json`, and the tunnel address is public with no login. **Do not store real VPS
  passwords there.**
- `vps.json`, `server.log`, `out/` and `node_modules/` are listed in `.gitignore` so they
  are not uploaded to GitHub.
- Never commit a GitHub token to the repository.

## Limitations

- Cloudflare quick tunnels (no account) have no uptime guarantee.
- The app needs a running Node server, so it **cannot** be hosted on GitHub Pages and is not
  suited to run permanently on GitHub Actions. For always-on hosting, use a VPS.
- Only download and process content you have the right to use.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Download fails | `pip install -U yt-dlp` |
| Tunnel address does not open | Wait a moment, or restart `cloudflared` |
| Port 3000 already in use | `pkill -f "node server.js"`, then start again |
| Termux stops when the screen is off | Run `termux-wake-lock` and disable battery optimization for Termux |

## License

[MIT](LICENSE) © 2026 Arkael-Dev
