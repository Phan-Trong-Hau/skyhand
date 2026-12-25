import { useText } from "../../lib/language";
import { Button } from "./button";

export const Loading = () => <p className="px-4 py-2 text-[13px] text-ink-2">{useText().past.loading}</p>;

export function Problem({ text, retry }: { text: string; retry: () => void }) {
  const t = useText();
  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-2 text-[13px] text-stop-ink">
      <p>{text}</p>
      <Button onClick={retry}>{t.past.retry}</Button>
    </div>
  );
}
