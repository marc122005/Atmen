import type en from "../../messages/en.json";
import type { Locale } from "./config";

// Makes a missing or misspelled message key a type error.
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    Messages: typeof en;
  }
}
