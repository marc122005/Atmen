const BROWSERS = [
  // Most browsers also say they are Chrome or Safari, so those come last.
  ["Edge", /\bEdg(?:e|A|iOS)?\//],
  ["Opera", /\bOPR\//],
  ["Samsung Internet", /\bSamsungBrowser\//],
  ["Firefox", /\b(?:Firefox|FxiOS)\//],
  ["Chrome", /\b(?:Chrome|CriOS)\//],
  ["Safari", /\bSafari\//],
] as const;

const SYSTEMS = [
  ["iPhone", /\biPhone\b/],
  ["iPad", /\biPad\b/],
  ["Android", /\bAndroid\b/],
  ["Windows", /\bWindows\b/],
  ["Mac", /\bMacintosh\b/],
  ["Linux", /\bLinux\b/],
] as const;

const find = (
  names: readonly (readonly [string, RegExp])[],
  userAgent: string,
) => names.find(([, pattern]) => pattern.test(userAgent))?.[0];

/** "Chrome · Windows", from what a browser says about itself. Null if nothing is recognized. */
export const getDeviceName = (userAgent: string | null) =>
  [find(BROWSERS, userAgent ?? ""), find(SYSTEMS, userAgent ?? "")]
    .filter(Boolean)
    .join(" · ") || null;
