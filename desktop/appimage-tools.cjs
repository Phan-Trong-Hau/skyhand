// electron-builder puts old copies of libindicator (GPL-3.0), libappindicator, libgconf, libnotify,
// libXss and libXtst into every AppImage. Electron loads none of them but libnotify, which it takes
// from the system. There is no option to leave them out, so the AppImage is made with a copy of
// electron-builder's tools that has no libraries; packaging/check.py fails if any come back.
const { cpSync, mkdirSync, rmSync } = require("node:fs");
const { dirname, join } = require("node:path");

const root = join(__dirname, "..");
const { getAppImageTools } = require("app-builder-lib/out/toolsets/linux");

module.exports = async ({ arch, packager }) => {
  const tools = await getAppImageTools(packager.config.toolsets.appimage, arch);
  const copy = join(root, "dist/appimage-tools");
  rmSync(copy, { recursive: true, force: true });
  cpSync(dirname(tools.mksquashfs), copy, { recursive: true, verbatimSymlinks: true });
  rmSync(join(copy, "lib"), { recursive: true });
  for (const name of ["x64", "ia32", "arm64", "arm32"]) mkdirSync(join(copy, "lib", name), { recursive: true });
  process.env.APPIMAGE_TOOLS_PATH = copy;
};
