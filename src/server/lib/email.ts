import "server-only";

import { createTranslator } from "next-intl";

import { env } from "~/env";
import { type Locale, TEXT_DIRECTION } from "~/i18n/config";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
const TIMEOUT_MS = 10_000;

type Email = {
  to: string;
  locale: Locale;
  /** Its texts are under `emails` in messages/*.json. */
  template: keyof (typeof en)["emails"];
  link: string;
};

/**
 * Sends an email with one link, through Resend (decision 10). Throws if Resend doesn't accept it.
 * No names or medical details: anyone can sign up with someone else's address and any name.
 */
export async function sendEmail({ to, locale, template, link }: Email) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: `emails.${template}`,
  });
  const href = link.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to,
      subject: t("subject"),
      text: [t("body"), link, t("ignore")].join("\n\n"),
      html: `<div lang="${locale}" dir="${TEXT_DIRECTION[locale]}">
  <p>${t("body")}</p>
  <p><a href="${href}">${t("action")}</a></p>
  <p>${t("ignore")}</p>
</div>`,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The answer can repeat the address, so only the status is kept (PRIV-04).
  if (!response.ok)
    throw new Error(`Resend refused an email (${response.status})`);
}
