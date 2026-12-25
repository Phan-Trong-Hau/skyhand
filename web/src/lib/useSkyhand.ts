import { useEffect, useState, useSyncExternalStore } from "react";
import { loadLanguage } from "./language";
import { SkyhandClient } from "./session";
import { takeToken } from "./token";

/** The one session of the page; call it once, near the root. */
export function useSkyhand() {
  const [client] = useState(() => new SkyhandClient());
  const { state, screen } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  useEffect(() => {
    // A new link pasted into this tab only changes the hash.
    const load = () => {
      if (!takeToken()) return;
      void loadLanguage();
      void client.loadLevel();
      void client.loadServed();
      void client.loadKey();
    };
    // From the desktop app, which destroys the window unless they are taken.
    const take = (act: () => void) => (event: Event) => {
      act();
      event.preventDefault();
    };
    const [onEnd, onUnshare] = [take(client.end), take(client.stopSharing)];
    addEventListener("hashchange", load);
    addEventListener("skyhand:end", onEnd);
    addEventListener("skyhand:unshare", onUnshare);
    load(); // in the app it comes later, in the hash
    return () => {
      removeEventListener("hashchange", load);
      removeEventListener("skyhand:end", onEnd);
      removeEventListener("skyhand:unshare", onUnshare);
      client.stopSharing();
    };
  }, [client]);
  const { start, end, arm, stop, confirm, sendText, setMic, setSpeaker } = client;
  const { setLevel, pause, resume, stopSharing, loadKey } = client;
  const { micLevel, outLevel } = client;
  return {
    state,
    screen,
    start,
    end,
    arm,
    stop,
    confirm,
    sendText,
    setMic,
    setSpeaker,
    setLevel,
    pause,
    resume,
    stopSharing,
    loadKey,
    micLevel,
    outLevel,
  };
}

export type Session = ReturnType<typeof useSkyhand>;
