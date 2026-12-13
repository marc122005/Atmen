const STORAGE_KEY = "atmen-return-path";
/** Only an emergency card, so nothing can send people to another page or site. */
const ALLOWED = /^\/e\/[\w-]+$/;

/**
 * Where to go after signing in, when someone had to sign in first. Kept in this tab and not in the
 * address, because the path has the code of a patient's card.
 */
export const setReturnPath = (path: string) =>
  sessionStorage.setItem(STORAGE_KEY, path);

/** Works once. */
export function takeReturnPath() {
  const path = sessionStorage.getItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  return path && ALLOWED.test(path) ? path : null;
}
