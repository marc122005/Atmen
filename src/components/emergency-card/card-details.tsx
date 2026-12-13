import { cn } from "cn";
import { useTranslations } from "next-intl";

import { SettingsCard } from "~/components/settings/settings-card";
import { Card } from "~/components/ui/card";
import { formatPhone } from "~/lib/format";
import { getDirection } from "~/lib/text-direction";
import type {
  EmergencyCard,
  FinishedCard,
} from "~/server/services/emergency-card";

/** On paper: no shadow, and never split over two pages. */
export const PRINTED = "print:break-inside-avoid print:shadow-none";

/** What is on the card. The patient sees it, and a doctor who scanned the code. */
export function CardDetails({
  card: { allergies, medicines, profile },
  children,
}: {
  card: Pick<FinishedCard, "allergies" | "medicines"> & {
    profile: Omit<FinishedCard["profile"], "url">;
  };
  /** Below the list. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("emergencyCard");
  const { bloodType, organDonor, conditions, resuscitationStatus } = profile;
  return (
    <Card
      role="region"
      aria-label={t("details")}
      className={cn("gap-5 px-5.5", PRINTED)}
    >
      <dl className="flex flex-col gap-3 divide-y *:not-last:pb-3">
        <DetailRow name={t("bloodType")} empty={t("notStated")} isAlert>
          {bloodType && <bdi dir="ltr">{t(`bloodTypes.${bloodType}`)}</bdi>}
        </DetailRow>
        <DetailRow name={t("allergies")} empty={t("none")} isAlert>
          {allergies.length > 0 && (
            <ul>
              {allergies.map(({ id, name }) => (
                <li key={id}>
                  <bdi>{name}</bdi>
                </li>
              ))}
            </ul>
          )}
        </DetailRow>
        <DetailRow name={t("medicines")} empty={t("none")}>
          {medicines.length > 0 && (
            <ul>
              {medicines.map(({ id, name, dose, frequency }) => (
                <li key={id}>
                  {/* In the direction of the name, so the dose comes after it. */}
                  <bdi dir={getDirection(name)}>
                    <bdi>{name}</bdi> {dose && <bdi>{dose}</bdi>}{" "}
                    {frequency && <bdi>{frequency}</bdi>}
                  </bdi>
                </li>
              ))}
            </ul>
          )}
        </DetailRow>
        <DetailRow name={t("conditions")} empty={t("none")}>
          {conditions && (
            <bdi className="whitespace-pre-line">{conditions}</bdi>
          )}
        </DetailRow>
        <DetailRow
          name={t("resuscitation")}
          empty={t("notStated")}
          isAlert={resuscitationStatus === "DNR"}
        >
          {resuscitationStatus !== "UNKNOWN" &&
            t(`resuscitationStatus.${resuscitationStatus}`)}
        </DetailRow>
        <DetailRow name={t("organDonor")} empty={t("notStated")}>
          {organDonor !== null && t(`yesNo.${organDonor}`)}
        </DetailRow>
      </dl>
      {children}
    </Card>
  );
}

function DetailRow({
  name,
  empty,
  isAlert = false,
  children,
}: {
  name: string;
  /** Shown when there is nothing. */
  empty: string;
  isAlert?: boolean;
  children: React.ReactNode;
}) {
  const hasValue = Boolean(children);
  return (
    <div className="flex justify-between gap-6 text-[0.9375rem]">
      <dt className="shrink-0 text-muted-foreground">{name}</dt>
      <dd
        className={cn(
          "min-w-0 text-end break-words",
          hasValue ? "font-bold" : "text-muted-foreground",
          hasValue && isAlert && "text-destructive",
        )}
      >
        {hasValue ? children : empty}
      </dd>
    </div>
  );
}

export function CardContacts({ contacts }: Pick<EmergencyCard, "contacts">) {
  const t = useTranslations("emergencyCard.contacts");
  return (
    <div className={cn(PRINTED, "print:*:shadow-none")}>
      <SettingsCard title={t("title")}>
        {contacts.length ? (
          <ul className="flex flex-col gap-2 divide-y *:not-last:pb-2">
            {contacts.map(({ id, name, relationship, phone }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-4"
              >
                <p className="min-w-0 break-words">
                  <bdi className="font-bold">{name}</bdi>{" "}
                  <span className="text-[0.8125rem] text-muted-foreground">
                    · <bdi>{relationship}</bdi>
                  </span>
                </p>
                <a
                  href={`tel:${phone}`}
                  dir="ltr"
                  className="flex min-h-11 items-center font-bold text-primary"
                >
                  {formatPhone(phone)}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("empty")}</p>
        )}
      </SettingsCard>
    </div>
  );
}
