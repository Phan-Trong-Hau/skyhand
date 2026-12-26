# Skyhand

**English** · [Tiếng Việt](README.vi.md)

An assistant that controls your computer by voice, for Pop!_OS COSMIC (Wayland).
Gemini Live hears you and sees your screen; Skyhand moves the real mouse and presses real keys.

> **Data leaves your computer.** Your voice, the messages you type, pictures of your whole screen and, on COSMIC, the name and
> title of the active window are sent to Google. On the free tier, Google uses them to improve its products. Before you start,
> close your password manager, `.env` files and private conversations.

> **Stay at the computer while control is on.** The AI can misunderstand you, miss, or be misled by text on the screen.
> At the Full level it also deletes, sends and pays without asking. See the [remaining risks](site/docs/en/safety-model.md#risks).

> **Wayland only, and best with one monitor.** On COSMIC Skyhand can work with several, one at a time, but that has not been tried on real monitors yet. Elsewhere control stays off with more than one. Do not use Skyhand on X11: the app may share your screen
> without asking, and does not prevent this itself.

**[Documentation](site/docs/en/index.md)**: [permission levels](site/docs/en/permissions.md) ·
[approval](site/docs/en/approval.md) · [stop](site/docs/en/stop.md) · [privacy](site/docs/en/privacy.md) ·
[safety model](site/docs/en/safety-model.md) · [configuration](site/docs/en/configuration.md) · [commands](site/docs/en/commands.md)

## Install

> **No release yet.** The [Releases page](https://github.com/Phan-Trong-Hau/skyhand/releases) is empty until the first one is out.
> Until then, [build the packages yourself](#build-the-packages-yourself).

You need an x86-64 computer with a Wayland session, and a [Gemini API key](#first-run). A microphone is optional.
The packages have been tried only on Pop!_OS 24.04 (COSMIC).

### Download and verify

From the [Releases page](https://github.com/Phan-Trong-Hau/skyhand/releases) take the `.deb` or the AppImage, and `SHA256SUMS`, into one folder:

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

It must print the name of your file and `OK`. The packages are not signed.

### `.deb` (recommended)

```sh
sudo apt install ./skyhand_0.1.0_amd64.deb
```

Then open **Skyhand** from the app launcher. The package also installs `wl-clipboard` and a udev rule for uinput: from then on
*every* program in your login session can simulate a mouse and keyboard.

### AppImage

```sh
chmod +x skyhand-0.1.0.AppImage
./skyhand-0.1.0.AppImage
```

If `wl-clipboard` or [access to uinput](#access-to-uinput) is missing, it shows the commands to run. It does not run where user
namespaces are blocked, as on Ubuntu 24.04 by default: use the `.deb` there.

### Build the packages yourself

You need `binutils` and the tools of [Run from source](#run-from-source). Quit Skyhand first: the check at the end uses its port.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup
make package CHECK_FLAGS=--without-input
cd dist/packages
```

### First run

1. Create a key at <https://aistudio.google.com/apikey> and paste it in **Settings**, the gear at the top right.
2. Choose the [permission level](site/docs/en/permissions.md) with the button beside it. **When needed** is the default; **Ask for everything** is the most careful.
3. In COSMIC's keyboard settings, add an emergency stop: a custom shortcut that runs `skyhand --stop`. With the AppImage or from source it runs this instead:

   ```sh
   curl -X POST http://127.0.0.1:8765/api/stop
   ```

4. Press **Start** and say or type what you want. Turn on **Allow control** when Skyhand may use the mouse and keyboard.

On COSMIC the app sees the whole screen as soon as you press **Start**, without a dialog.

To stop, press **STOP** or `Esc` in the window, say "stop", or use your shortcut. Saying "stop" does nothing while the microphone is off or the window says "Reconnecting".
A session also [ends by itself](site/docs/en/sessions.md#idle) after 5 minutes without you and without an action.

### Check the computer

| Installed as | Command |
| --- | --- |
| `.deb` | `skyhand --doctor` |
| AppImage | `./skyhand-0.1.0.AppImage --doctor` |
| source | `make doctor` |

It prints `ok` or `FAIL` for each point, with what to do, and never the API key.
If port 8765 is in use, another Skyhand is running; the service stops with `systemctl --user stop skyhand`.

### Update

Choose **Quit** in the tray menu first. Your key, settings and history stay.

- `.deb`: install the new one over the old one.
- AppImage: replace the file.
- Source: `git pull`, then `make setup`.

### Uninstall

- `.deb`: `sudo apt remove skyhand`, then **restart the computer**: a program that has already opened uinput keeps it until it ends.
- AppImage: delete the file. If you added the udev rule, run `sudo rm /etc/udev/rules.d/60-skyhand-uinput.rules` and restart.
- Source: delete the folder, and the udev rule as above. If you installed the [service](site/docs/en/configuration.md#service), first run
  `systemctl --user disable --now skyhand` and delete `~/.config/systemd/user/skyhand.service`.

`~/.config/skyhand` (key and settings) and `~/.local/share/skyhand` (history and [traces](site/docs/en/privacy.md#trace), not encrypted) stay until you delete them.

Something does not work? See [Troubleshooting](site/docs/en/troubleshooting.md). Never post your API key or the link that Skyhand prints.

## Run from source

You need git, make, [uv](https://docs.astral.sh/uv/) and [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ or 26+ with npm.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup    # never runs sudo; prints the commands that need it
```

### Access to uinput

Install `wl-clipboard` with `sudo apt install wl-clipboard`, and add the udev rule. After that, *every* program in your login session can
simulate a mouse and keyboard.

```sh
echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
sudo udevadm control --reload && sudo udevadm trigger
```

### Run

```sh
make doctor   # is the computer ready?
make run      # prints the link to open in your browser
```

Open the exact link that it prints and do not share it: it holds an access code. Share your **entire screen**, not a window or a tab,
or clicks land in the wrong place.

## Development

```sh
make dev      # rebuilds the page on change; restart it after changing Python
make lint test build
make app      # runs the desktop app from source
make package  # builds the .deb and the AppImage into dist/packages, then checks them
```

See [CONTRIBUTING.md](CONTRIBUTING.md), [testing](site/docs/en/develop.md), [SECURITY.md](SECURITY.md) and [CHANGELOG.md](CHANGELOG.md). MIT license.
