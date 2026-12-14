import "server-only";

import { createTranslator } from "next-intl";

import { env } from "~/env";
import { type Locale, TEXT_DIRECTION } from "~/i18n/config";
import { sendWithGmail } from "~/server/lib/gmail";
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

/** The Gmail account to send from, until there is a domain for Resend. Never in tests: those are real emails. */
function getGmailAccount() {
  const { GMAIL_SMTP_USER: user, GMAIL_SMTP_APP_PASSWORD: appPassword } = env;
  return user &&
    appPassword &&
    !env.RESEND_FROM_EMAIL &&
    env.NODE_ENV !== "test"
    ? { user, appPassword }
    : null;
}

/**
 * Sends an email with one link, through Resend (decision 10) or Gmail. Throws if it isn't accepted.
 * No names or medical details: anyone can sign up with someone else's address and any name.
 */
export async function sendEmail({ to, locale, template, link }: Email) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: `emails.${template}`,
  });
  const href = link.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

  const content = {
    to,
    subject: t("subject"),
    text: [t("body"), link, t("ignore")].join("\n\n"),
    html: `<div lang="${locale}" dir="${TEXT_DIRECTION[locale]}">
  <p>${t("body")}</p>
  <p><a href="${href}">${t("action")}</a></p>
  <p>${t("ignore")}</p>
</div>`,
  };

  const gmail = getGmailAccount();
  if (gmail) {
    // Nobody has these addresses (RFC 2606). Browser tests and made-up people do, and each would bounce.
    if (to.endsWith(".test")) return;
    return sendWithGmail(gmail, content);
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL ?? env.EMAIL_FROM,
      ...content,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // The answer can repeat the address, so only the status is kept (PRIV-04).
  if (!response.ok)
    throw new Error(`Resend refused an email (${response.status})`);
}
