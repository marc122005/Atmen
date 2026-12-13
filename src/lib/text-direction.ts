/** The direction a text is read in: that of its first letter. Numbers are read left to right. */
export const getDirection = (text: string) =>
  /^[^\p{L}]*\p{Script=Arabic}/u.test(text) ? "rtl" : "ltr";
