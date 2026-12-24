/** Runs the setup form, so that its page needs no script of its own. */

import { ipcRenderer } from "electron";

window.addEventListener("DOMContentLoaded", () => {
  const form = document.querySelector("form")!;
  const input = document.querySelector("input")!;
  const button = document.querySelector("button")!;
  const problem = document.querySelector("#problem")!;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    problem.textContent = "";
    try {
      // null once saved; the app then closes this window
      problem.textContent = (await ipcRenderer.invoke("setup:save", input.value.trim())) as string | null;
    } catch {
      problem.textContent = "Không lưu được khoá API.";
    }
    button.disabled = false;
  });
});
