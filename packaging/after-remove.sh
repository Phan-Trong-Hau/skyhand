#!/bin/bash
# Runs as root after the .deb is removed, and between the versions of an upgrade.

case "$1" in
remove | purge) ;;
*) exit 0 ;;
esac

if [ "$(readlink /usr/bin/skyhand)" = /opt/skyhand/skyhand ]; then
    rm -f /usr/bin/skyhand
fi

in_chroot() {
    command -v ischroot >/dev/null && ischroot
}

profile=/etc/apparmor.d/skyhand
if [ -f "$profile" ]; then
    if ! in_chroot && apparmor_status --enabled >/dev/null 2>&1; then
        apparmor_parser --remove "$profile" || true
    fi
    rm -f "$profile"
fi

if in_chroot; then
    exit 0 # /dev belongs to the host
fi

# udev does not take back what its uaccess tag gave. Another rule, such as one
# that the user or Steam added, may still give it: then it is not ours to take.
other=$(grep -lsE '^[^#]*uinput.*uaccess' /etc/udev/rules.d/*.rules /run/udev/rules.d/*.rules \
    /usr/local/lib/udev/rules.d/*.rules /usr/lib/udev/rules.d/*.rules)
if [ -n "$other" ]; then
    echo "skyhand: programs in your session can still use /dev/uinput, because of:"
    echo "$other"
elif [ -e /dev/uinput ]; then
    # With an access list the group bits are its mask: chmod alone would only hide the
    # entries. Without setfacl that has to do.
    if command -v setfacl >/dev/null; then
        setfacl -b /dev/uinput || true
    fi
    chmod 0600 /dev/uinput || true
    rm -f /run/udev/static_node-tags/uaccess/uinput
    echo "skyhand: access to /dev/uinput was taken back. Programs that already opened it keep it: restart the computer to end that."
fi

if command -v udevadm >/dev/null; then
    udevadm control --reload 2>/dev/null || true
    udevadm trigger --sysname-match=uinput 2>/dev/null || true
fi

exit 0
