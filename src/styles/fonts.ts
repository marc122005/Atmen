import { Plus_Jakarta_Sans, Tajawal } from "next/font/google";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-jakarta",
  // The generated fallback is Arial, which has Arabic letters and would win over Tajawal.
  adjustFontFallback: false,
});

const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  variable: "--font-tajawal",
});

/** Goes on <html>, so globals.css can use both fonts. */
export const fontVariables = `${jakarta.variable} ${tajawal.variable}`;
