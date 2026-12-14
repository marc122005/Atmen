import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LegalPage } from "~/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal.privacy");
  return { title: t("title"), description: t("intro") };
}

export default function PrivacyPage() {
  return (
    <LegalPage
      name="privacy"
      sections={[
        "who",
        "collect",
        "use",
        "sharing",
        "emergency",
        "ai",
        "companies",
        "protection",
        "keeping",
        "rights",
        "cookies",
        "changes",
        "contact",
      ]}
    />
  );
}
