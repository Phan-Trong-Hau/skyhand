---
title: Install
description: Install the .deb, run the AppImage or set up the source, then check the computer.
group: begin
order: 2
was: install
---

{{#unreleased}}
There is no release yet, so build the packages yourself. You need binutils and the tools under [From source](#source). Quit Skyhand first: the check at the end uses its port.

```sh Build
{{build}}
```
{{/unreleased}}
{{#released}}
Download the .deb or the AppImage, and `SHA256SUMS`, from the [Releases page]({{repo}}/releases) into one folder. This command must print the file's name and `OK`:

```sh Verify
{{verify}}
```
{{/released}}

The packages are not signed. They need neither Python nor Node.js.

## .deb package (recommended) {#deb}

```sh .deb
{{deb}}
```

Then open Skyhand from the app launcher. The package also installs `wl-clipboard` and a udev rule for `/dev/uinput`, the virtual mouse and keyboard.

> With that rule, every program in your login session can simulate a mouse and keyboard.

## AppImage {#appimage}

```sh AppImage
{{appImage}}
```

If `wl-clipboard` or access to `/dev/uinput` is missing, it shows the commands to run. It does not start where user namespaces are blocked, as on Ubuntu 24.04 by default: use the .deb there.

## From source {#source}

You need git, make, [uv](https://docs.astral.sh/uv/), and [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ or 26+ with npm.

```sh Set up
{{source}}
```

This never uses sudo. It prints the commands that do, for you to run:

```sh Access to the mouse and keyboard
{{access}}
```

Then start Skyhand and open the exact link that it prints. The link holds an access code: do not share it.

```sh Check and run
{{run}}
```

## Check the computer {#doctor}

The check prints `ok` or `FAIL` for each point, with what to do. It never prints the API key.

```sh Check, .deb
{{doctorDeb}}
```

```sh Check, AppImage
{{doctorAppImage}}
```

```sh Check, source
{{doctorSource}}
```

From source, the `port` line also fails while Skyhand is running.
