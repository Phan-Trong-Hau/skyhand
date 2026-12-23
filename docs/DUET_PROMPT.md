# Lời giao việc cho Duet

Dán đoạn dưới vào claude.ai/duet (Duet cần được cấp quyền vào repo private `skyhand`).

---

Implement the project in my GitHub repository `skyhand`.

1. Read `docs/superpowers/specs/2026-12-23-skyhand-design.md`, then
   `docs/superpowers/plans/2026-12-23-skyhand.md`.
2. Do Tasks 1–7 in order, test first, one commit per task, on a branch `build/v1`.
3. Before Task 4, check the Live API names against https://aistudio.google.com/docs/live-api/
   and the installed `google-genai`. Where they differ from the plan, follow the docs and say so.
4. Do not commit any API key. Tests must not need network, a key, a display or /dev/uinput.
5. You cannot run the hardware checks; leave them unchecked and do not claim they pass.
6. Open a pull request. In it list: what passes, what you changed from the plan, what I must
   verify on my machine. Do not merge.
