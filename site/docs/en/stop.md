---
title: Stop Skyhand
description: Every way to take control away at once, and the emergency stop shortcut.
group: use
order: 4
was: stop
---

Any of these turns control off at once, and only you can turn it on again:

- the **STOP** button in the window and, on COSMIC, at the bottom right of the screen that Skyhand works on;
- the `Esc` key, while Skyhand's window has the focus;
- saying or typing “stop” or “<span lang='vi'>dừng</span>”;
- **Stop control** in the tray menu;
- a shortcut of your own, which works from every window.

Control also turns off when a [forgotten session](sessions.md#idle) ends by itself.

> Saying “stop” does nothing while the microphone is off or the window says “Reconnecting”.

## Emergency stop shortcut {#shortcut}

In COSMIC's keyboard settings, add a custom shortcut that runs this, with the .deb:

```sh Stop, .deb
{{stopDeb}}
```

With the AppImage or from source (needs `curl`):

```sh Stop, AppImage and source
{{stopOther}}
```

Try it once while control is on: the **Allow control** switch must turn off.

## The action limit {#limit}

After 15 actions without you speaking, sending a message or pressing Allow, Skyhand waits for you. An answer within about 4 seconds of its own voice may be taken for an echo and not count: say it again, or type it. At the Full level the limit is 100.
