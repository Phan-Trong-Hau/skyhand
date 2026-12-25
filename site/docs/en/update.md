---
title: Update and uninstall
description: Move to a new version, or remove skyhand and what it leaves behind.
group: begin
order: 4
---

## Update {#update}

skyhand does not look for new versions. Choose **Quit** in the tray menu, then install the new .deb over the old one or replace the AppImage. Your key, settings and history stay. From source:

```sh Update from source
{{updateSource}}
```

## Uninstall {#uninstall}

Remove the .deb, then restart the computer: a program that has already opened the virtual mouse and keyboard keeps them until it ends.

```sh Uninstall the .deb
{{removeDeb}}
```

For the AppImage or the source, delete the file or the folder. If you added the udev rule by hand, remove it and restart:

```sh Remove the udev rule
{{removeRule}}
```

`~/.config/skyhand` (key and settings) and `~/.local/share/skyhand` (history) stay until you delete them.
