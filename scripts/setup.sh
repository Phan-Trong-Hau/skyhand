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

# What the page's test tools need, the strictest of all.
version="$(node --version)"
IFS=. read -r major minor patch <<<"${version#v}"
if ((major < 22 || major == 23 || major == 25 || (major == 22 && minor < 22) ||
  (major == 22 && minor == 22 && ${patch%%-*} < 2) || (major == 24 && minor < 15))); then
  echo "setup: Node.js $version does not fit: 22.22.2+, 24.15+ or 26+ is needed (see README.md)" >&2
  exit 1
fi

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

Optional, to run Skyhand as a user service:

  mkdir -p ~/.config/systemd/user
  sed "s|@REPO@|$repo|g" "$repo/deploy/skyhand.service" > ~/.config/systemd/user/skyhand.service
  systemctl --user daemon-reload
  systemctl --user enable --now skyhand
  make open
EOT
