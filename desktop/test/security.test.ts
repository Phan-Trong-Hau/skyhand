import { expect, test, vi } from "vitest";
import { hardenContents, hardenSession } from "../src/security";

const ORIGIN = "http://127.0.0.1:8765";
const PAGE = `${ORIGIN}/`;

function fakeSession(origin: string | null, sources: unknown[] | Error = [{ id: "screen:1" }]) {
  const handlers: Record<string, any> = {};
  const set = (name: string) => (handler: unknown) => (handlers[name] = handler);
  const session = {
    setPermissionRequestHandler: set("request"),
    setPermissionCheckHandler: set("check"),
    setDisplayMediaRequestHandler: set("display"),
    on: (name: string, handler: unknown) => (handlers[name] = handler),
  };
  const getSources = vi.fn(async () => {
    if (sources instanceof Error) throw sources;
    return sources;
  });
  hardenSession(session as any, origin, { getSources } as any);
  const request = (permission: string, details: object) =>
    new Promise((done) =>
      handlers.request({}, permission, done, { requestingUrl: PAGE, isMainFrame: true, ...details }),
    );
  const check = (permission: string, details: object, from = PAGE) =>
    handlers.check({}, permission, from, { requestingUrl: from, isMainFrame: true, ...details });
  const display = (more: object) =>
    new Promise((done) => {
      const frame = { parent: null };
      handlers.display({ frame, securityOrigin: PAGE, videoRequested: true, audioRequested: false, ...more }, done);
    });
  return { handlers, request, check, display, getSources };
}

test("the server's page may use the microphone and share the screen", async () => {
  const { request, check } = fakeSession(ORIGIN);
  expect(await request("media", { mediaTypes: ["audio"] })).toBe(true);
  expect(await request("display-capture", { mediaTypes: ["video"] })).toBe(true);
  expect(check("media", { mediaType: "audio" })).toBe(true);
  expect(check("display-capture", {})).toBe(true);
});

test("the camera and every other permission are denied", async () => {
  const { request, check } = fakeSession(ORIGIN);
  expect(await request("media", { mediaTypes: ["video"] })).toBe(false);
  expect(await request("media", { mediaTypes: ["audio", "video"] })).toBe(false);
  expect(await request("media", {})).toBe(false);
  expect(check("media", { mediaType: "video" })).toBe(false);
  for (const name of ["clipboard-read", "notifications", "openExternal", "fileSystem", "geolocation", "unknown"]) {
    expect(await request(name, {})).toBe(false);
    expect(check(name, {})).toBe(false);
  }
});

test.each([
  "http://127.0.0.1:8766/",
  "https://127.0.0.1:8765/",
  "http://localhost:8765/",
  "http://127.0.0.1:8765.evil.example/",
  "file:///etc/passwd",
  "about:blank",
  "",
])("a foreign page %j gets nothing", async (url) => {
  const { request, check, display, getSources } = fakeSession(ORIGIN);
  expect(await request("media", { mediaTypes: ["audio"], requestingUrl: url })).toBe(false);
  expect(await request("display-capture", { requestingUrl: url })).toBe(false);
  expect(check("media", { mediaType: "audio" }, url)).toBe(false);
  expect(await display({ securityOrigin: url })).toBeNull();
  expect(getSources).not.toHaveBeenCalled();
});

test("a frame inside the page gets nothing", async () => {
  const { request, check, display } = fakeSession(ORIGIN);
  expect(await request("media", { mediaTypes: ["audio"], isMainFrame: false })).toBe(false);
  expect(check("media", { mediaType: "audio", isMainFrame: false })).toBe(false);
  expect(await display({ frame: { parent: {} } })).toBeNull();
  expect(await display({ frame: null })).toBeNull();
});

test("without an origin nothing at all is allowed", async () => {
  const { request, check, display } = fakeSession(null);
  expect(await request("media", { mediaTypes: ["audio"] })).toBe(false);
  expect(check("media", { mediaType: "audio" })).toBe(false);
  expect(await display({})).toBeNull();
  expect(await request("media", { mediaTypes: ["audio"], requestingUrl: "file:///x" })).toBe(false);
});

test("the screen comes from the system picker, whole screens only and no preview", async () => {
  const { display, getSources } = fakeSession(ORIGIN);
  expect(await display({})).toEqual({ video: { id: "screen:1" } });
  expect(getSources).toHaveBeenCalledWith({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
});

test("a cancelled or unclear choice shares nothing", async () => {
  expect(await fakeSession(ORIGIN, new Error("cancelled")).display({})).toBeNull();
  expect(await fakeSession(ORIGIN, []).display({})).toBeNull();
  // Without the portal every screen is listed and nobody has picked one.
  expect(await fakeSession(ORIGIN, [{ id: "a" }, { id: "b" }]).display({})).toBeNull();
});

test("downloads are cancelled", () => {
  const event = { preventDefault: vi.fn() };
  fakeSession(ORIGIN).handlers["will-download"](event);
  expect(event.preventDefault).toHaveBeenCalled();
});

test("navigation, new windows and webviews are blocked", () => {
  const handlers: Record<string, any> = {};
  let open: any;
  hardenContents({
    on: (name: string, handler: unknown) => (handlers[name] = handler),
    setWindowOpenHandler: (handler: unknown) => (open = handler),
  } as any);
  expect(open({ url: PAGE })).toEqual({ action: "deny" });
  for (const name of ["will-frame-navigate", "will-redirect", "will-attach-webview"]) {
    const event = { preventDefault: vi.fn(), url: "https://evil.example/" };
    handlers[name](event);
    expect(event.preventDefault).toHaveBeenCalled();
  }
});
