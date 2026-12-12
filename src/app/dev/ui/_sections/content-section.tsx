import { CheckIcon, InfoIcon, TriangleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { AiCard } from "~/components/ai/ai-card";
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";

import { formatDate } from "~/lib/format";

import { emphasis } from "./rich-text";
import { Section } from "./section";

const LAB_DATES = [
  new Date("2026-11-18T10:00:00Z"),
  new Date("2026-10-21T10:00:00Z"),
];

export function ContentSection() {
  const t = useTranslations("devUi");
  const locale = useLocale();

  return (
    <>
      <Section title={t("badges.title")}>
        <div className="flex flex-wrap gap-3">
          <Badge>
            <CheckIcon aria-hidden />
            {t("badges.confirmed")}
          </Badge>
          <Badge variant="secondary">{t("badges.patientAccount")}</Badge>
          <Badge variant="warning">{t("badges.slow")}</Badge>
          <Badge variant="destructive">{t("badges.high")}</Badge>
          <Badge variant="outline">{t("badges.draft")}</Badge>
        </div>
      </Section>

      <Section title={t("cards.title")}>
        <div className="grid items-start gap-5 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{t("cards.requestTitle")}</CardTitle>
              <CardDescription>{t("cards.requestFrom")}</CardDescription>
              <CardAction>
                <Badge variant="warning">{t("cards.waiting")}</Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="text-sm">
              {t.rich("cards.requestBody", emphasis)}
            </CardContent>
            <CardFooter className="gap-3">
              <Button variant="outline" className="flex-1">
                {t("buttons.notNow")}
              </Button>
              <Button className="flex-1">{t("cards.allow")}</Button>
            </CardFooter>
          </Card>

          <AiCard
            title={t("cards.aiTitle")}
            chipLabel={t("cards.aiChip")}
            disclaimer={t("cards.aiDisclaimer")}
            sources={LAB_DATES.map((date) => (
              <Badge key={date.toISOString()} variant="secondary">
                {t("cards.aiSource", { date: formatDate(date, locale) })}
              </Badge>
            ))}
          >
            {t.rich("cards.aiBody", emphasis)}
          </AiCard>
        </div>
      </Section>

      <Section title={t("alerts.title")}>
        <Alert variant="destructive">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t("alerts.allergyTitle")}</AlertTitle>
          <AlertDescription>{t("alerts.allergyBody")}</AlertDescription>
        </Alert>
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t("alerts.slowTitle")}</AlertTitle>
        </Alert>
        <Alert variant="success">
          <InfoIcon aria-hidden />
          <AlertDescription>{t("alerts.nationalId")}</AlertDescription>
        </Alert>
      </Section>
    </>
  );
}
