# Design

Ink and one red dot on paper. The interface is quiet so that three things stand out: whether skyhand is in
control, what it asks for, and STOP.

![Palette, components and logo in both themes](preview.png)

[`tokens.css`](tokens.css) holds every colour. `web/` and `site/` import it, and `site/test/tokens.test.ts` checks the
contrast, the copies that cannot import it (the orb, the key form of the desktop app) and the tables below. Change a
colour there, then here, then redraw the picture (last section).

## Colour

| Token | Light | Dark | For |
| --- | --- | --- | --- |
| `canvas` | `#f3ede2` | `#171513` | the background; also `canvas-glow` and `canvas-tint` in its gradient |
| `ink` | `#171513` | `#f3ede2` | text |
| `ink-2` | `#5c544a` | `#bdb3a4` | secondary text |
| `ink-3` | `#8b8172` | `#81786b` | disabled controls, marks; not for text to be read |
| `primary` | `#171513` | `#f3ede2` | the main button of a view, the user's own messages, a selected session |
| `primary-on` | `#f3ede2` | `#171513` | text on it |
| `accent` | `#d8432a` | `#e85a3f` | focus ring, radio, "connecting" dot; a mark, never text or a filled button |
| `accent-ink` | `#ac3019` | `#ff9478` | links and small icons |
| `amber` | `#eba417` | `#f0ae2b` | control is on: frame, pill, switch; the approval sheet's icon |
| `amber-on` | `#2a1a00` | `#2a1a00` | text on it |
| `amber-ink` | `#6d4600` | `#f7c966` | warning text; the "Toàn quyền" label |
| `amber-soft` | `#fbe7ba` | `#3d2d0f` | under `amber-ink` |
| `stop` | `#b00020` | `#c8102e` | STOP and the final "delete" only |
| `stop-on` | `#ffffff` | `#ffffff` | text on it |
| `stop-ink` | `#9a001c` | `#ff929a` | errors, refusals, delete links |
| `stop-soft` | `#f7d9d8` | `#4a1a1f` | STOP at rest, failed actions |
| `ok` | `#4b8b3b` | `#7dbb6a` | connected |
| `ok-ink` | `#2f6424` | `#97cf85` | done, allowed |
| `control` | `#fffdf8` | `#554d45` | a neutral button; `control-hover` under the pointer |
| `raised` | `#fffdf8` | `#675d53` | the selected segment |
| `bubble` | `#e6dccb` | `#433c35` | skyhand's messages |

`paper`, `sumi` (ink) and `vermilion` are the logo's own colours and do not change with the theme. The translucent
layers (`glass`, `sheet`, `well`, `track`, `hairline`, `outline`, `scrim`) are ink or paper at low opacity.

### Which red is which

- **STOP** is the only filled red control, a deep crimson, always in the same place, always with its word. The "delete"
  button of a confirmation shares it.
- **Vermilion** is for small marks. Buttons are ink, so nothing ordinary looks like STOP.
- **Amber** means "skyhand is or may be acting": the frame around the window, the pill, the switch, the approval sheet's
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
| `orb-idle` | `#6b6154 #a89c8b #ede4d5` | no session |
| `orb-connecting` | `#8a5a48 #d3a08a #fbe6d8` | starting or reconnecting |
| `orb-listening` | `#9c2410 #d8432a #ffc3a3` | the user's turn: the logo's red sun |
| `orb-speaking` | `#26211d #6d6054 #f3e2c8` | the model talks: ink |
| `orb-acting` | `#a85c00 #eba417 #ffe7a6` | mouse or keyboard in use |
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
| site: `display-1`, `display-2`, body | 38–84, 28–42, 16 px | 600, 600, 400 |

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

## Logo

A ring of one brush stroke around a red dot, on paper: `assets/logo/skyhand.svg`. Always with its paper tile, also on dark; do not
recolour, rotate or redraw it. For the tray, where only one colour is possible: `skyhand-mono.svg`, a simpler stroke that is
clear at 16 px. After changing either:

```sh
uv run --no-project --with resvg-py python assets/logo/render.py
```

`preview.png` is `preview.html` at 1760 px wide, taken in a Chromium that may read local files
(`--allow-file-access-from-files`), after `make setup` for the font.
