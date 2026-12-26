/** Every word of the interface. `vi.ts` has the same shape, or it does not compile. */

const locale = "en-GB"; // day before month, and 24 hours
const number = (value: number) => value.toLocaleString(locale);
const many = (count: number, one: string, more: string) =>
  `${number(count)} ${count === 1 ? one : more}`;

const REOPEN =
  "Close the app's window and open it again, or open the exact link that Skyhand printed.";
const CAN_TYPE = "You can still type messages.";

export const en = {
  locale,

  // Shared by several parts
  start: "Start",
  cancel: "Cancel",
  settings: "Settings",
  history: "History",
  activity: "Activity",
  conversation: "Conversation",
  status: "Status",
  panels: "Panels",

  dock: {
    label: "Session controls",
    end: "End",
    typeOnly: "Type only",
    typeOnlyLabel: "Type only, without the microphone",
    typeOnlyTitle: "Start without the microphone",
    allowControl: "Allow control",
    stopTitle: "Stop every action at once",
  },

  bar: {
    watching: "Watching the screen",
    armed: "Control is allowed",
    level: (name: string) => `Permission level: ${name}. Change`,
    timer: "Session time",
    idle: "Not connected",
    ended: "Ended",
    error: "Error",
    starting: "Starting",
    connected: "Connected",
    connecting: "Connecting",
    reconnecting: "Reconnecting",
  },

  stage: {
    stopped: "Session stopped",
    ended: "Session ended",
    startAgain: "Press Start to begin a new session.",
    failed: "The session stopped because of an error",
    tryAgain: "Gemini reported an error. Press Start to try again.",
    error: "Something went wrong",
    geminiError: "Gemini reported an error.",
    starting: "Starting…",
    pickAndMic: "Choose your entire screen, then allow the microphone.",
    pick: "Choose your entire screen.",
    almost: "Almost there.",
    reconnecting: "Reconnecting…",
    deaf: "Saying “stop” does nothing right now.",
    howToStop: "To stop, use the STOP button, the Esc key or the keyboard shortcut.",
    connecting: "Connecting…",
    almostTalk: "You can talk in a moment.",
    waiting: "Waiting for your approval",
    nothingDone: "Nothing has been done yet.",
    acting: "Working",
    sayStop: "Say “stop” to stop at once.",
    pressStop: "Press STOP or the Esc key to stop at once.",
    speaking: "Speaking",
    answering: "Answering",
    interrupt: "Just talk to interrupt.",
    interruptTyping: "Send a message to interrupt.",
    ready: "Ready",
    readyArmed: "The microphone is off. Type what you want done.",
    readyOff:
      "The microphone is off. Type a question, or turn on control to let Skyhand use the mouse and keyboard.",
    listening: "Listening",
    listeningArmed: "Say what you want done.",
    listeningOff: "Turn on control to let Skyhand use the mouse and keyboard.",
    sharing:
      "Your screen is still shared, so that you need not choose it again next time. No picture is sent while there is no session.",
    stopSharing: "Stop sharing",
    limit: "The action limit is reached.",
    limitText:
      "Say or type something, such as “go on”, to let Skyhand continue. The control switch does not give it more actions.",
  },

  welcome: {
    title: "Talk or type to control your computer",
    mic: "Allow the microphone",
    micText:
      "Skyhand listens to you and answers out loud. Without a microphone you can still type.",
    share: "Share your screen",
    shareText: ["Choose your ", "entire screen", ", not a window or a tab."],
    served: "Let Skyhand see the screen",
    servedText:
      "During a session, pictures of your entire screen are sent to Google. Skyhand does not ask again each time.",
    control: "Turn on control",
    controlText:
      "While it is off, Skyhand only watches and answers. Choose when it asks you at the top right.",
    controlFull:
      "At the Full level, control turns on by itself and Skyhand does not ask. Change the level at the top right.",
    privacy:
      "On the free Gemini plan, Google may use your voice, messages and screen pictures to improve its products. Close anything private before you start.",
  },

  feed: {
    label: "List of actions",
    empty: "No actions yet. Every use of the mouse or keyboard is listed here.",
    failed: "Failed",
    done: "Done",
    noWindow: "Its window has not been seen in front",
  },

  transcript: {
    empty: "What you say, what you type and the answers appear here.",
    toEnd: "Go to the end",
    you: "You",
  },

  preview: {
    toggle: "Shared screen",
    label: "Small picture of the screen",
  },

  composer: {
    label: "Write a message",
    locked: "Skyhand is working, so this box is locked for now.",
    tooLong: (length: number, max: number) => `Too long: ${number(length)}/${number(max)}`,
    tooLongStatus: (max: number) => `The message is too long. The limit is ${number(max)} characters.`,
    message: "Message",
    placeholder: "Message Skyhand",
    placeholderOff: "You can send during a session",
    mic: "Microphone",
    micOn: "Turn the microphone on",
    micOff: "Turn the microphone off",
    speaker: "Speaker",
    speakerOn: "Turn the speaker on",
    speakerOff: "Turn the speaker off",
    hint: "Typing cannot approve: speak or press the button.",
    send: "Send",
    sendTitle: "Send (Enter). New line: Shift+Enter",
  },

  confirm: {
    title: "Allow this action?",
    allowed: "Allowed",
    arguments: "Details",
    characters: (count: number) => many(count, "character", "characters"),
    typed: "What Skyhand has typed since the last Enter",
    typedBefore: "Typed before that Enter, and perhaps still unsent in another window",
    typedEdited:
      "The text above may not be exact: Skyhand also pressed keys that edit it or move the cursor.",
    typedUnseen:
      "The field may hold text that is not shown here: Skyhand pressed keys that edit it or move the cursor.",
    noArguments: "No details.",
    more: "More below, scroll down",
    cancel: "Cancel and turn control off",
    deny: "Deny",
    allow: "Allow",
    delayClick: (seconds: number) =>
      `After you press the button you have ${seconds} seconds to bring the target window to the front, if it is covered.`,
    delayKeys: (seconds: number) =>
      `After you press the button you have ${seconds} seconds to go back to the target window.`,
    timeout: "No answer within 30 seconds means no.",
    unseen:
      "You cannot approve a click without seeing its target. Deny it and tell Skyhand to try again.",
    /** What the server listens for, see live.py. */
    phrase: (code: string) => `allow ${code}`,
    say: (phrase: string) => `Say “${phrase}”`,
    readFirst: "See everything first, then the phrase appears",
    repeat:
      "That was not taken, because Skyhand was speaking. Wait until it has finished and say it again, or press the button.",
    quiet: "Then stay silent for a moment. Say “no” to deny.",
    voiceOff: "Your voice can no longer approve this. Only the button below can allow it.",
    micOff: "The microphone is off. Only the button below can allow it.",
    empty: "(empty)",
    uncover: "Keep the target in view",
    clickWindow: "Click the target window",
    running: "Doing it now…",
    uncoverText:
      "If it is covered, bring its window to the front. Otherwise leave it as it is. This sheet hides before the click. If the target differs from the picture, Skyhand does not click.",
    keysText: "The keys go to the window that is active when the countdown ends.",
  },

  target: {
    missing: "There is no picture of the target.",
    label: (place: "click" | "from" | "to", x: number, y: number) =>
      `The screen around ${
        { click: "the target", from: "the start of the drag", to: "the end of the drag" }[place]
      }, marked at ${x}, ${y}`,
    from: "Drag from here",
    to: "Drop here",
  },

  levels: {
    title: "When should Skyhand ask you?",
    ask: {
      name: "Ask for everything",
      text: "Asks before every click, every drag, opening any app, and the keys that do the same.",
    },
    needed: {
      name: "When needed",
      text: "Clicks, types and opens ordinary apps by itself. Still asks before Enter, Delete, most shortcuts, text of several lines, and opening terminals and similar apps.",
    },
    full: {
      name: "Full",
      text: "Asks for nothing. Control turns on by itself when a session starts.",
    },
    warning:
      "Skyhand may send, delete or pay by itself, and a mistake cannot always be undone. Stop it with STOP, Esc or by saying “stop”.",
    paused: "Control is paused while you choose.",
    keep: "Keep as it is",
    use: (name: string) => `Use “${name}”`,
    refused: "The level was not changed: Skyhand has just acted. Wait a few seconds and try again.",
    failed: "The level was not changed: cannot reach Skyhand.",
    unsaved: "The level was changed but not saved: it may be different the next time you open Skyhand.",
  },

  key: {
    needed: "A Gemini API key is needed",
    neededText:
      "Skyhand uses Google's Gemini to listen and to see the screen, so it needs an API key of yours. You add it only once.",
    later: "Later",
    openSettings: "Open Settings",
    title: "Gemini API key",
    asking: "Asking the server…",
    set: "There is a key.",
    unset: "There is no key yet.",
    where: ["Create a key at ", ". It is kept only on this computer and is not shown here again."],
    label: "API key",
    labelNew: "New API key",
    paste: "Paste the key here",
    pasteNew: "Paste a new key to replace it",
    locked:
      "The key cannot be changed during a session, so that Skyhand cannot change it itself. Press End and wait a few seconds.",
    saved: "Saved. The next session uses this key.",
    close: "Close",
    save: "Save key",
    replace: "Replace key",
    invalid: "This API key is not valid. Paste the exact key, without spaces or line breaks.",
    refused:
      "Not saved: there is a session, or one has just ended. Wait a few seconds and paste it again.",
    unsaved: "The key was not saved: cannot write the file in ~/.config/skyhand.",
    failed: "The key was not saved: cannot reach Skyhand.",
  },

  language: {
    title: "Language",
    locked: "The language cannot be changed during a session.",
    refused: "The language was not changed: there is a session. End it and try again.",
    failed: "The language was not changed: cannot reach Skyhand.",
  },

  hearing: {
    title: "I speak",
    text: "With one language chosen, Skyhand listens for it alone, so that noise is not taken for another.",
    any: "Any language",
    locked: "The language you speak is fixed during a session.",
    refused: "Not changed: there is a session. End it and try again.",
    failed: "Not changed: cannot reach Skyhand, or it could not save this.",
  },

  idle: {
    title: "End a forgotten session",
    text: "After this long without a word or message from you and without an action, the session ends and control turns off.",
    minutes: (count: number) => many(count, "minute", "minutes"),
    never: "Never",
    locked: "This cannot be changed during a session, so that Skyhand cannot change it itself.",
    refused: "Not changed: there is a session, or one has just ended. Wait a few seconds and try again.",
    failed: "Not changed: cannot reach Skyhand, or it could not save this.",
  },

  past: {
    list: "All sessions",
    deleteAll: "Delete all",
    close: "Close history",
    closeTitle: "Close (Esc)",
    armed: "Skyhand is allowed to control the computer. Turn control off to delete.",
    notDeleted: (why: string) => `Not deleted. ${why}`,
    empty:
      "No sessions are saved yet. What is said, typed and done in each session is saved on this computer.",
    sessions: "Sessions",
    choose: "Choose a session to read it again.",
    untitled: "Nothing said by you",
    items: (count: number) => many(count, "item", "items"),
    deleteOne: "Delete this session",
    content: "Content of the session",
    controlOn: "Control on",
    controlOff: "Control off",
    whileActing: ", while Skyhand was working",
    allowed: "Allowed",
    denied: "Not allowed",
    askAll: "Delete all saved sessions?",
    askOne: "Delete this session?",
    forGood: "This cannot be undone.",
    yesAll: "Delete everything",
    yesOne: "Delete",
    loading: "Loading…",
    retry: "Try again",
    unreadable: "Cannot read the history on this computer.",
    unreachable: "Cannot reach Skyhand.",
    gone: "This session no longer exists.",
    refused: "Skyhand is allowed to control the computer. Turn control off and try again.",
  },

  /** Measured durations are in milliseconds. */
  seconds: (ms: number) => `${(ms / 1000).toLocaleString(locale, { maximumFractionDigits: 2 })} s`,

  numbers: {
    tab: "Numbers",
    views: "History views",
    period: (days: number) => `The last ${many(days, "day", "days")}`,
    caveat: "Skyhand knows what it sent and how long that took, not whether it did what you wanted.",
    empty:
      "There are no numbers yet. Skyhand measures each session and keeps the result on this computer for 30 days.",
    notMeasured: "not measured",
    sessions: "Sessions",
    turns: (count: number, interrupted: number) =>
      `${many(count, "turn", "turns")} of the model, ${number(interrupted)} interrupted`,
    lost: "Lost connections",
    lostOf: (tried: number, fatal: number) =>
      `of ${number(tried)}; ${number(fatal)} ended the session`,
    first: "Time to first response",
    median: "Median",
    within: (time: string) => `median; 95% within ${time}`,
    approvals: "Approvals given",
    approvalsOf: (asked: number) => `of ${number(asked)} asked for`,
    answered: (time: string) => `median answer after ${time}`,
    tokens: "Tokens",
    tokensOf: (prompt: number, response: number) =>
      `${number(prompt)} in, ${number(response)} out`,
    cost: "Cost",
    money: (usd: number) =>
      usd.toLocaleString(locale, { style: "currency", currency: "USD", maximumFractionDigits: 2 }),
    estimate: "estimate, at paid prices",
    daily: "Actions per day",
    fine: "Without an error",
    errors: "Errors",
    day: "Day",
    asTable: "Show the days as a table",
    dayText: (calls: number, errors: number, sessions: number) =>
      `${many(calls, "action", "actions")}, ${many(errors, "error", "errors")}, ${many(sessions, "session", "sessions")}`,
    tools: "By tool",
    toolsNote: "Times are of actions that were sent, without the wait for your approval.",
    noTools: "No actions in this time.",
    tool: "Tool",
    count: "Used",
    unchanged: "Nothing changed on screen",
    p95: "95% within",
  },

  trace: {
    tab: "Trace",
    views: "Session views",
    label: "Trace of the session",
    empty:
      "This session has no trace. Traces are deleted after 30 days, and none is kept while they are turned off.",
    connect: "Connecting",
    resumed: "Reconnecting to the same conversation",
    app: (version: string) => `Skyhand ${version}`,
    level: (name: string) => `level “${name}”`,
    instruction: "Instructions to the model",
    tools: (count: number) => `${many(count, "tool", "tools")} offered to the model`,
    connected: "Connected",
    lost: "Connection lost",
    fatal: "This ended the session.",
    note: "Note from Skyhand to the model",
    turn: (n: number | null) => `Turn${n === null ? "" : ` ${number(n)}`} of the model`,
    ends: { complete: "finished", interrupted: "interrupted", lost: "cut off with the connection" },
    first: (time: string) => `first response after ${time}`,
    heard: (time: string) => `${time} of sound sent`,
    spoken: (time: string) => `${time} of speech received`,
    pictures: (count: number, bytes: number) =>
      `${many(count, "picture", "pictures")} sent (${number(Math.round(bytes / 1024))} KB)`,
    sent: "Sent",
    unchanged: "Sent, but nothing changed on screen",
    neverRan: "Did not run",
    withdrawn: "Taken back by the model",
    arguments: "What the model asked for",
    result: "Result",
    told: "What the model was told",
    toldNothing: "The model got no answer.",
    picture: (bytes: number) => `With a picture of the screen (${number(Math.round(bytes / 1024))} KB)`,
    none: "none",
    steps: "Steps",
    wait: "Waiting for its turn",
    approval: "Waiting for your approval",
    act: "Doing it",
    look: "Waiting for a new picture",
    total: "In total",
    approvals: {
      voice: "You allowed it by voice.",
      button: "You allowed it with the button.",
      refused: "It was not allowed.",
    },
    usage: "Tokens reported",
    counts: {
      prompt: "in",
      cached: "from the cache",
      response: "out",
      tool: "tool results",
      thoughts: "thinking",
      total: "total",
    },
    tokens: (count: number) => many(count, "token", "tokens"),
  },

  toast: {
    close: "Close notice",
    unsaved:
      "This session is no longer being saved to the history. Check the free disk space. You can go on using Skyhand.",
    noKeys:
      "Skyhand cannot tell which window is focused, so it types no keys. It needs a Wayland session.",
    lockUnseen:
      "Skyhand cannot notice when the screen is locked, so that does not end the session. Press End before you leave.",
    noStopButton:
      "The STOP button could not be shown on the screen. To stop, say “stop”, use the tray icon or the STOP button in this window.",
  },

  broken: {
    text: "The interface has failed, so the session has ended and control is off.",
    reopen: "Reopen the interface",
    stopped: "Stopped.",
    failed: "Cannot reach Skyhand. Quit the program completely.",
  },

  session: {
    noToken: `The access code is missing. ${REOPEN}`,
    unreachable: `Cannot connect. ${REOPEN}`,
    pickMonitor: "Share your entire screen, not a window or a tab.",
    noFrames: "The picture of the screen cannot be sent. End the session and start again.",
    speakerRefused:
      "The speaker was not changed: Skyhand is working. Wait a few seconds and press again.",
    micRefused:
      "The microphone was not changed: Skyhand is working. Wait a few seconds and press again.",
    manyMonitors:
      "Control stays off: this computer has more than one screen, and Skyhand cannot tell them apart here, so clicks could land on the wrong one. Leave only one screen on, or use the app on COSMIC.",
    monitorsChanged:
      "A screen was plugged in, unplugged or moved, so control is off. Turn it on again to go on.",
    noSession: "Not sent: there is no session.",
    checkMonitor:
      "The browser does not say what you are sharing. Make sure that you chose your entire screen.",
    sharingEnded: "Screen sharing has stopped.",
    idleEnd: (minutes: number) =>
      `You said and typed nothing for ${many(minutes, "minute", "minutes")}, so Skyhand ended the session and turned control off. Press Start to go on.`,
    suspendEnd:
      "The computer was asleep, so Skyhand ended the session and turned control off. Press Start to go on.",
    lockEnd:
      "The screen was locked, or Skyhand could no longer tell whether it was, so it ended the session and turned control off. Press Start to go on.",
    micEnded: "The microphone was disconnected.",
    busy: "Skyhand is busy with another window.",
    lost: "The connection to Skyhand was lost.",
    screenDenied: "You did not allow screen sharing.",
    notStarted: (error: string) => `Could not start (${error || "unknown error"}).`,
    micDenied: `You did not allow the microphone. ${CAN_TYPE}`,
    micMissing: `No microphone was found. ${CAN_TYPE}`,
    micFailed: `The microphone could not be opened. ${CAN_TYPE}`,
    textBusy:
      "Not sent: Skyhand is working or reconnecting. Wait a few seconds and send it again.",
    textEcho:
      "Not sent: this is the same as what Skyhand has just typed. Say it instead, or write it differently.",
  },

  actions: {
    move: "Move the mouse",
    drag: "Drag",
    type_text: "Type text",
    press_keys: "Press keys",
    open_app: "Open an application",
    switch_screen: "Go to another screen",
    click: "Click",
    doubleClick: "Double-click",
    rightClick: "Right-click",
    doubleRightClick: "Double right-click",
    middleClick: "Middle-click",
    doubleMiddleClick: "Double middle-click",
    scroll: "Scroll",
    scrollUp: "Scroll up",
    scrollDown: "Scroll down",
  },

  errors: {
    controlOff: "Control is off",
    otherScreen: "Not done: another screen is in view now",
    offScreen: "Not pressed: the pointer did not stay on the right screen",
    windowElsewhere: "Not typed: the active window is on another screen",
    denied: "You did not allow it",
    stopped: "Stopped",
    busy: "Busy, so the action was skipped",
    blockedKeys: "This key combination is blocked",
    changed: "Not clicked: that part of the screen has just changed",
    noFrame: "Not clicked: there is no current picture of the screen",
    noApp: "Not opened: no installed application has that name",
    manyApps: "Not opened: several applications fit that name",
    notStarted: "Not opened: the application could not be started",
    limit: "The action limit is reached",
  },

  controlBy: {
    button: "stop button pressed",
    switch: "switch pressed",
    start: "turned on by itself as the session began",
    esc: "Esc key in Skyhand's window",
    monitor: "a screen was connected, disconnected or moved",
    level: "permission level changed",
    idle: "the session ended by itself, as you were away",
    suspend: "the computer was asleep",
    lock: "the screen was locked, or could no longer be watched",
    word: "“stop” was said or typed",
    overlay: "STOP button on the screen",
    shortcut: "keyboard shortcut or tray icon",
    other: "Skyhand's page",
  },

  hints: {
    quota: "The free Gemini quota is used up. Try again later.",
    key: "The API key is missing, or Gemini refused it. Change the key in Settings, at the top right.",
    model: "The model was not found. Check GEMINI_MODEL.",
  },
};

export type Text = typeof en;
