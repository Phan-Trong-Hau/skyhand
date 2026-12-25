/** The buttons that copy a box of commands. Without them the text can still be selected. */
export function copyButtons(): void {
  const announcement = document.querySelector("#copied")!;
  for (const button of document.querySelectorAll<HTMLButtonElement>(".code button")) {
    const visible = button.querySelector("span")!; // the rest is the box's name, for screen readers
    const label = visible.textContent;
    button.hidden = !navigator.clipboard;
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(button.parentElement?.querySelector("code")?.textContent ?? "");
      } catch {
        return; // refused: the text can still be selected
      }
      visible.textContent = announcement.textContent = button.dataset.copied ?? label;
      setTimeout(() => {
        visible.textContent = label;
        announcement.textContent = "";
      }, 2000);
    });
  }
}
