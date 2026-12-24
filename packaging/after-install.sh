#!/bin/bash
# Runs as root when the .deb is installed. Replaces electron-builder's own script
# (app-builder-lib/templates/linux/after-install.tpl), so it keeps the parts of it
# that Chromium's sandbox needs.

app=/opt/skyhand

in_chroot() {
    command -v ischroot >/dev/null && ischroot
}

ln -sf "$app/skyhand" /usr/bin/skyhand

# Without user namespaces the sandbox needs its setuid helper.
if [ -L /proc/self/ns/user ] && unshare --user true; then
    chmod 0755 "$app/chrome-sandbox" || true
else
    chmod 4755 "$app/chrome-sandbox" || true
fi

# Ubuntu 24.04 and newer allow user namespaces only to programs with a profile.
# Older versions cannot parse this one and do not need it.
if apparmor_status --enabled >/dev/null 2>&1; then
    profile=/etc/apparmor.d/skyhand
    if apparmor_parser --skip-kernel-load --debug "$app/resources/apparmor-profile" >/dev/null 2>&1; then
        cp -f "$app/resources/apparmor-profile" "$profile"
        if ! in_chroot; then
            apparmor_parser --replace --write-cache --skip-read-cache "$profile" || true
        fi
    fi
fi

if command -v update-desktop-database >/dev/null; then
    update-desktop-database /usr/share/applications || true
fi

if in_chroot; then
    exit 0 # /dev and the kernel belong to the host
fi

# Apply the udev rule now, so that no restart is needed.
modprobe uinput 2>/dev/null || true
if command -v udevadm >/dev/null; then
    udevadm control --reload 2>/dev/null || true
    udevadm trigger --sysname-match=uinput 2>/dev/null || true
fi

exit 0
