# Design

The sea on a calm day: deep navy ink, sea blue and cool paper. The interface is quiet so that three things stand out: whether Skyhand is in
control, what it asks for, and STOP.

![Palette, components and logo in both themes](preview.png)

[`tokens.css`](tokens.css) holds every colour. `web/` and `site/` import it, and `site/test/tokens.test.ts` checks the
contrast, the copies that cannot import it (the orb, the key form of the desktop app) and the tables below. Change a
colour there, then here, then redraw the picture (last section).

## Colour

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `canvas` | `#f7f7f6` | `#121314` | the background; also `canvas-glow` and `canvas-tint` in its gradient |
| `ink` | `#17181a` | `#f0f0ee` | text |
| `ink-2` | `#55575b` | `#b1b3b6` | secondary text |
| `ink-3` | `#7e8084` | `#7b7e83` | disabled controls, marks; not for text to be read |
| `primary` | `#10608f` | `#8fcdee` | deep sea; the main button of a view, the user's own messages, a selected session |
| `primary-on` | `#ffffff` | `#0a1f31` | text on it |
| `accent` | `#1c7fb3` | `#3d9fd2` | focus ring, radio, "connecting" dot; a mark, never text or a filled button |
| `accent-ink` | `#0f5f8c` | `#7fc8ec` | links and small icons |
| `teal` | `#0f9d8a` | `#2fc2ad` | the sky behind the orb while it acts, on the site |
| `amber` | `#eba417` | `#f0ae2b` | control is on: frame, pill, switch; the approval sheet's icon |
| `amber-on` | `#2a1a00` | `#2a1a00` | text on it |
| `amber-ink` | `#6d4600` | `#f7c966` | warning text; the "Toàn quyền" label |
| `amber-soft` | `#fbe7ba` | `#3d2d0f` | under `amber-ink` |
| `stop` | `#b00020` | `#c8102e` | STOP and the final "delete" only |
| `stop-on` | `#ffffff` | `#ffffff` | text on it |
| `stop-ink` | `#9a001c` | `#ff929a` | errors, refusals, delete links |
| `stop-soft` | `#f7d9d8` | `#4a1a1f` | STOP at rest, failed actions |
| `ok` | `#3c8a5c` | `#6fbf8b` | connected |
| `ok-ink` | `#1f6440` | `#8fd3a6` | done, allowed |
| `control` | `#ffffff` | `#2c2e31` | a neutral button; `control-hover` under the pointer |
| `raised` | `#ffffff` | `#46494e` | the selected segment |
| `bubble` | `#ebebea` | `#27292c` | Skyhand's messages |

`paper`, `navy` (the ink) and `sea` are the logo's own colours and do not change with the theme. The translucent
layers (`glass`, `sheet`, `well`, `track`, `hairline`, `outline`, `scrim`) are grey, black or white at low opacity. `graphite`
is the near-black of things that are dark in both themes, such as those in the site's 3D scenes.

### Mostly neutral, blue where it counts

- **Surfaces and text** are off-white, near-black and plain greys, with much empty space. No blue washes, panels or tints; the
  site has one deep-navy scene (`navy`), for what leaves the computer, and no other.
- **Blue** is the accent: the main button, links, focus, the user's own messages, the logo, the orb while it listens. It never warns.
- **STOP** is the only filled red control, a deep crimson, always in the same place, always with its word. The "delete"
  button of a confirmation shares it. With `stop-ink` and `stop-soft` for errors it is the only red anywhere.
- **Amber** means "Skyhand is or may be acting": the frame around the window, the pill, the switch, the approval sheet's
  icon, the "Toàn quyền" button. Do not use it as decoration in the app.
- Colour never says it alone: each state also has a word or an icon.

### Contrast

Text has at least 4.5:1 on every surface it is used on, marks 3:1 (WCAG AA). Two exceptions carry no information of their
own: disabled controls, and the amber frame on light paper, whose state the pill also says in ink on amber. The STOP
button's edge in the dark theme is just under 3:1 against the background; its white label is well above 4.5:1.

### The orb

Deep, middle and light.

| Token | Colours | When |
| --- | --- | --- |
| `orb-idle` | `#5f646a #a9adb2 #eeeff0` | no session |
| `orb-connecting` | `#4a8794 #9ccfd6 #e6f6f5` | starting or reconnecting |
| `orb-listening` | `#0a4c7a #2189c0 #b3e2f7` | the user's turn: the logo's sea-blue dot |
| `orb-speaking` | `#0b2033 #3a6080 #d6e6f1` | the model talks: deep water |
| `orb-acting` | `#04594f #0f9d8a #bdeee4` | mouse or keyboard in use |
| `orb-waiting` | `#a85c00 #eba417 #ffe7a6` | an approval is open |
| `orb-error` | `#4a0410 #9d0a22 #ee9a9a` | ended by an error |

## Type

Inter Variable with its optical sizes, the system's own font first on Apple devices; the system's monospace for keys, text
to be typed and codes. Vietnamese stacks accents, so headings keep a line height of at least 1.14.

| Use | Size / line | Weight |
| --- | --- | --- |
| `title-1`, the start screen | 28 / 1.18 px, tracking −0.022 em | 600 |
| `title-2`, sheets and states | 19 / 1.25 px, tracking −0.016 em | 600 |
| messages, buttons | 14–15 px | 400, 600 |
| base | 13 / 1.45 px | 400 |
| chips, times | 12 px | 500 |
| site: `display-1`, `display-2`, body | 38–84 (the hero 32–76), 28–42, 16 px | 600, 600, 400 |

## Space and shape

Steps of 4 px. Panels keep 12–24 px inside. Buttons are 44 px high on the main controls, chips 24–28 px.

| Radius | For |
| --- | --- |
| full | buttons, chips, switches |
| 26–28 px | sheets, the site's panels |
| 16–18 px | messages, wells, warnings |
| 10–14 px | icon tiles, the armed frame |

Panels are translucent (`glass`, `sheet`) with a half-pixel edge and a soft shadow.

## Motion

Short and springy: 200–350 ms, `cubic-bezier(0.3, 1.25, 0.45, 1)`; a press scales to 0.97. The orb moves with the sound. With
`prefers-reduced-motion` transitions end at once and the orb rests. The approval sheet must be gone within 400 ms of its end:
the server compares the screen after that (`_SHEET_FADE` in `live.py`).

## Components

- **STOP**: `stop` with `stop-on` while a session runs, `stop-soft` with `stop-ink` at rest. Reachable above every sheet.
  On COSMIC also a pill of 104×40 px in the bottom right corner of the screen while control is on (`src/skyhand/stop_button.py`), in the
  dark theme's `stop` in both themes; it never takes the keyboard.
- **Control on**: an amber frame around the whole window, the pill "Đang cho phép điều khiển" and the amber switch. In every level.
- **Watching**: the neutral pill "Đang xem màn hình" with an eye, while the server captures the screen. Never hidden: the desktop
  itself shows nothing.
- **Level button**: neutral for "Hỏi tất cả" and "Cần thiết", `amber-soft` for "Toàn quyền", each with its own icon. The sheet
  warns only when "Toàn quyền" is being chosen.
- **Settings sheet**: opened by the gear in the bar, never by itself; Start without a key first explains and offers it. The key
  field is a `well`, is empty after saving, and is absent (with an `amber-soft` note) while there is a session.
- **Approval sheet**: amber icon, then exactly what will be done (the picture shows only what is compared before the click),
  then how to answer. "Cho phép" wakes up after a moment and never has the focus, so that a stray key cannot allow.
- **Message box**: read-only while the model acts, with a lock and one `amber-soft` line that says so.
- **Toasts and warnings**: `amber-soft` with `amber-ink`. **Errors**: `stop-ink`, on `stop-soft` in a list.

## The landing page

The product stays flat; only `site/` has depth, and it all comes from the logo: a brush-stroke ring standing in water around the
orb, and one object for each of see, touch and type. They are shaders on plain WebGL (`site/src/gl/`), lit from the upper left.

- GSAP moves the page (`site/src/motion.ts`): transforms and opacity only, nothing before the reader's first input.
- The orb's four states follow the scroll. On a wide page the section stays for them; on a phone they change as it goes by. The tabs still
  choose one.
- The keyboard on the third card can be tried: buttons lie on the drawn caps, and the real keys move them while the card is on screen.
  It never stops a key's own effect, takes no focus, and keeps what is typed in the page's memory only (`site/src/keys.ts`).
  Its sounds, and the click of the mouse card, are quiet CC0 recordings (`site/src/sound/README.md`), fetched at the first press, with a button to mute them; it is silent by itself.
- Sea-blue light follows the pointer inside the large name at the end of the page (`site/src/glow.ts`), without the trailing if less motion is asked for.
- A scene draws only while it is on screen and something moves, then rests. Its resolution is capped, and drops if frames are slow.
- Without WebGL, without JavaScript and with `prefers-reduced-motion`, pictures of the same scenes stand in, and every text shows.
- The demo is the app's own window over a made-up session. It is always labelled as a simulation. It sends nothing.
  The window stands on a plain screen that fits in the browser's window as a whole, or under the desktop on a narrow page. It plays by itself while it is in
  view and belongs to the visitor from their first click or key; it never takes the focus, and does not start by itself if less motion is asked for.
  Requests and approvals are shown as speech, with a caption on the pretend desktop. The real microphone is never used. It is silent unless the visitor turns
  on reading aloud, which uses only voices that are on their computer and is not offered without one (`web/src/playground/voice.ts`).

## Logo

A ring of one navy brush stroke around a sea-blue dot, on off-white paper: `assets/logo/skyhand.svg`. Always with its paper tile, also on dark; do not
recolour, rotate or redraw it. For the tray, where only one colour is possible: `skyhand-mono.svg`, a simpler stroke that is
clear at 16 px. After changing either:

```sh
uv run --no-project --with resvg-py python assets/logo/render.py
```

`preview.png` is `preview.html` at 1760 px wide, taken in a Chromium that may read local files
(`--allow-file-access-from-files`), after `make setup` for the font.
