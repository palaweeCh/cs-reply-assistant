// The admin token lives in sessionStorage: it survives reloads in this tab and is gone when the tab closes.
const KEY = "cs.adminToken";

export function readAdminToken(): string | null {
  try {
    const value = window.sessionStorage.getItem(KEY);
    return value && value.trim() !== "" ? value : null;
  } catch {
    return null;
  }
}

export function writeAdminToken(token: string | null): void {
  try {
    if (token === null) window.sessionStorage.removeItem(KEY);
    else window.sessionStorage.setItem(KEY, token);
  } catch {
    // Storage can be blocked (private mode); the token then lasts only for this page view.
  }
}
