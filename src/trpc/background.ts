/** Tells the server that nobody did anything: a page asks again by itself. */
export const BACKGROUND_HEADER = "x-atmen-background";

/** For `trpc: { context }` of such a query. It doesn't extend the session (AUTH-05). */
export const IN_BACKGROUND = { isBackground: true };
