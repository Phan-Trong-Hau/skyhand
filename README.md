# skyhand

**English** · [Tiếng Việt](README.vi.md)

An assistant that controls your computer by voice, for Pop!_OS COSMIC (Wayland) with one monitor.
Install it as an app (`.deb`, AppImage) or run it from source in a browser.
skyhand sends the sound of your microphone and pictures of your screen (at most 1 per second, and one more right after each action) to Gemini Live.
It moves the mouse and presses keys through virtual uinput devices.

> **Data leaves your computer.** Your voice, the messages you type, the name and title of the active window (after each action, on COSMIC) and pictures of your
> whole screen are sent to Google. On the free plan, Google uses them to improve its products. Before you start a session,
> close your password manager, `.env` files and private conversations.

> **One monitor only.** The virtual pointer belongs to no monitor, so with several it may click on another one than
> in the picture you approved. The page therefore does not let you turn control on, and turns it off if you plug in another monitor. Listening, watching and answering still
> work, but in the app on COSMIC skyhand watches only one monitor and you cannot choose which. This check relies on Chromium
> (which the desktop app uses) and, in the app on COSMIC, also on the skyhand server. A browser that does not report the number of monitors gives no protection.

> **Wayland only.** X11 has no dialog for choosing a screen, so the app may share your screen
> without asking. Do not use skyhand in an X11 session; it does not yet prevent this itself.

## Install

> **No release yet.** The [Releases page](https://github.com/Phan-Trong-Hau/skyhand/releases) is empty until the first one is out. Until then,
> [build the packages yourself](#build-the-packages-yourself): you get the same two files, in `dist/packages`, and the rest below applies as it is.

| Way | For whom | Needs |
| --- | --- | --- |
| [`.deb`](#deb-recommended) (recommended) | Pop!_OS 24.04 | administrator rights once |
| [AppImage](#appimage) | to try it without installing a package | two commands with `sudo`, if something is missing |
| [Source](#run-from-source) | to change the code, or run it in a browser | git, make, uv, Node.js |

**Requirements:** an x86-64 computer with a Wayland session and one monitor, internet, and a [Gemini API key](#api-key). A microphone is optional: you can type.
The packages have been tried only on Pop!_OS 24.04 (COSMIC), and need neither Python nor Node.js.

### Download and verify

From the [Releases page](https://github.com/Phan-Trong-Hau/skyhand/releases) take the `.deb` **or** the AppImage, and `SHA256SUMS`, into one folder. Then, in that folder:

```sh
sha256sum --check --ignore-missing SHA256SUMS
```

It must print the name of your file and `OK`. Otherwise delete the file and download it again. This shows that the file arrived whole; the packages are not signed.

### `.deb` (recommended)

```sh
sudo apt install ./skyhand_0.1.0_amd64.deb
```

Then open **skyhand** from the app launcher, or run `skyhand`, and go on with the [first run](#first-run).

The package also installs `wl-clipboard` and a udev rule for uinput. **Note:** from then on *every* program in your
login session can simulate a mouse and keyboard, not just skyhand.

### AppImage

```sh
chmod +x skyhand-0.1.0.AppImage
./skyhand-0.1.0.AppImage
```

The AppImage installs nothing by itself. If `wl-clipboard` or [access to uinput](#access-to-uinput) is missing, it shows the
commands to run and prints them in the terminal. On a system that blocks user namespaces (as Ubuntu 24.04 does by
default) it does not run, because Chromium would lose its sandbox: use the `.deb`. With xdg-desktop-portal 1.21 or newer, screen sharing may be refused, because the
AppImage installs no `.desktop` file; this has not been tried.

### Build the packages yourself

You need the tools of [Run from source](#run-from-source), and `binutils`. Quit skyhand first: the check at the end uses its port.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup
make package CHECK_FLAGS=--without-input
cd dist/packages
```

The flag lets the check at the end pass on a computer that does not have access to uinput yet.

### First run

1. Create a [Gemini API key](#api-key), open **Settings** (the gear at the top right) and paste it.
2. Choose the [permission level](#permission-levels) with the button beside it. **When needed** is the default; **Ask for everything** is the most careful one to begin with.
3. Set up the [emergency stop shortcut](#emergency-stop-shortcut).
4. Close what Google must not see, then press **Start** and say or type what you want. Turn on **Allow control** when skyhand may use the mouse and keyboard.

### Check the computer

| Installed as | Command |
| --- | --- |
| `.deb` | `skyhand --doctor` |
| AppImage | `./skyhand-0.1.0.AppImage --doctor` |
| source | `make doctor` |

It prints one line for each check, `ok` or `FAIL` with what to do. It starts nothing and never prints the API key. `make doctor` also
fails its `port` check while skyhand is running.

### Update

skyhand does not look for new versions. Choose **Quit** in the tray menu first, then:

- `.deb`: download the new one and install it with `sudo apt install` as above;
- AppImage: replace the file with the new one;
- source: `git pull`, then `make setup`.

Your key, settings and history stay.

### Uninstall

- `.deb`: `sudo apt remove skyhand`, then **restart the computer**: the package takes the access to uinput back, but a
  program that has already opened it keeps it until it ends. If you (or another package, such as Steam) have a udev rule of your own for
  uinput, the access stays; the removal prints that rule's file.
- AppImage: delete the file. If you added the udev rule, remove it with `sudo rm /etc/udev/rules.d/60-skyhand-uinput.rules` and restart the computer.
- Source: delete the folder, and the udev rule as above. If you installed the [service](#run-as-a-service-optional), first run
  `systemctl --user disable --now skyhand` and delete `~/.config/systemd/user/skyhand.service`.

Two folders stay in your home folder. Delete them yourself if you want:

- `~/.config/skyhand`: the API key, the permission level (`settings.json`, `settings.key`), the language (`language`) and the data of the app's window;
- `~/.local/share/skyhand`: the session history.

### Troubleshooting

Start with the [check](#check-the-computer).

| What you see | What to do |
| --- | --- |
| "skyhand needs one more step" | Run the commands it shows, then **Try again**. They are also printed in the terminal. |
| No access to `/dev/uinput`, though the rule is installed | Restart the computer. |
| "Port 8765 is in use" | Another skyhand is running, perhaps the service: `systemctl --user stop skyhand`. |
| The AppImage says that it cannot use Chromium's sandbox | Install the `.deb`. |
| "The API key is missing, or Gemini refused it" | Paste a key again in **Settings**, after the session has ended. |
| "The free Gemini quota is used up" | Wait, and try again later. |
| Control stays off: more than one screen | Leave only one screen on. |
| skyhand types no keys | It cannot tell which window is focused. Make sure that this is a Wayland session. |
| skyhand hears itself | Wear headphones. |
| `make setup` says that Node.js does not fit | Install Node.js 22.22.2+, 24.15+ or 26+; the one that Ubuntu 24.04 packages is older. |
| `make package` fails at `/dev/uinput is missing or not writable` | The packages are built; only the check failed. Add `CHECK_FLAGS=--without-input`. |

Still stuck? [Open an issue](https://github.com/Phan-Trong-Hau/skyhand/issues) with the output of the check. Never post your API key or the link that skyhand prints.

## Use the app

- Add or change the [API key](#api-key) in **Settings** (the gear at the top right), or with **Change the API key…** in the menu of the
  tray icon. Without a key, **Start** reminds you.
- Closing the window ends the session and turns control off, but the app stays in the tray. Choose **Quit** to end it.
- On COSMIC the app **watches the whole screen without asking**, even the first time: skyhand starts to watch when you press **Start**, and stops
  completely when the session ends. Meanwhile the window says **Watching the screen**; COSMIC itself shows nothing. The mouse pointer is not in the pictures.
- On other desktops (whose compositor has no `ext-image-copy-capture-v1`) you choose the screen once each time you open the app. The screen then **stays shared between sessions**, even with the window closed;
  no picture is sent while there is no session. To stop sharing, press **Stop sharing** in the window or
  **Stop sharing the screen** in the tray menu. After you open the app again, you have to choose again.
- On COSMIC, **skyhand's window minimises itself** when the model is about to act, so that it does not cover the screen, and gives the keyboard back to the window you used before. It comes back by itself
  only when it needs your approval. To open it, click the icon in the tray or the dock. While control is on, a red **STOP** button is at the bottom right of the screen.
- If skyhand is running as a service, stop the service first, because both use port 8765:
  `systemctl --user stop skyhand`.

## Language

skyhand is in English until you choose **Tiếng Việt** in **Settings**. The choice covers the page, the tray icon, the dialogs, the button on the screen
and what the model says (if you speak another language, it answers in that one). It is kept in `~/.config/skyhand/language` (`en` or `vi`; anything else counts as `en`)
and cannot be changed during a session.

The language also decides what [approves an action](#approve-a-request): only the phrases of the chosen one do. "Stop" and "dừng" always work in both.

## Run from source

You need git, make, [uv](https://docs.astral.sh/uv/) (it fetches Python by itself), and [Node.js](https://nodejs.org/) 22.22.2+, 24.15+ or 26+ with npm.

```sh
git clone https://github.com/Phan-Trong-Hau/skyhand.git
cd skyhand
make setup    # installs the libraries, builds the page, prints the commands that need sudo
make doctor   # checks that the computer is ready (does not print the API key)
```

`make setup` never runs `sudo` itself: run `sudo apt install wl-clipboard` and add the udev rule below.

### Access to uinput

```sh
echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee /etc/udev/rules.d/60-skyhand-uinput.rules
sudo udevadm control --reload && sudo udevadm trigger
```

Or restart the computer after the first command. **Note:** after this, *every* program in your login
session can simulate a mouse and keyboard, not just skyhand.

### API key

Get a key at <https://aistudio.google.com/apikey>, open **Settings** in the page and paste it. It is saved in `~/.config/skyhand/.env`
(which only you can read). The page only learns whether there is a key; it never gets the key back. The next session you start uses the new key.

So that the model cannot change the key itself, the server takes no key during a session (even with control off) or for 2 seconds after it, and the input field disappears.
This does not stop a command that edits the `.env` file directly, not even one that the model types into a terminal.

When you run from source, you can copy `.env.example` to `.env` and fill in `GEMINI_API_KEY=...`. A key saved in Settings wins over
this file and over the environment variable. The model is `gemini-4-live` by default; change it with the variable `GEMINI_MODEL`.

### Emergency stop shortcut

In COSMIC's keyboard settings, add a custom shortcut that runs this command (if you installed the `.deb`):

```sh
skyhand --stop
```

With the AppImage or from source, use this one (it needs `curl`):

```sh
curl -X POST http://127.0.0.1:8765/api/stop
```

Try the shortcut while control is on: the **Allow control** switch must turn off.

### Run

Run it from the root of the repo (so that it can read `.env`):

```sh
make run      # or: uv run skyhand
```

Open the exact link that it prints (it holds an access code after the `#`; do not send this link to anyone).

## Start a session

Press **Start**. In the app on COSMIC that is all. In a browser, allow the microphone and share your **entire screen** (not a window or a tab, or
clicks land in the wrong place; if the browser does not say what you chose, the page warns you and you check it
yourself). While the **Allow control** switch is off, skyhand only watches and answers. While it is on, how much it asks you
depends on the [permission level](#permission-levels).

Stop it in any of these ways: the **STOP** button (in the page, and on COSMIC also at the bottom right of the screen), the `Esc` key (while the skyhand page has the focus),
saying "stop" or "dừng", or the shortcut above. **While the page says "Reconnecting", saying "stop"
does nothing** (nobody hears it): use STOP, `Esc` or the shortcut.

- For a click that you approve, skyhand does not click if the part of the picture you saw has changed; it shows the model the new picture instead. It
  therefore has trouble clicking where a video or animation is playing: pause the video, or click yourself.
- **Wear headphones** if skyhand hears its own voice.
- skyhand sends no keys to its own window (which it can recognise on COSMIC): if that window has the focus, it
  switches to the window you used before, types nothing yet, and shows the model a new picture first. If it is not sure where the keys would go, it does not type either.
- If you open skyhand's window yourself while control is on (on COSMIC), it does not minimise itself: actions wait until you go to another window, speak, send a message
  or turn control on again.
- While the model acts, and for 2 seconds after, the message box is locked, so that text the model types there by mistake is not sent as your words.
- Text is typed by pasting it from the clipboard: **your clipboard is overwritten** and still holds that text afterwards.
- After 15 actions during which you did not speak, send a message or press **Allow**, skyhand is blocked until you speak or write again. At the Full level the limit is 100 actions.

### Type instead of talking

During a session, type into the **Message** box and press Enter to give a command without speaking. The **Type only** button starts
a session without the microphone; you can also type if there is no microphone or you did not allow it.

- A typed message **never approves** a risky action, not even with the right code: only your voice or the **Allow**
  button can. If a request is open, a message that is accepted denies it.
- Typing "stop" or "dừng" also turns control off.
- A message is refused if you send it while skyhand is acting (and for 2 seconds after), or if it is the same as text
  that skyhand has just typed: this way the model cannot send messages for you.
- The **Microphone** and **Speaker** buttons are locked during that time too, so that the model cannot switch them. To turn the microphone off at once, press **End**.

### Run as a service (optional)

`make setup` prints the commands that install `deploy/skyhand.service` as a systemd user service. The access code
then stays out of the log: the link is written to `$XDG_RUNTIME_DIR/skyhand/url` (which only you can
read). `make open` waits up to 10 seconds for the service, then opens the page through the file `open.html` in the same folder,
so that the code does not show in the list of processes; if your browser cannot read that file (for example a
Flatpak or Snap), copy the link from the file `url`. Both files are deleted when the service stops, and the code
changes each time it starts. Read the log with `journalctl --user -u skyhand`:
one line per event (state of the session, name of the action, result, delay), without the key, the code,
sound, pictures or typed text. `GET /healthz` returns `{"ok":true}`.

### Session history

skyhand saves the text of each session in `$XDG_DATA_HOME/skyhand/history.db` (by default
`~/.local/share/skyhand/history.db`, which only you can read): what you said, what the model said, the actions,
the answers to requests, and what turned control on or off. Sound, pictures, the API key and the access code are not saved. **Text that the model typed into
other apps is in it too**, and the file is not encrypted. Read and delete it
with the **History** button; you can delete only while control is off.

## Approve risky actions

Except at the Full level, you must approve the following actions. The program's code enforces this; it does not depend on the
model:

- only at the "Ask for everything" level: every click (left, right, middle, double), every drag, the Space and `menu` keys (also in combinations),
  Alt on its own or with Shift, and every combination of Alt with a letter, digit or sign (such as Alt+S);
- Enter, Delete (also the dot on the number pad), Shift+Insert;
- F1 to F12, alone or in a combination (such as Alt+F4, Alt+F2);
- Backspace after skyhand has selected everything with Ctrl+A;
- every combination with Super/Meta;
- every combination with Ctrl (also Ctrl+V), except Ctrl with exactly one of `C A F L T Z Y Tab`,
  and Ctrl+Shift+Tab;
- middle clicks;
- typing text with line breaks or other control characters (except tab).

Some keys are blocked at every level and cannot be approved: SysRq, the power and sleep keys, Alt+PrintScreen, and
Ctrl+Alt with Delete, Backspace or F1 to F12.

### Permission levels

The button at the top right shows the current level and changes it. The level is remembered for the next sessions.

| Level | Asks before | Turning control on |
| --- | --- | --- |
| **Ask for everything** | every action in the list above | you do it |
| **When needed** (default) | the same, but clicks, drags, Space, `menu`, and Alt alone or with a letter, digit or sign run at once (middle clicks still ask) | you do it |
| **Full** | nothing, not even Enter, shortcuts or text of several lines | by itself when a session starts; you can still turn it off, and then it does not turn itself on again in that session |

At "When needed" and "Full" the model may click the wrong thing, or be tricked by text on the screen into clicking "Send", "Delete" or "Pay" before you can prevent it.
Clicks that are not asked for are also checked less: at "When needed" skyhand only holds back once if something quite different now covers the place it is about to click;
it does not notice a button in the same place whose text has changed. At "Full" it checks only a place that skyhand's own window has just covered.

Only you can raise the level, and the server checks this: control must be off (the model can then press nothing) and 2 seconds must have passed since the last action.
The sheet for choosing a level therefore pauses control while it is open and turns it on again when you are done. You can lower the level at any time.

The level is in `$XDG_CONFIG_HOME/skyhand/settings.json` (by default `~/.config/skyhand/settings.json`), as
`{"level": "ask", "signature": "…"}` (`ask`, `needed` or `full`), signed with a random key in `settings.key` next to it. With neither
file the level is "When needed"; if a file was edited by hand, is damaged, or one of the two is missing, it is "Ask for everything". The model can therefore not raise the level by editing the file
in a text editor. The signature does **not** stop a program that runs as you, not even a command that the model types into a terminal and you approve.
To set the level from the command line, run this in the source folder and open skyhand again:

```sh
uv run python -c "import os; from skyhand.config import save_level, settings_path; save_level(settings_path(os.environ), 'full')"
```

### Approve a request

For clicks and drags, the page cuts the place about to be clicked out of the screen picture and marks the exact point (both ends for a drag); without a
picture you cannot approve. Before it clicks, skyhand hides the request and compares exactly the part you saw with the screen as it is then: if anything differs, it does not click.
A clock, an animation, the mouse pointer (if it is in the picture) or skyhand's own window in that part may therefore also keep it from clicking, and it has to ask again.

The page shows exactly which keys or text will be sent, and a code. It also shows the text that skyhand has typed since the last
Enter and, separately, what it typed before that (at most the last 2,000 characters, because that Enter may have gone to another window), so that you know what the action will send. (Text pressed key by key is shown as on a US keyboard, and the page says when editing keys may have changed it. skyhand does not know what you typed yourself or which window has the cursor.) No answer within 30
seconds means no. You can approve in two ways:

1. **By voice** (recommended, because the target window keeps the focus): say exactly
   "**allow 7**" or "**approve 7**" (with the code shown instead of 7), then stay silent for about 1.5
   seconds. Say "**no**" to deny; talking about something else may also close the
   request. Nothing else may be in what you say: "please allow 7", "allow 7 of them" or a question approve nothing. Speech that begins while the model
   is talking (or within 1 second after) cannot approve: the page asks you to say it again or press the button.
   It does the same when it is not sure when you began to speak, up to 4 seconds after the model went silent. If the
   model itself says a form of "allow" or "approve" while a request is open or just before, only the button can approve that
   request, and the page removes the phrase. After 2 wrong codes (earlier sessions count too), only the button
   approves until you restart skyhand.
2. **With the "Allow" button**: clicking in the skyhand page takes the focus from the target window, so after you press it
   you have **3 seconds to click back into the target window**. For clicks and drags, those 3 seconds are for bringing the target window to the front
   if it is covered; if it is not, leave it as it is. Stay silent during the countdown: talking may cancel the action.

On COSMIC, skyhand comes up by itself when it needs your approval and minimises itself before it acts, so you need not do anything with its window.
Keys and text that you approve are sent only if the window that was active when it asked is active again; otherwise skyhand sends nothing. Because coming up closes menus and the
launcher, the model cannot press Enter in those at the levels that ask, unless skyhand's window was already in view beside them; it has to click instead.
The **STOP** button on the screen is put back if it disappears; if it cannot be shown, the page tells you.

On other desktops, or with the page in a browser, put skyhand's window beside your work, not over it. Many desktops do not keep skyhand's window on top, so do not let it be fully
covered either: requests appear only in that window. If skyhand covers the target when you approve by voice, it does not click.

## Check it the first time

Follow this order. The scripts and their pages are in English only.

### 1. The pointer

```sh
uv run python scripts/check_pointer.py
```

The real pointer goes to 5 points (four near the corners and the middle), 2 seconds apart, without
clicking. Check by eye that it gets to the right places.

### 2. Click accuracy

```sh
uv run python scripts/check_grounding.py
```

Open <http://127.0.0.1:8766/> in a window of its own and press F11. In skyhand (with control
on, at the **When needed** level so that you need not approve 10 times) say: "Click the buttons from 1 to 10 in order". Do not click on the page yourself: each click counts
as an attempt. **It passes with at least 8/10 right.**

### 3. Approval by voice

Open an empty text editor and put it beside skyhand's window, so that you can read the code while the editor
has the focus. Turn control on, say "Press the Enter key", then say "allow <code>". The cursor
must go to a new line.

Gemini cancels the call that is waiting as soon as it hears you speak; skyhand keeps the request open to hear the whole
answer. To check this with the real Gemini, without touching the mouse, keys or screen (it uses a synthetic
voice and a little API quota):

```sh
uv run python scripts/probe_approval.py                  # the Enter key
uv run python scripts/probe_approval.py --action click   # a click
```

Add `--language vi` for the Vietnamese phrases.

### 4. Success rate

```sh
uv run python scripts/eval.py --yes-control-my-mouse
```

It runs 30 tasks (`eval/tasks.json`, in Vietnamese) on a full-screen test page and prints the success rate and the median
time. The script **controls the real mouse and keyboard**, sends pictures of the screen with the test page to
Gemini (which uses API quota) and overwrites the clipboard. Stop skyhand first, because the script uses the same port,
and turn on Do Not Disturb so that no notification covers the page.
Add `--only click-save,type-name` to run only some tasks. The script runs at the "When needed" level, because the test page itself confirms where each click goes.

To stop it, press any key, click the mouse, or call `/api/stop`. The script also stops by itself when the test
page cannot confirm that the pointer or keyboard is in the page. Wayland does not say which
window is under the pointer, so only the test page can tell: if another window opens in the
0.1 seconds or so between the confirmation and the click, that window still gets the action.

## Remaining risks

skyhand reduces the risks but does not remove them. Stay at the computer while control is on.

- **The model sees the screen, including the approval code.** The code only guards against speech that comes late or by
  accident, not against a model that knows it and plays the approval phrase through the speakers.
- **Not every dangerous action is asked for.** Letters, digits and arrows on their own, Alt+Tab, Alt with an arrow,
  scrolling, and typing without line breaks are not, although some apps act on such keys at once (for example `y` to agree
  in a terminal, or a one-letter shortcut on a web page). At "Ask for everything" the model is told to
  act at once and let skyhand ask, so it does not ask in words about these keys either. At "When needed" it is told to ask
  in words before it deletes, sends or pays, but that is only an instruction: skyhand does not hold back Alt with a letter, the `menu` key, or a click on "Send", "Delete" or "Pay".
- **At "Full" nobody approves.** The model presses Enter, deletes, sends, pays and runs commands in a terminal without asking, even when it has misunderstood you
  or been tricked by text on the screen. The level is remembered, so the next session is the same and control turns on by itself. Only STOP, `Esc`, "stop", the shortcut and the limit of 100 actions remain.
- **You approve a click, not its result.** The picture shows only where it will click; a button may do something other than it says. Space and Enter
  act on whatever has the focus, and skyhand does not know what that is.
- **Echo from the speakers.** The microphone may pick up the model's voice. Besides its effect on approval
  by voice, the echo counts as your speech and so resets the action limit. Wear
  headphones.
- **English phrases are ordinary words.** "Allow" and "approve" are common in talk and on television. A whole utterance must be just the word and the right code, but
  someone else in the room can say that as well: skyhand does not recognise voices.
- **The model may still wrongly say that it is done.** After each action it is told only that the key or click was sent, with a new picture, and that it
  must see the result before it speaks. That is an instruction, not a lock: check important things yourself.
- **Prompt injection is only reduced, not ruled out.** Text on the screen (web pages,
  email, documents) may talk the model into things you did not ask for.
- **No dialog guards the watching of your screen.** In the app on COSMIC, pressing **Start** is enough for pictures of the screen to be sent.
  Only a skyhand page with the access code can open a session.
- **Other programs on the computer** that run as you are outside what skyhand protects against.

## Development

```sh
make dev      # rebuilds the page on change (reload the tab); restart it after changing Python
make lint test build
make app      # runs the desktop app from source
make package  # builds the .deb and the AppImage into dist/packages, then checks them
```

`make app` does not read the repo's `.env`: like the installed app, it uses `~/.config/skyhand/.env`,
where Settings saves the API key.

To contribute, see [CONTRIBUTING.md](CONTRIBUTING.md); for a security problem, [SECURITY.md](SECURITY.md); for what has changed, [CHANGELOG.md](CHANGELOG.md).

`make package` needs `make setup` first. The check opens both packages, looks for a stray `.env`, API key or
history, and runs the packaged server for a few seconds (without turning control on). On a computer without `/dev/uinput` it fails;
use `make package CHECK_FLAGS=--without-input` there.

Check the libraries for vulnerabilities:

```sh
for dir in web desktop site; do (cd $dir && npm audit --audit-level=high); done
uv export --no-hashes --no-emit-project --all-groups -q > requirements.audit.txt
uvx pip-audit -r requirements.audit.txt; rm requirements.audit.txt
```
