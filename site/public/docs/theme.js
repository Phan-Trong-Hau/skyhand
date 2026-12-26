// Before the first paint, so that a chosen theme does not flash. docs/main.ts saves the choice.
try {
  const theme = localStorage.getItem("skyhand-docs-theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  // no storage: the system's theme
}
