#!/bin/bash
# Installs, runs, upgrades and removes the finished packages on a clean Ubuntu, as a user would:
#
#   packaging/try-packages.sh dist/packages
#
# It needs docker, and does everything in a container that is thrown away, with no /dev/uinput,
# no display and no port of the host.
set -euo pipefail

if [ "${1:-}" != --inside ]; then
    # Docker's own profiles forbid the user namespaces that Chromium's sandbox is made of.
    exec docker run --rm --security-opt seccomp=unconfined --security-opt apparmor=unconfined \
        -v "$(realpath "$0"):/try.sh:ro" -v "$(realpath "${1:?the folder of the packages}"):/packages:ro" \
        ubuntu:24.04 bash /try.sh --inside /packages
fi
[ -e /.dockerenv ] || exit 1 # it changes the system it runs on
packages=$2

step() { printf '\n== %s\n' "$*"; }
fail() { echo "FAIL  $*" >&2; exit 1; }
as_user() { runuser -u tester -- env HOME=/home/tester XDG_CONFIG_HOME=/home/tester/.config "$@"; }

# Without a display Chromium ends before the checks, so it gets a pretended one.
# Every check must be there, and only what a container cannot have may fail.
doctor() {
    local output
    output=$(as_user "$@" --ozone-platform=headless --doctor 2>&1) && fail "doctor finds a desktop in a container"
    grep -E '^(ok|FAIL|Skyhand) ' <<<"$output" || { echo "$output"; fail "doctor says nothing"; }
    grep -qx "Skyhand $version" <<<"$output" || fail "doctor does not say version $version"
    for name in sandbox wl-copy port; do
        grep -qx "ok    $name" <<<"$output" || fail "doctor: $name"
    done
    for name in wayland uinput api-key; do
        grep -q "^FAIL  $name: " <<<"$output" || fail "doctor does not report $name"
    done
}

# The server of a package answers, serves the page, and ends when it is told to.
healthz() {
    local pid answer
    as_user env GEMINI_API_KEY=made-up "$1" --without-input >/tmp/server.log 2>&1 &
    pid=$!
    for _ in $(seq 100); do
        answer=$(curl -sf http://127.0.0.1:8765/healthz) && break
        sleep 0.2
    done
    [ "$answer" = '{"ok":true}' ] || fail "/healthz: $(sed 's/#[^ ]*/#.../' /tmp/server.log)"
    grep -q '<div id="root">' <<<"$(curl -sf http://127.0.0.1:8765/)" || fail "the page is not served"
    echo "ok    /healthz: $answer"
    pkill -TERM -u tester -x skyhand
    wait "$pid" || fail "the server ended with status $?"
}

installed() { dpkg-query -W -f '${Version}' skyhand; }

deb=$(echo "$packages"/skyhand_*_amd64.deb)
image=$(echo "$packages"/skyhand-*.AppImage)
version=$(dpkg-deb -f "$deb" Version)

step "Prepare: an older version to upgrade from, made of the same files"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -qq -y curl procps >/dev/null
useradd -m tester
dpkg-deb -R "$deb" /tmp/older
sed -i 's/^Version: .*/Version: 0.0.1/' /tmp/older/DEBIAN/control
echo old >/tmp/older/opt/skyhand/only-in-the-old-version
dpkg-deb -Znone -b /tmp/older /tmp/skyhand_0.0.1_amd64.deb >/dev/null
rm -r /tmp/older

step "Install 0.0.1"
apt-get install -qq -y /tmp/skyhand_0.0.1_amd64.deb >/tmp/apt.log 2>&1 || { cat /tmp/apt.log; fail install; }
[ "$(installed)" = 0.0.1 ] || fail "0.0.1 is not installed"
[ -e /opt/skyhand/only-in-the-old-version ] || fail "the old version is not there"

step "Upgrade to $version"
as_user mkdir -p /home/tester/.config/skyhand
as_user sh -c 'echo vi > /home/tester/.config/skyhand/language'
apt-get install -y "$deb" >/tmp/apt.log 2>&1 || { cat /tmp/apt.log; fail upgrade; }
grep -iE 'warning|error|skyhand:' /tmp/apt.log || true
[ "$(installed)" = "$version" ] || fail "$version is not installed"
[ ! -e /opt/skyhand/only-in-the-old-version ] || fail "the old version's files are still there"
[ "$(cat /home/tester/.config/skyhand/language)" = vi ] || fail "the user's settings are gone"
rm -r /home/tester/.config/skyhand
[ "$(readlink /usr/bin/skyhand)" = /opt/skyhand/skyhand ] || fail "no command skyhand"
[ -e /usr/lib/udev/rules.d/60-skyhand-uinput.rules ] || fail "no udev rule"
dpkg --verify skyhand | grep -v 'chrome-sandbox' && fail "installed files differ from the package"
for name in LICENSE.txt THIRD_PARTY_NOTICES.txt LICENSES.chromium.html; do
    [ -s "/opt/skyhand/$name" ] || fail "no $name"
done
missing=$(find /opt/skyhand -type f \( -name '*.so*' -o -name skyhand \) -exec ldd {} + 2>/dev/null | grep 'not found' | sort -u) || true
[ -z "$missing" ] || fail "libraries not found: $missing"

step "Run the .deb"
doctor skyhand
healthz /opt/skyhand/resources/sidecar/skyhand

step "Remove the .deb"
apt-get remove -y skyhand >/tmp/apt.log 2>&1 || { cat /tmp/apt.log; fail remove; }
grep 'skyhand:' /tmp/apt.log || true
for path in /opt/skyhand /usr/bin/skyhand /etc/apparmor.d/skyhand /usr/lib/udev/rules.d/60-skyhand-uinput.rules; do
    [ ! -e "$path" ] && [ ! -L "$path" ] || fail "$path is left"
done
find /etc /opt /usr -xdev \( -type f -o -type l \) | grep -i skyhand && fail "files are left"
apt-get purge -y skyhand >/dev/null 2>&1 || fail purge
echo "ok    nothing of Skyhand is left"

step "Run the AppImage"
cp "$image" /home/tester/skyhand.AppImage
chmod 755 /home/tester/skyhand.AppImage
export APPIMAGE_EXTRACT_AND_RUN=1 # a container has no FUSE
doctor /home/tester/skyhand.AppImage
(cd /tmp && /home/tester/skyhand.AppImage --appimage-extract >/dev/null && chmod -R a+rX squashfs-root)
healthz /tmp/squashfs-root/resources/sidecar/skyhand

printf '\nok    %s: install, upgrade, run and removal\n' "$version"
