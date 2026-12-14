import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LegalPage } from "~/components/legal/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal.terms");
  return { title: t("title"), description: t("intro") };
}

export default function TermsPage() {
  return (
    <LegalPage
      name="terms"
      sections={[
        "service",
        "emergency",
        "account",
        "visits",
        "records",
        "professionals",
        "ai",
        "forbidden",
        "closing",
        "responsibility",
        "changes",
        "contact",
      ]}
    />
  );
}
