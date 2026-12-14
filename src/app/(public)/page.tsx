import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LandingFooter } from "~/components/landing/landing-footer";
import { LandingHeader } from "~/components/landing/landing-header";
import { Audiences } from "~/components/landing/audiences";
import { CareCards } from "~/components/landing/care-cards";
import { Features } from "~/components/landing/features";
import { Hero } from "~/components/landing/hero";
import { Results } from "~/components/landing/results";
import { SplitCta } from "~/components/landing/split-cta";
import { Testimonials } from "~/components/landing/testimonials";
import { TrustBar } from "~/components/landing/trust-bar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("landing");
  return { title: t("metaTitle"), description: t("metaDescription") };
}

export default function HomePage() {
  return (
    <>
      <LandingHeader />
      <main>
        <Hero />
        <TrustBar />
        <CareCards />
        <Features />
        <Results />
        <Audiences />
        <Testimonials />
        <SplitCta />
      </main>
      <LandingFooter />
    </>
  );
}
