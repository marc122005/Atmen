const STORAGE_KEY = "atmen-return-path";
/** An emergency card, an invitation or booking a doctor, so nothing can send people to another page or site. */
const ALLOWED =
  /^(\/(?:e|invitation)\/[\w-]+|\/patient\/book\?doctor=[\da-f-]+)$/;

/**
 * Where to go after signing in, when someone had to sign in first. Kept in this tab and not in the
 * address, because the path can have the code of a patient's card.
 */
export const setReturnPath = (path: string) =>
  sessionStorage.setItem(STORAGE_KEY, path);

/** Works once. */
export function takeReturnPath() {
  const path = sessionStorage.getItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  return path && ALLOWED.test(path) ? path : null;
}
