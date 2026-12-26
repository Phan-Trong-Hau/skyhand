const TOKEN_KEY = "skyhand-token";

/** Move the token from the address bar to this tab's storage and return it. */
export function takeToken(): string {
  const hash = location.hash.slice(1);
  if (hash) {
    sessionStorage.setItem(TOKEN_KEY, hash);
    history.replaceState(history.state, "", location.pathname + location.search);
  }
  return sessionStorage.getItem(TOKEN_KEY) ?? "";
}
