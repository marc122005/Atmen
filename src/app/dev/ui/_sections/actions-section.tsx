import {
  ArrowRightIcon,
  BellIcon,
  CalendarIcon,
  UploadIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

import { Section } from "./section";

export function ActionsSection() {
  const t = useTranslations("devUi");

  return (
    <>
      <Section title={t("buttons.title")}>
        <div className="flex flex-wrap items-center gap-3">
          <Button>
            <CalendarIcon aria-hidden />
            {t("buttons.book")}
          </Button>
          <Button variant="outline">
            <UploadIcon aria-hidden />
            {t("buttons.upload")}
          </Button>
          <Button variant="secondary">{t("buttons.explain")}</Button>
          <Button variant="destructive">{t("buttons.reject")}</Button>
          <Button variant="ghost">{t("buttons.notNow")}</Button>
          <Button variant="link">
            {t("buttons.history")}
            {/* Arrows that mean "forward" point the other way in Arabic. */}
            <ArrowRightIcon aria-hidden className="rtl:rotate-180" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("buttons.notifications")}
          >
            <BellIcon aria-hidden />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">{t("buttons.small")}</Button>
          <Button>{t("buttons.default")}</Button>
          <Button size="lg">{t("buttons.large")}</Button>
          <Button disabled>{t("buttons.disabled")}</Button>
        </div>
      </Section>

      <Section title={t("inputs.title")}>
        <div className="grid gap-5 rounded-xl border bg-card p-6 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor="full-name">{t("inputs.fullName")}</Label>
            <Input
              id="full-name"
              placeholder={t("inputs.fullNamePlaceholder")}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="national-id">{t("inputs.nationalId")}</Label>
            <Input
              id="national-id"
              inputMode="numeric"
              defaultValue="2980"
              aria-invalid
              aria-describedby="national-id-error"
            />
            <p id="national-id-error" className="text-sm text-destructive">
              {t("inputs.nationalIdError")}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mrn">{t("inputs.mrn")}</Label>
            <Input id="mrn" defaultValue="MRN-2026-08421" disabled />
          </div>
        </div>
      </Section>
    </>
  );
}
