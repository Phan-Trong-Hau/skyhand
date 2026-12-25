#!/usr/bin/env bash
# Install the app's dependencies and build the page. Safe to run again.
# It never uses sudo: the privileged steps are printed for you to run.
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

for tool in uv node npm; do
  if ! command -v "$tool" >/dev/null; then
    echo "setup: $tool is not installed (see README.md)" >&2
    exit 1
  fi
done

cd "$repo"
uv sync --locked
cd web
npm ci
npm run build

cat <<'EOT'

Done. Run these yourself if you have not already:

  sudo apt install wl-clipboard
  echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
  sudo udevadm control --reload && sudo udevadm trigger

The udev rule lets every program in your session synthesise input.
EOT

cat <<EOT

Then run: make doctor. The Gemini API key goes in the page's settings, or in "$repo/.env".

Optional, to run skyhand as a user service:

  mkdir -p ~/.config/systemd/user
  sed "s|@REPO@|$repo|g" "$repo/deploy/skyhand.service" > ~/.config/systemd/user/skyhand.service
  systemctl --user daemon-reload
  systemctl --user enable --now skyhand
  make open
EOT
