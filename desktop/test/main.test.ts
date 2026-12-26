import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi, type Mock } from "vitest";

const URL_ = "http://127.0.0.1:8765/#s3cret-token";
const PAGE = "http://127.0.0.1:8765/";
const KEY = "AIzaFakeKeyForTests0123456789";
const tick = () => new Promise((done) => setTimeout(done, 5));

class FakeWindow extends EventEmitter {
  static all: FakeWindow[] = [];
  static loadError: Error | null = null;
  loaded: string[] = [];
  gone = false;
  webContents = Object.assign(new EventEmitter(), { id: FakeWindow.all.length + 1, setWindowOpenHandler: vi.fn(), executeJavaScript: vi.fn(async (_code: string): Promise<unknown> => undefined) });
  hide = vi.fn();
  isDestroyed = () => this.gone;
  show = vi.fn();
  focus = vi.fn();
  restore = vi.fn();
  isMinimized = () => true;
  constructor(readonly options: any) {
    super();
    FakeWindow.all.push(this);
  }
  loadURL = vi.fn(async (url: string) => {
    this.loaded.push(url);
    if (FakeWindow.loadError) throw FakeWindow.loadError;
  });
  close() {
    let kept = false;
    this.emit("close", { preventDefault: () => (kept = true) });
    if (!kept) this.destroy();
  }
  destroy() {
    if (this.gone) return;
    this.gone = true;
    this.emit("closed");
  }
}

let app: any;
let menu: any[];
let trayClick: () => void;
const languageFile = () => join(process.env.XDG_CONFIG_HOME!, "skyhand", "language");
let dialog: any;
let sidecar: { startSidecar: any; postShow: any; postStop: any; PORT: number };
let stop: any;
let doctor: any;
let missing: string[]; // one for each look
let nativeTheme: any;
let trayImages: string[];
let setToolTip: Mock;
const argv = process.argv;

async function boot({ key = true, language = "", packaged = false, lock = true, response = 1, args = [] as string[], switches = [] as string[] } = {}) {
  vi.resetModules();
  FakeWindow.all = [];
  const config = mkdtempSync(join(tmpdir(), "skyhand-"));
  vi.stubEnv("XDG_CONFIG_HOME", config);
  vi.stubEnv("GEMINI_API_KEY", undefined);
  mkdirSync(join(config, "skyhand"));
  if (key) writeFileSync(join(config, "skyhand", ".env"), `GEMINI_API_KEY=${KEY}\n`);
  if (language) writeFileSync(languageFile(), language);
  process.argv = ["electron", ".", ...args];
  Object.assign(process, { resourcesPath: "/opt/skyhand/resources" }); // set by Electron
  app = Object.assign(new EventEmitter(), {
    isPackaged: packaged,
    enableSandbox: vi.fn(),
    setPath: vi.fn(),
    getAppPath: () => "/app",
    getVersion: () => "1.2.3",
    requestSingleInstanceLock: vi.fn(() => lock),
    whenReady: () => Promise.resolve(),
    commandLine: { hasSwitch: (name: string) => switches.includes(name) },
    exit: vi.fn(),
    quit: vi.fn(() => app.emit("before-quit", { preventDefault: vi.fn() })),
  });
  dialog = { showMessageBox: vi.fn(async () => ({ response })), showErrorBox: vi.fn() };
  nativeTheme = Object.assign(new EventEmitter(), { shouldUseDarkColors: true });
  trayImages = [];
  setToolTip = vi.fn();
  const session = () => ({
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    setDisplayMediaRequestHandler: vi.fn(),
    on: vi.fn(),
  });
  vi.doMock("electron", () => ({
    app,
    dialog,
    BrowserWindow: FakeWindow,
    desktopCapturer: {},
    Menu: { setApplicationMenu: vi.fn(), buildFromTemplate: (items: any[]) => (menu = items) },
    nativeTheme,
    session: { defaultSession: session(), fromPartition: vi.fn(session) },
    Tray: class {
      constructor(image: string) {
        trayImages.push(image);
      }
      setImage = (image: string) => trayImages.push(image);
      setToolTip = setToolTip;
      destroy = vi.fn();
      setContextMenu = vi.fn();
      on = (_: string, handler: () => void) => (trayClick = handler);
    },
  }));
  vi.doMock("../src/sidecar", () => sidecar);
  vi.doMock("../src/doctor", () => ({ doctor }));
  vi.doMock("../src/requirements", () => ({ missingSetup: () => missing.shift() ?? null }));
  await import("../src/main");
  await tick();
}

const item = (label: RegExp) => menu.find((entry) => label.test(entry.label ?? "")).click();

beforeEach(() => {
  missing = [];
  doctor = vi.fn(async () => ({ lines: ["ok    port"], ok: true }));
  stop = vi.fn(async () => {});
  sidecar = { startSidecar: vi.fn(async () => ({ url: URL_, stop })), postShow: vi.fn(async () => true), postStop: vi.fn(async () => true), PORT: 8765 };
});
afterEach(() => {
  process.argv = argv;
  FakeWindow.loadError = null;
  app.emit("before-quit", { preventDefault: () => {} }); // which ends the watch on the settings
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("shows the server's page in a locked down window that asks to stay on top", async () => {
  await boot();
  const [window] = FakeWindow.all;
  expect(window!.loaded).toEqual([PAGE]);
  expect(window!.options.alwaysOnTop).toBe(true);
  expect(window!.options.webPreferences).toMatchObject({ contextIsolation: true, sandbox: true, nodeIntegration: false });
  expect(window!.options.webPreferences.preload).toBeUndefined();
  expect(window!.webContents.executeJavaScript).toHaveBeenCalledExactlyOnceWith('location.hash = "#s3cret-token"');
  // Only its start and nothing else: control is for the user to turn on.
  expect(sidecar.postStop).not.toHaveBeenCalled();
});

test("the key is in neither the command nor its arguments", async () => {
  await boot();
  const { command, args } = sidecar.startSidecar.mock.calls[0][0];
  expect(JSON.stringify([command, args])).not.toContain(KEY);
  expect(sidecar.startSidecar.mock.calls[0][0].secrets()).toEqual([KEY]); // kept out of the log
});

test("developer tools are off in the packaged app", async () => {
  await boot({ packaged: true });
  expect(FakeWindow.all[0]!.options.webPreferences.devTools).toBe(false);
  expect(sidecar.startSidecar.mock.calls[0][0].command).toBe("/opt/skyhand/resources/sidecar/skyhand");
});

test.each(["remote-debugging-port", "remote-debugging-pipe"])("the packaged app refuses --%s", async (name) => {
  await boot({ packaged: true, switches: [name] });
  expect(app.exit).toHaveBeenCalledWith(1);
  expect(sidecar.startSidecar).not.toHaveBeenCalled();
});

test("the packaged app does not run without the sandbox", async () => {
  const print = vi.spyOn(console, "error").mockImplementation(() => {});
  await boot({ packaged: true, switches: ["no-sandbox"] });
  expect(print.mock.calls[0]![0]).toContain(".deb");
  expect(dialog.showErrorBox).toHaveBeenCalledOnce();
  expect(app.exit).toHaveBeenCalledWith(1);
  expect(sidecar.startSidecar).not.toHaveBeenCalled();
});

test("prints and shows what to install, and looks again on a retry", async () => {
  const print = vi.spyOn(console, "error").mockImplementation(() => {});
  missing = ["sudo apt install something"];
  await boot();
  expect(print).toHaveBeenCalledWith("sudo apt install something");
  expect(dialog.showMessageBox.mock.calls[0][0].message).toBe("sudo apt install something");
  expect(sidecar.startSidecar).not.toHaveBeenCalled();

  missing = ["sudo apt install something"];
  await boot({ response: 0 });
  expect(dialog.showMessageBox).toHaveBeenCalledOnce();
  expect(FakeWindow.all[0]!.loaded).toEqual([PAGE]);
});

test("the window and the tray bear the name as people read it", async () => {
  await boot();
  expect(FakeWindow.all[0]!.options.title).toBe("Skyhand");
  expect(setToolTip).toHaveBeenCalledExactlyOnceWith("Skyhand");
});

test("the logo is the window's icon, and the tray's follows the theme", async () => {
  await boot({ packaged: true });
  expect(FakeWindow.all[0]!.options.icon).toBe("/app/logo/skyhand-512.png");
  nativeTheme.shouldUseDarkColors = false;
  nativeTheme.emit("updated");
  expect(trayImages).toEqual(["/app/logo/skyhand-mono-white-64.png", "/app/logo/skyhand-mono-black-64.png"]);
});

test("--stop only takes control away", async () => {
  await boot({ args: ["--stop"] });
  expect(sidecar.postStop).toHaveBeenCalledOnce();
  expect(app.exit).toHaveBeenCalledWith(0);
  expect(app.setPath).toHaveBeenCalledWith("userData", expect.stringMatching(/\/skyhand\/electron$/));
  expect(app.requestSingleInstanceLock).not.toHaveBeenCalled();
  expect(sidecar.startSidecar).not.toHaveBeenCalled();
});

test("--stop fails loudly", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  sidecar.postStop.mockResolvedValue(false);
  await boot({ args: ["--stop"] });
  expect(app.exit).toHaveBeenCalledWith(1);
  expect(console.error).toHaveBeenCalled();
});

test.each([[true, 0], [false, 1]])("--doctor prints its checks and starts nothing (all well: %s)", async (ok, code) => {
  const print = vi.spyOn(console, "log").mockImplementation(() => {});
  doctor.mockResolvedValue({ lines: ["ok    wayland", "ok    port"], ok });
  await boot({ args: ["--doctor"], packaged: true, switches: ["no-sandbox"] });
  expect(print).toHaveBeenCalledExactlyOnceWith("Skyhand 1.2.3\nok    wayland\nok    port");
  expect(doctor).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ language: "en", sandboxed: false }));
  expect(app.exit).toHaveBeenCalledExactlyOnceWith(code);
  expect(app.requestSingleInstanceLock).not.toHaveBeenCalled();
  expect(sidecar.startSidecar).not.toHaveBeenCalled();
});

test("a second instance ends, and the first shows its window", async () => {
  await boot({ lock: false });
  expect(app.exit).toHaveBeenCalledWith(0);
  expect(sidecar.startSidecar).not.toHaveBeenCalled();

  await boot();
  app.emit("second-instance");
  const [window] = FakeWindow.all;
  expect(window!.restore).toHaveBeenCalled();
  expect(window!.show).toHaveBeenCalled();
  expect(window!.focus).toHaveBeenCalled();
  expect(sidecar.postShow).toHaveBeenCalledWith(URL_); // the server may have minimised it
  expect(FakeWindow.all).toHaveLength(1);
});

test("closing the window ends the session and control, but keeps the page for the next", async () => {
  await boot();
  const window = FakeWindow.all[0]!;
  window.webContents.executeJavaScript.mockResolvedValue(true);
  window.close();
  expect(sidecar.postStop).toHaveBeenCalled();
  expect(window.hide).toHaveBeenCalledOnce();
  await tick();
  expect(window.webContents.executeJavaScript.mock.lastCall![0]).toContain('"skyhand:end"');
  expect(window.gone).toBe(false);
  trayClick();
  await tick();
  expect(FakeWindow.all).toHaveLength(1);
  expect(window.show).toHaveBeenCalledOnce();
});

test.each([
  ["does not know how", async () => undefined],
  ["fails", async () => Promise.reject(new Error("gone"))],
  ["hangs", () => new Promise(() => {})],
])("a page that %s to end its session goes with the window", async (_, answer) => {
  await boot();
  vi.useFakeTimers();
  FakeWindow.all[0]!.webContents.executeJavaScript.mockImplementation(answer);
  FakeWindow.all[0]!.close();
  await vi.advanceTimersByTimeAsync(2000);
  vi.useRealTimers();
  expect(FakeWindow.all[0]!.gone).toBe(true);
  expect(app.quit).not.toHaveBeenCalled();
  trayClick();
  await tick();
  expect(FakeWindow.all[1]!.loaded).toEqual([PAGE]);
  expect(sidecar.startSidecar).toHaveBeenCalledOnce();
});

test.each([true, false])("the tray ends the screen share, by the page or without it: %s", async (taken) => {
  await boot();
  const window = FakeWindow.all[0]!;
  window.webContents.executeJavaScript.mockResolvedValue(taken);
  item(/Stop sharing/);
  await tick();
  expect(window.webContents.executeJavaScript.mock.lastCall![0]).toContain('"skyhand:unshare"');
  expect(window.gone).toBe(!taken);
});

test("without a key it opens as always, and asks for nothing", async () => {
  await boot({ key: false });
  expect(FakeWindow.all.map((window) => window.loaded)).toEqual([[PAGE]]);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

test("the tray opens the page's settings, and leaves the server alone", async () => {
  await boot();
  const window = FakeWindow.all[0]!;
  window.webContents.executeJavaScript.mockResolvedValue(true);
  item(/API key/);
  await tick();
  expect(window.show).toHaveBeenCalled();
  expect(window.webContents.executeJavaScript.mock.lastCall![0]).toContain('"skyhand:settings"');
  expect(FakeWindow.all).toHaveLength(1);
  expect(stop).not.toHaveBeenCalled();
});

test("a page that is still starting opens its settings later, once", async () => {
  let started = (_: unknown) => {};
  sidecar.startSidecar.mockReturnValue(new Promise((done) => (started = done)));
  await boot();
  item(/API key/);
  started({ url: URL_, stop });
  await tick();
  const run = FakeWindow.all[0]!.webContents.executeJavaScript;
  const asked = () => run.mock.calls.filter(([code]) => code.includes("skyhand:settings")).length;
  expect(asked()).toBe(1);
  run.mockResolvedValue(true);
  await vi.waitFor(() => expect(asked()).toBe(2));
  await new Promise((done) => setTimeout(done, 300));
  expect(asked()).toBe(2);
});

test("the tray stops control", async () => {
  await boot();
  item(/Stop control/);
  await tick();
  expect(sidecar.postStop).toHaveBeenCalled();
  expect(stop).not.toHaveBeenCalled();
});

test("when stopping control fails, the server is ended", async () => {
  await boot();
  sidecar.postStop.mockResolvedValue(false);
  item(/Stop control/);
  await tick();
  expect(stop).toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalled();
});

test("quitting waits for the server to end", async () => {
  await boot();
  let ended = () => {};
  stop.mockReturnValue(new Promise<void>((done) => (ended = done)));
  item(/Quit/);
  await tick();
  expect(FakeWindow.all[0]!.gone).toBe(true);
  expect(app.exit).not.toHaveBeenCalled();
  ended();
  await tick();
  expect(app.exit).toHaveBeenCalledWith(0);
});

test("quitting while the server starts aborts it", async () => {
  sidecar.startSidecar.mockImplementation(
    ({ signal }: any) => new Promise((_, fail) => signal.addEventListener("abort", () => fail(new Error("aborted")))),
  );
  await boot();
  app.quit();
  await tick();
  expect(app.exit).toHaveBeenCalledWith(0);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
});

test("a server that dies is reported, and can be started again", async () => {
  await boot();
  dialog.showMessageBox.mockResolvedValueOnce({ response: 0 });
  sidecar.startSidecar.mock.calls[0][0].onExit("The Skyhand server has stopped.");
  await tick();
  expect(FakeWindow.all[0]!.gone).toBe(true);
  expect(dialog.showMessageBox.mock.calls[0][0].message).toContain("has stopped");
  expect(sidecar.startSidecar).toHaveBeenCalledTimes(2);
  expect(FakeWindow.all[1]!.loaded).toEqual([PAGE]);
});

test("a failed start is reported and quits if the user says so", async () => {
  sidecar.startSidecar.mockRejectedValue(new Error("Port 8765 is in use"));
  await boot();
  expect(dialog.showMessageBox.mock.calls[0][0].message).toContain("Port 8765");
  expect(app.quit).toHaveBeenCalled();
});

test("a page that fails to load is reported without the token", async () => {
  const rejected = vi.fn();
  process.on("unhandledRejection", rejected);
  FakeWindow.loadError = new Error(`ERR_FAILED (-2) loading '${URL_}'`);
  await boot();
  process.off("unhandledRejection", rejected);
  expect(rejected).not.toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalledOnce();
  expect(JSON.stringify(dialog.showMessageBox.mock.calls)).not.toContain("s3cret-token");
  // Electron itself prints the URL it could not load.
  expect(FakeWindow.all[0]!.loaded).toEqual([PAGE]);
  expect(FakeWindow.all[0]!.webContents.executeJavaScript).not.toHaveBeenCalled();
});

test("a crashed page is reported and its window closed", async () => {
  await boot();
  FakeWindow.all[0]!.webContents.emit("render-process-gone", {}, { reason: "crashed" });
  await tick();
  expect(FakeWindow.all[0]!.gone).toBe(true);
  expect(sidecar.postStop).toHaveBeenCalled();
  expect(dialog.showMessageBox).toHaveBeenCalledOnce();
});

test("the tray's stop leaves a starting server alone", async () => {
  let started = (_: unknown) => {};
  sidecar.startSidecar.mockReturnValue(new Promise((done) => (started = done)));
  sidecar.postStop.mockResolvedValue(false); // it does not listen yet
  await boot();
  item(/Stop control/);
  await tick();
  expect(sidecar.startSidecar.mock.calls[0][0].signal.aborted).toBe(false);
  expect(dialog.showMessageBox).not.toHaveBeenCalled();
  started({ url: URL_, stop });
  await tick();
  expect(FakeWindow.all[0]!.loaded).toEqual([PAGE]);
});

const labels = () => menu.map((entry) => entry.label).filter(Boolean);

test("the tray and the dialogs are in English unless Vietnamese was chosen", async () => {
  await boot({ language: "fr\n" });
  expect(labels()).toEqual(["Open Skyhand", "Stop control", "Stop sharing the screen", "Change the API key…", "Quit"]);
  await boot({ language: "vi\n" });
  expect(labels()).toEqual(["Mở Skyhand", "Dừng điều khiển", "Ngừng chia sẻ màn hình", "Đổi khoá API…", "Thoát"]);
  FakeWindow.all[0]!.webContents.emit("render-process-gone", {}, { reason: "crashed" });
  await tick();
  expect(dialog.showMessageBox.mock.calls[0][0]).toMatchObject({ message: "Cửa sổ Skyhand gặp lỗi và đã đóng.", buttons: ["Thử lại", "Thoát"] });
});

test("the tray follows a language chosen in the page", async () => {
  await boot();
  // As the server writes it: a new file in place of the old one.
  for (const [language, label] of [["vi", "Thoát"], ["en", "Quit"]] as const) {
    writeFileSync(`${languageFile()}.1`, `${language}\n`);
    renameSync(`${languageFile()}.1`, languageFile());
    await vi.waitFor(() => expect(labels()).toContain(label));
  }
  item(/Stop control/);
  await tick();
  expect(sidecar.postStop).toHaveBeenCalled();
});

test("the server's errors come in the language of the moment", async () => {
  await boot();
  const { language } = sidecar.startSidecar.mock.calls[0][0];
  expect(language()).toBe("en");
  writeFileSync(languageFile(), "vi\n");
  expect(language()).toBe("vi");
});
