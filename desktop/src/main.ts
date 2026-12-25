/** The desktop app: a window and a tray icon around the local server. */

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { app, BrowserWindow, desktopCapturer, dialog, ipcMain, Menu, nativeTheme, session, type Tray } from "electron";
import { missingSetup } from "./requirements";
import { hardenContents, hardenSession } from "./security";
import { configDir, readKey, saveKey, sidecarEnv } from "./settings";
import { PORT, postShow, postStop, type Sidecar, startSidecar } from "./sidecar";
import { createTray } from "./tray";

const ORIGIN = `http://127.0.0.1:${PORT}`;
const CONFIG = configDir(process.env);
const LOGO = join(app.getAppPath(), app.isPackaged ? "logo" : "../assets/logo");

interface Server {
  abort: AbortController;
  started: Promise<Sidecar>;
  url: string | null; // once it has started
}

let server: Server | null = null;
let stopped: Promise<unknown> = Promise.resolve(); // the end of the servers before it
let mainWindow: BrowserWindow | null = null;
let setupWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let changingKey = false; // from ending the server until the form is up
let quitting = false;

function openWindow(options: Electron.BrowserWindowConstructorOptions): BrowserWindow {
  const { webPreferences, ...rest } = options;
  return new BrowserWindow({
    title: "skyhand",
    icon: join(LOGO, "skyhand-512.png"),
    ...rest,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false, // it would download dictionaries
      devTools: !app.isPackaged, // the model could run code in them
      ...webPreferences,
    },
  });
}

function reveal(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

/** Bring up whatever fits: the setup form, the page, or a server first. */
function show(): void {
  if (changingKey) return; // the form is about to open
  const window = setupWindow ?? mainWindow;
  if (window) {
    reveal(window);
    if (window === mainWindow && server?.url) void postShow(server.url);
  } else if (server?.url) openMain(server.url);
  else void launch();
}

function openMain(url: string): void {
  const window = (mainWindow = openWindow({
    width: 480,
    height: 820,
    minWidth: 360,
    minHeight: 480,
    alwaysOnTop: true, // Wayland compositors may ignore it
    webPreferences: {
      partition: "skyhand", // in memory: the token and the history stay off the disk
      backgroundThrottling: false, // it keeps sending the screen while covered
    },
  }));
  const failed = (message: string) => {
    if (mainWindow !== window) return; // closed on purpose
    window.destroy();
    void report(message);
  };
  // The user's close ends the session and the microphone, but keeps the page and any
  // screen share of its own: a new share would ask again. A page that does not answer goes.
  window.on("close", (event) => {
    event.preventDefault();
    window.hide();
    void postStop(PORT);
    void tell(window, "skyhand:end").then((done) => {
      if (!done && !window.isDestroyed()) window.destroy();
    });
  });
  // However it went, control ends with it.
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
    void postStop(PORT);
  });
  window.webContents.on("render-process-gone", () => failed("Cửa sổ skyhand gặp lỗi và đã đóng."));
  // Electron prints a URL that fails to load, so the page gets the token only
  // afterwards. It takes it from the hash whenever that changes.
  const { origin, hash } = new URL(url);
  window
    .loadURL(`${origin}/`)
    .then(() => window.webContents.executeJavaScript(`location.hash = ${JSON.stringify(hash)}`))
    .catch(() => failed("Không mở được trang skyhand."));
}

/** Have the page do something. False if it does not within two seconds. */
function tell(window: BrowserWindow, event: "skyhand:end" | "skyhand:unshare"): Promise<boolean> {
  const code = `!dispatchEvent(new Event("${event}", { cancelable: true }))`;
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 2000, false);
    window.webContents
      .executeJavaScript(code)
      .then((taken) => resolve(taken === true), () => resolve(false))
      .finally(() => clearTimeout(timer));
  });
}

async function stopSharing(): Promise<void> {
  const window = mainWindow;
  if (!window || (await tell(window, "skyhand:unshare")) || window.isDestroyed()) return;
  window.destroy(); // which ends the share in any case
}

function openSetup(): void {
  if (setupWindow) return reveal(setupWindow);
  const window = (setupWindow = openWindow({
    width: 440,
    height: 400,
    webPreferences: { partition: "setup", preload: join(app.getAppPath(), "dist/preload-setup.js") },
  }));
  window.on("closed", () => {
    setupWindow = null;
    if (quitting) return;
    let given = true;
    try {
      given = readKey(CONFIG, process.env) !== "";
    } catch {
      // launch reports it
    }
    if (given) void launch();
    else app.quit();
  });
  window.loadFile(setupPage()).catch(() => window.destroy());
}

function setupPage(): string {
  return app.isPackaged ? join(process.resourcesPath, "setup.html") : join(app.getAppPath(), "src/setup.html");
}

function command(): string {
  return app.isPackaged
    ? join(process.resourcesPath, "sidecar/skyhand")
    : join(app.getAppPath(), "../.venv/bin/skyhand");
}

async function launch(): Promise<void> {
  await stopped;
  // Never beside the key form, where the model could type.
  if (quitting || server || changingKey || setupWindow) return;
  const missing = missingSetup(process.env);
  if (missing) {
    console.error(missing); // easier to copy from a terminal than from the dialog
    return report(missing);
  }
  let key: string;
  try {
    key = readKey(CONFIG, process.env);
  } catch (error) {
    return report(`Không đọc được khoá API (${(error as NodeJS.ErrnoException).code}).`);
  }
  if (!key) return openSetup();
  const abort = new AbortController();
  const started = startSidecar({
    command: command(),
    args: [],
    cwd: CONFIG,
    env: sidecarEnv(CONFIG, process.env),
    secrets: [key],
    signal: abort.signal,
    log: (line) => console.error(line),
    onExit: (message) => {
      if (server !== mine) return;
      server = null;
      closeMain();
      void report(message);
    },
  });
  const mine: Server = (server = { abort, started, url: null });
  try {
    mine.url = (await started).url;
    if (server === mine) openMain(mine.url);
  } catch (error) {
    if (server !== mine) return; // ended on purpose
    server = null;
    void report((error as Error).message);
  }
}

function closeMain(): void {
  const window = mainWindow;
  mainWindow = null;
  window?.destroy();
}

/** End the server, also one that is still starting. */
function shutdown(): Promise<unknown> {
  const old = server;
  server = null;
  closeMain();
  if (old) {
    old.abort.abort();
    const ended = old.started.then((sidecar) => sidecar.stop(), () => {});
    stopped = Promise.all([stopped, ended]);
  }
  return stopped;
}

async function report(message: string): Promise<void> {
  if (quitting) return;
  const { response } = await dialog.showMessageBox({
    type: "error",
    title: "skyhand",
    message,
    buttons: ["Thử lại", "Thoát"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) show();
  else app.quit();
}

async function stopControl(): Promise<void> {
  const asked = server;
  if (!asked?.url) return; // one still starting controls nothing
  if ((await postStop(PORT)) || server !== asked) return;
  await shutdown(); // it must not stay in control
  void report("Máy chủ không trả lời lệnh dừng nên đã bị tắt.");
}

async function changeKey(): Promise<void> {
  if (changingKey) return;
  changingKey = true;
  await shutdown(); // first, so that the model cannot type into the form
  changingKey = false;
  if (!quitting) openSetup();
}

/** The mono logo in the colour that shows on the desktop's panel. */
const trayIcon = () => join(LOGO, `skyhand-mono-${nativeTheme.shouldUseDarkColors ? "white" : "black"}-64.png`);

function main(): void {
  app.enableSandbox();
  if (!app.requestSingleInstanceLock()) return app.exit(0);

  app.on("second-instance", show);
  app.on("window-all-closed", () => {}); // stay in the tray
  app.on("web-contents-created", (_event, contents) => hardenContents(contents));
  app.on("before-quit", (event) => {
    event.preventDefault();
    if (quitting) return;
    quitting = true;
    tray?.destroy();
    setupWindow?.destroy();
    void shutdown().finally(() => app.exit(0));
  });
  ipcMain.handle("setup:save", (event, key: unknown): string | null => {
    if (!setupWindow || event.sender !== setupWindow.webContents) return "Không lưu được khoá API.";
    try {
      saveKey(CONFIG, String(key));
    } catch (error) {
      const { code, message } = error as NodeJS.ErrnoException;
      return code ? `Không lưu được khoá API (${code}).` : message;
    }
    setupWindow.close(); // which starts the server
    return null;
  });

  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null); // its shortcuts reload the page and open the tools
    hardenSession(session.defaultSession, null, desktopCapturer);
    hardenSession(session.fromPartition("setup"), null, desktopCapturer);
    hardenSession(session.fromPartition("skyhand"), ORIGIN, desktopCapturer);
    tray = createTray(trayIcon(), {
      open: show,
      stop: () => void stopControl(),
      stopSharing: () => void stopSharing(),
      changeKey: () => void changeKey(),
      quit: () => app.quit(),
    });
    nativeTheme.on("updated", () => {
      if (!quitting) tray?.setImage(trayIcon());
    });
    void launch();
  });
}

// Chromium's files go in a directory of its own, as the .env above it is the server's.
const data = join(CONFIG, "electron");
mkdirSync(data, { recursive: true, mode: 0o700 });
app.setPath("userData", data);

const debugging = ["remote-debugging-port", "remote-debugging-pipe"];
if (process.argv.includes("--stop")) {
  // For a keyboard shortcut. Before the instance lock: it needs only the server.
  void postStop(PORT).then((ok) => {
    if (!ok) console.error("Không có skyhand nào đang chạy để dừng.");
    app.exit(ok ? 0 : 1);
  });
} else if (app.isPackaged && debugging.some((name) => app.commandLine.hasSwitch(name))) {
  app.exit(1);
} else if (app.isPackaged && app.commandLine.hasSwitch("no-sandbox")) {
  // The AppImage's launcher adds it where user namespaces are not allowed.
  const message =
    "Hệ thống này không cho AppImage dùng sandbox của Chromium, nên skyhand không chạy để giữ an toàn. " +
    "Hãy cài bản .deb.";
  console.error(message);
  void app.whenReady().then(() => {
    dialog.showErrorBox("skyhand", message);
    app.exit(1);
  });
} else {
  main();
}
