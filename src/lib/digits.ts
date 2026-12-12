/** "٠١٠" and "۰۱۰" → "010". People in Egypt type both kinds of digits. */
export const toWesternDigits = (text: string) =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
