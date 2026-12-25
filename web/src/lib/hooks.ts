import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { LIMIT_ERROR } from "./describe";
import type { AppState } from "./store";

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const list = matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}

/** Keep a scroller at its end as `content` grows, unless the user scrolled up. */
export function useStickToBottom<T extends HTMLElement>(content: unknown) {
  const ref = useRef<T>(null);
  const [pinned, setPinned] = useState(true);
  useLayoutEffect(() => {
    if (pinned && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [content, pinned]);
  useEffect(() => {
    const element = ref.current!;
    if (!pinned) return;
    const observer = new ResizeObserver(() => (element.scrollTop = element.scrollHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [pinned]);
  const onScroll = () => {
    const { scrollHeight, scrollTop, clientHeight } = ref.current!;
    setPinned(scrollHeight - scrollTop - clientHeight < 24);
  };
  return { ref, pinned, onScroll, toBottom: () => setPinned(true) };
}

/** Whether the model is out of actions; only the user's speech gives it more. */
export function useLimitReached({ actions, lines }: AppState): boolean {
  const last = actions.at(-1);
  const hit = last && "error" in last.result && last.result.error === LIMIT_ERROR ? last : null;
  const spoken = lines.filter((line) => line.who === "user");
  const speech = `${spoken.length}:${spoken.at(-1)?.text}`;
  const [seen, setSeen] = useState({ hit, speech });
  if (seen.hit !== hit) setSeen({ hit, speech });
  return hit !== null && (seen.hit !== hit || seen.speech === speech);
}

interface Loaded<T> {
  data?: T;
  error?: string;
}

/** `load` must keep its identity; what it brought stays while it is reloaded. */
export function useLoad<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded<T>>({});
  useEffect(() => {
    let wanted = true;
    load().then(
      (data) => wanted && setLoaded({ data }),
      (error: Error) => wanted && setLoaded(({ data }) => ({ data, error: error.message })),
    );
    return () => {
      wanted = false;
    };
  }, [load, attempt]);
  const reload = () => setAttempt((n) => n + 1);
  const retry = () => {
    setLoaded(({ data }) => ({ data }));
    reload();
  };
  return { ...loaded, reload, retry };
}
