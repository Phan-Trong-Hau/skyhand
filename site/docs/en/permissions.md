---
title: Permission levels
description: The three levels, and the exact list of actions that wait for your approval.
group: use
order: 1
was: levels
---

The button at the top right shows the level and changes it. It is remembered.

| Level | Asks before | Control |
| --- | --- | --- |
| Ask for everything | every click and drag, opening any application, and everything below | you turn it on |
| When needed (default) | Enter, Delete, most shortcuts, middle clicks, text of several lines, opening terminals and similar applications, and clicks that send, pay or delete | you turn it on |
| Full | nothing | turns on by itself when a session starts |

> At the Full level Skyhand presses Enter, deletes, sends and pays without asking, even when it has misunderstood you.

You can lower the level at any time. Only you can raise it: control must be off, and 2 seconds must have passed since the last action.

## What is asked for {#asked}

The program's code decides this, not the AI, with one exception: the first item below rests on what the AI says it is clicking. At **When needed** and **Ask for everything**:

- a click that Gemini marks as sending, paying or deleting, or describes with a word such as “send”, “pay” or “delete”. It can be wrong, so a button it mistakes for something else is not asked for at **When needed**;
- Enter, Delete, and pasting with Shift+Insert;
- F1 to F12, alone or in a shortcut;
- Backspace, Tab, or typing anything, after Skyhand has selected everything with Ctrl+A, until it has typed or deleted in that same window (where the active window is not known, until the session ends);
- every shortcut with Super;
- shortcuts with Ctrl, except Ctrl with one of A, C, F, L, T, Y, Z or Tab, and Ctrl+Shift+Tab;
- middle clicks, and typing text that contains a line break or another control character except tab;
- opening an application, or switching to it by name, unless it is an ordinary one.

An ordinary application says that it is for office work, graphics, sound, video, the web, games, learning or small tools, and only root can change its files. Terminals, development tools, settings, package managers, password stores and applications of an unknown kind are asked for. So is everything installed only for your account, as Flatpaks often are: Skyhand could have written such an entry itself. The request shows the command that will run.

At **Ask for everything** also every other click, every drag, opening any application, the Space and menu keys, and Alt alone, with Shift, or with a letter, digit or sign.

Blocked at every level: SysRq, the power and sleep keys, Alt+PrintScreen, and Ctrl+Alt with Delete, Backspace or F1 to F12.

Everything else runs without a question, such as letters and arrows pressed alone, Alt+Tab, scrolling, opening an ordinary application, and typing a single line, unless everything was just selected.
