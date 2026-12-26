/** What the pages may do. The model can click and type in these windows. */

import type { DesktopCapturer, Session, WebContents } from "electron";

function sameOrigin(url: string | undefined, origin: string | null): boolean {
  if (!url || !origin || !URL.canParse(url)) return false;
  return new URL(url).origin === origin;
}

/**
 * Allow the page at `origin` its microphone and the screen, and deny everything
 * else to everyone. With null, deny everything.
 */
export function hardenSession(session: Session, origin: string | null, capturer: DesktopCapturer): void {
  session.setPermissionRequestHandler((_contents, permission, done, details) => {
    if (!details.isMainFrame || !sameOrigin(details.requestingUrl, origin)) return done(false);
    if (permission === "display-capture") return done(true); // the display media handler decides
    const types = "mediaTypes" in details ? details.mediaTypes : undefined;
    done(permission === "media" && types?.length === 1 && types[0] === "audio");
  });
  session.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
    if (!details.isMainFrame || !sameOrigin(requestingOrigin, origin)) return false;
    return permission === "display-capture" || (permission === "media" && details.mediaType === "audio");
  });
  session.setDisplayMediaRequestHandler((request, done) => {
    // Refused by null, which rejects the page's promise.
    const deny = () => done(null as never);
    if (!request.frame || request.frame.parent || !sameOrigin(request.securityOrigin, origin)) return deny();
    // On Wayland, the only session the app supports, this opens the desktop
    // portal's picker and gives the one screen chosen there. Whole screens only,
    // as clicks are mapped onto one. The empty size asks for no preview picture.
    capturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }).then((sources) => {
      // X11 has no picker and lists every screen. Several are refused, but a
      // single one cannot be told from a choice.
      if (sources.length === 1) done({ video: sources[0]! });
      else deny();
    }, deny);
  });
  session.on("will-download", (event) => event.preventDefault());
}

/** Keep the contents on the page the app loaded: loadURL does not raise these events. */
export function hardenContents(contents: WebContents): void {
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-frame-navigate", (event) => event.preventDefault());
  contents.on("will-redirect", (event) => event.preventDefault());
  contents.on("will-attach-webview", (event) => event.preventDefault());
}
