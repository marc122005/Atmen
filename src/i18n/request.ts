import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { DISPLAY_TIME_ZONE } from "~/lib/format";
import { localeSchema } from "~/schemas/locale";

import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import { DEFAULT_LOCALE, LOCALE_COOKIE } from "./config";

const MESSAGES = { ar, en };

export default getRequestConfig(async ({ locale: requested }) => {
  // `requested` is set only by calls like getTranslations({ locale: "en" }).
  const candidate = requested ?? (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = localeSchema.catch(DEFAULT_LOCALE).parse(candidate);

  return { locale, messages: MESSAGES[locale], timeZone: DISPLAY_TIME_ZONE };
});
