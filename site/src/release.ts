/** What can be downloaded, and every command that the install section and the docs show. */

export const REPO = "https://github.com/Phan-Trong-Hau/skyhand";

/** The newest published release, such as "0.1.0". Null while there is none: see CONTRIBUTING.md. */
export const RELEASE: string | null = "0.1.0";

/** What `make package` builds, as in desktop/package.json. */
export const VERSION = "0.1.0";

const BUILD = "make package CHECK_FLAGS=--without-input";
const SOURCE = `git clone ${REPO}.git\ncd skyhand\nmake setup`;
const RULE_FILE = "/etc/udev/rules.d/60-skyhand-uinput.rules";
const ACCESS = `echo 'KERNEL=="uinput", TAG+="uaccess", OPTIONS+="static_node=uinput"' | sudo tee ${RULE_FILE}
sudo udevadm control --reload && sudo udevadm trigger`;

export function downloads(release: string | null) {
  const version = release ?? VERSION;
  const base = `${REPO}/releases/download/v${version}`;
  const deb = `skyhand_${version}_amd64.deb`;
  const appImage = `skyhand-${version}.AppImage`;
  return {
    deb,
    appImage,
    links: release ? { deb: `${base}/${deb}`, appImage: `${base}/${appImage}`, sums: `${base}/SHA256SUMS` } : null,
    commands: {
      build: `${SOURCE}\n${BUILD}\ncd dist/packages`,
      verify: "sha256sum --check --ignore-missing SHA256SUMS",
      deb: `sudo apt install ./${deb}`,
      appImage: `chmod +x ${appImage}\n./${appImage}`,
      source: SOURCE,
      access: `sudo apt install wl-clipboard\n${ACCESS}`,
      run: "make doctor\nmake run",
      doctorDeb: "skyhand --doctor",
      doctorAppImage: `./${appImage} --doctor`,
      doctorSource: "make doctor",
      stopDeb: "skyhand --stop",
      stopOther: "curl -X POST http://127.0.0.1:8765/api/stop",
      updateSource: "git pull\nmake setup",
      removeDeb: "sudo apt remove skyhand",
      removeRule: `sudo rm ${RULE_FILE}`,
      service: "systemctl --user stop skyhand",
      check: "make lint test build",
      app: "make app",
    },
  };
}

export type Command = keyof ReturnType<typeof downloads>["commands"];
