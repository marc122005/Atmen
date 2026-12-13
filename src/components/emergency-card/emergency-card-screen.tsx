"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Download, Printer } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { EmergencyCardForm } from "~/components/emergency-card/emergency-card-form";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { downloadPdf } from "~/lib/download";
import { formatDate, formatPhone } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { getDirection } from "~/lib/text-direction";
import { getAge } from "~/lib/time";
import type {
  EmergencyCard,
  FinishedCard,
} from "~/server/services/emergency-card";
import { useTRPC } from "~/trpc/react";

const QR_SIZE_PX = 184;
/** On paper: no shadow, and never split over two pages. */
const PRINTED = "print:break-inside-avoid print:shadow-none";

export function EmergencyCardScreen() {
  const t = useTranslations("emergencyCard");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const {
    data: card,
    isError,
    refetch,
  } = useQuery(
    trpc.emergencyCard.get.queryOptions(undefined, {
      // Each time is written in the audit log.
      refetchOnWindowFocus: false,
    }),
  );
  const [isEditing, setIsEditing] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const edit = () => {
    setIsSaved(false);
    setIsEditing(true);
  };
  const finished = card?.profile && { ...card, profile: card.profile };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase print:hidden">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground print:hidden">{t("subtitle")}</p>
        </div>
        {finished && <Actions onEdit={edit} />}
      </div>
      {isSaved && (
        <div className="print:hidden">
          <AuthAlert tone="success">{t("saved")}</AuthAlert>
        </div>
      )}

      {!card && (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={6}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      )}
      {finished && (
        <div className="grid items-start gap-5 xl:grid-cols-[1fr_1.18fr]">
          <QrCard card={finished} />
          <div className="flex min-w-0 flex-col gap-5">
            <Details card={finished} />
            <Contacts contacts={finished.contacts} />
          </div>
        </div>
      )}
      {card && !finished && (
        <Card className="items-center gap-2 px-6 py-12 text-center">
          <h2 className="text-lg">{t("empty.title")}</h2>
          <p className="max-w-md text-muted-foreground">{t("empty.body")}</p>
          <Button className="mt-2" onClick={edit}>
            {t("empty.create")}
          </Button>
        </Card>
      )}

      {card && isEditing && (
        <EmergencyCardForm
          card={card}
          onClose={() => setIsEditing(false)}
          onSaved={async () => {
            await queryClient.invalidateQueries({
              queryKey: trpc.emergencyCard.get.queryKey(),
            });
            setIsEditing(false);
            setIsSaved(true);
          }}
        />
      )}
    </div>
  );
}

function Actions({ onEdit }: { onEdit: () => void }) {
  const t = useTranslations("emergencyCard");
  const locale = useLocale();
  const trpc = useTRPC();
  const print = useMutation(
    trpc.emergencyCard.print.mutationOptions({
      onSuccess: () => window.print(),
    }),
  );
  const wallet = useMutation(
    trpc.emergencyCard.wallet.mutationOptions({
      onSuccess: ({ pdf }) => downloadPdf(pdf, "emergency-card"),
      // Medical details, so it isn't kept.
      gcTime: 0,
    }),
  );
  return (
    <div className="flex flex-wrap gap-2.5 print:hidden">
      <Button
        variant="outline"
        disabled={wallet.isPending}
        onClick={() => wallet.mutate({ locale })}
      >
        <Download aria-hidden />
        {t(wallet.isPending ? "wallet.making" : "wallet.download")}
      </Button>
      <Button
        variant="outline"
        disabled={print.isPending}
        onClick={() => print.mutate()}
      >
        <Printer aria-hidden />
        {t("print")}
      </Button>
      <Button onClick={onEdit}>{t("edit")}</Button>
      {(wallet.isError || print.isError) && (
        <div className="basis-full">
          <AuthAlert>{t("failed")}</AuthAlert>
        </div>
      )}
    </div>
  );
}

function QrCard({
  card: { name, dateOfBirth, profile },
}: {
  card: FinishedCard;
}) {
  const t = useTranslations("emergencyCard");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const { verified } = profile;
  return (
    <Card
      className={cn(
        "items-center gap-4 border-t-4 border-t-terracotta px-5.5 py-7 text-center",
        PRINTED,
      )}
    >
      <Badge variant="destructive">{t("badge")}</Badge>
      {/* White around it, or a camera may not find it. */}
      <div className="rounded-lg bg-white p-4">
        <QRCodeSVG
          value={profile.url}
          size={QR_SIZE_PX}
          level="M"
          title={t("qr")}
        />
      </div>
      <h2 className="text-lg break-words">
        <bdi>{name}</bdi>
        {/* Not on paper, where it would be wrong one day. */}
        <span className="print:hidden">
          {" · "}
          <bdi>{t("age", { age: getAge(dateOfBirth, new Date()) })}</bdi>
        </span>
      </h2>
      <p className="hidden text-sm print:block">
        {formatDate(dateOfBirth, locale)}
      </p>
      <p className="max-w-80 text-[0.8125rem] text-muted-foreground print:hidden">
        {t("hint")}
      </p>
      {verified && (
        <Badge>
          <Check aria-hidden />
          {t("checked", {
            name: tRecords("doctor", { name: verified.doctorName }),
            date: formatDate(verified.at, locale),
          })}
        </Badge>
      )}
    </Card>
  );
}

function Details({
  card: { allergies, medicines, profile },
}: {
  card: FinishedCard;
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
      <p className="text-[0.8125rem] text-muted-foreground print:hidden">
        {t.rich("fromRecords", {
          link: (chunks) => (
            <Link
              href={PORTALS.patient.medicalHistory}
              className="font-semibold text-primary underline underline-offset-4"
            >
              {chunks}
            </Link>
          ),
        })}
      </p>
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

function Contacts({ contacts }: Pick<EmergencyCard, "contacts">) {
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
