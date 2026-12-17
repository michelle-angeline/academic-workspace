// Remembers who is signed in and which page is open, so a page refresh lands back on the same page.
// Uses sessionStorage: it survives refreshes but is cleared when the browser tab is closed, so the
// next person on a shared computer doesn't open someone else's account.
// Only ids are stored; the user and task themselves are re-loaded from the database on refresh.
const KEY = 'athena:session';

// -> { userId, page, workspaceId, taskId } or null
export function loadSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY));
    return saved && saved.userId ? saved : null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // Storage full or blocked (e.g. private mode): refresh just goes back to sign-in
  }
}

export function clearSession() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
