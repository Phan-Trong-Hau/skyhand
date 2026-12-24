import { useEffect, useState, useSyncExternalStore } from "react";
import { SkyhandClient, takeToken } from "./session";

/** The one session of the page; call it once, near the root. */
export function useSkyhand() {
  const [client] = useState(() => new SkyhandClient());
  const { state, screen } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  useEffect(() => {
    // A new link pasted into this tab only changes the hash.
    const onHash = () => void takeToken();
    addEventListener("hashchange", onHash);
    return () => {
      removeEventListener("hashchange", onHash);
      client.end();
    };
  }, [client]);
  const { start, end, arm, stop, confirm, sendText, setMic, setSpeaker, setFast } = client;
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
    setFast,
    micLevel,
    outLevel,
  };
}

export type Session = ReturnType<typeof useSkyhand>;
