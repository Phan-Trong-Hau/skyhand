#!/bin/bash
# Runs as root after the .deb is removed, and between the versions of an upgrade.

case "$1" in
remove | purge) ;;
*) exit 0 ;;
esac

if [ "$(readlink /usr/bin/skyhand)" = /opt/skyhand/skyhand ]; then
    rm -f /usr/bin/skyhand
fi

profile=/etc/apparmor.d/skyhand
if [ -f "$profile" ]; then
    if apparmor_status --enabled >/dev/null 2>&1; then
        apparmor_parser --remove "$profile" || true
    fi
    rm -f "$profile"
fi

if command -v udevadm >/dev/null; then
    udevadm control --reload 2>/dev/null || true
    udevadm trigger --sysname-match=uinput 2>/dev/null || true
fi

exit 0
