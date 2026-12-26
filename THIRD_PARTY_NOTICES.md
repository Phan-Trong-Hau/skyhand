# Third-party notices

Skyhand's own code, texts, logo and pictures are under the [MIT license](LICENSE). It is shipped with the work of others, which stays under
its own licences. This page is the overview; the full texts are made at build time from the versions that are really in the build:

- **The app.** `THIRD_PARTY_NOTICES.txt`, `LICENSE.electron.txt` and `LICENSES.chromium.html` are next to the program: in `/opt/skyhand`, or
  in the folder that `--appimage-extract` makes of the AppImage.
- **The website.** `uv run python packaging/notices.py site` prints them, after `npm ci` in `web/` and `site/`.

| In | Part | Licence |
| --- | --- | --- |
| app | Electron and Chromium | MIT, BSD-3-Clause and those in `LICENSES.chromium.html`; its `libffmpeg.so` is LGPL-2.1 |
| app | Python and what it contains (OpenSSL, SQLite and others) | PSF-2.0, Apache-2.0, public domain and others; all permissive |
| app | Python packages (Google GenAI, FastAPI, Pillow and others) | MIT, BSD, Apache-2.0, PSF-2.0; `certifi` is MPL-2.0, unmodified |
| app | PyInstaller's bootloader | GPL-2.0 with an exception that allows any licence for what it starts |
| AppImage | AppImage type 2 runtime | MIT; contains libfuse 3 under LGPL-2.1, with the [source and build](https://github.com/AppImage/type2-runtime) |
| app, website | React, Radix UI, Motion, Tailwind CSS and others | MIT; `tslib` is 0BSD |
| app, website | Lucide icons | ISC, some MIT |
| app, website | Inter, a font | SIL OFL 1.1 |
| website | Sounds, by [Techrul](https://freesound.org/people/Techrul/sounds/815614/) and [olehenriksen](https://freesound.org/people/olehenriksen/sounds/771250/) | CC0 1.0 |
| website | **GSAP** | **[Standard "no charge" licence](https://gsap.com/standard-license), not open source** |

GSAP is not in this repository and not in the app: `npm ci` in `site/` fetches it, and the built website contains it. Its licence allows that on
any website. It forbids GSAP in tools that let people build animations without code and compete with Webflow, so the built website as a whole
is not under the MIT license.
