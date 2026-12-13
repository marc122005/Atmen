"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Download, Printer } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  CardContacts,
  CardDetails,
  PRINTED,
} from "~/components/emergency-card/card-details";
import { EmergencyCardForm } from "~/components/emergency-card/emergency-card-form";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { downloadPdf } from "~/lib/download";
import { formatDate } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { getAge } from "~/lib/time";
import type { FinishedCard } from "~/server/services/emergency-card";
import { useTRPC } from "~/trpc/react";

const QR_SIZE_PX = 184;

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
            <CardDetails card={finished}>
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
            </CardDetails>
            <CardContacts contacts={finished.contacts} />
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
