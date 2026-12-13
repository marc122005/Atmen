"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Siren } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { AuthCard } from "~/components/auth/auth-shell";
import {
  CardContacts,
  CardDetails,
} from "~/components/emergency-card/card-details";
import { FormField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Card } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";
import { BREAK_GLASS_MINUTES } from "~/lib/constants";
import { formatDate, formatTime } from "~/lib/format";
import { getAge } from "~/lib/time";
import { breakGlassReasonSchema } from "~/schemas/break-glass";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type OpenedCard = RouterOutputs["breakGlass"]["view"];

const CHECK_MS = 1_000;

/** First a reason, then the card until the time is over (AUDIT-08). */
export function BreakGlassScreen({
  token,
  openAccessId,
}: {
  token: string;
  /** When this doctor opened the card before and still has time left. */
  openAccessId: string | null;
}) {
  const [accessId, setAccessId] = useState(openAccessId);
  const [hasEnded, setHasEnded] = useState(false);
  const end = useCallback(() => {
    setHasEnded(true);
    setAccessId(null);
  }, []);

  if (!accessId)
    return (
      <ReasonForm token={token} hasEnded={hasEnded} onOpened={setAccessId} />
    );
  return <OpenCard accessId={accessId} onEnd={end} />;
}

function ReasonForm({
  token,
  hasEnded,
  onOpened,
}: {
  token: string;
  hasEnded: boolean;
  onOpened: (accessId: string) => void;
}) {
  const t = useTranslations("breakGlass");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const open = useMutation(
    trpc.breakGlass.open.mutationOptions({
      onSuccess: ({ accessId, card }) => {
        queryClient.setQueryData(
          trpc.breakGlass.view.queryKey({ accessId }),
          card,
        );
        onOpened(accessId);
      },
      // Medical details, so it isn't kept.
      gcTime: 0,
    }),
  );
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(breakGlassReasonSchema),
    defaultValues: { reason: "" },
  });

  return (
    <AuthCard icon={<Siren />} title={t("title")} intro={t("intro")}>
      <form
        noValidate
        onSubmit={handleSubmit(({ reason }) => open.mutate({ token, reason }))}
        className="flex flex-col gap-5"
      >
        {hasEnded && !open.isError && <AuthAlert>{t("ended")}</AuthAlert>}
        {open.isError && <AuthAlert>{t("failed")}</AuthAlert>}
        <FormField
          control={control}
          name="reason"
          label={t("reason")}
          error={t("reasonError")}
        >
          {({ field, a11y }) => (
            <Textarea {...field} {...a11y} placeholder={t("reasonHint")} />
          )}
        </FormField>
        <p className="text-sm text-muted-foreground">{t("notice")}</p>
        <SubmitButton isSending={open.isPending}>
          {t("open", { minutes: BREAK_GLASS_MINUTES })}
        </SubmitButton>
      </form>
    </AuthCard>
  );
}

function OpenCard({
  accessId,
  onEnd,
}: {
  accessId: string;
  onEnd: () => void;
}) {
  const trpc = useTRPC();
  const { data, error, isFetching, refetch } = useQuery(
    trpc.breakGlass.view.queryOptions(
      { accessId },
      {
        // Each time is written in the audit log.
        staleTime: Infinity,
        refetchOnReconnect: false,
        retry: false,
        // Medical details, so nothing is kept once the time is over.
        gcTime: 0,
      },
    ),
  );
  const isRefused = error?.data?.code === "NOT_FOUND";
  useEffect(() => {
    if (isRefused) onEnd();
  }, [isRefused, onEnd]);

  if (data) return <CardView card={data} onEnd={onEnd} />;
  return (
    <Card className="mx-auto w-full max-w-2xl px-5.5">
      <CardPlaceholder
        rows={6}
        isError={Boolean(error) && !isRefused && !isFetching}
        onRetry={() => void refetch()}
      />
    </Card>
  );
}

function CardView({ card, onEnd }: { card: OpenedCard; onEnd: () => void }) {
  const t = useTranslations("breakGlass");
  const tCard = useTranslations("emergencyCard");
  const tRecords = useTranslations("records");
  const locale = useLocale();
  const { name, dateOfBirth, profile, contacts, expiresAt, msLeft } = card;
  const { verified } = profile;

  useEffect(() => {
    const endsAt = Date.now() + msLeft;
    // Not one long timer: those stop while a phone is asleep.
    const timer = setInterval(() => {
      if (Date.now() >= endsAt) onEnd();
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [msLeft, onEnd]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Card className="gap-3 border-t-4 border-t-terracotta px-5.5">
        <div className="flex flex-wrap gap-2">
          <Badge variant="destructive">{t("eyebrow")}</Badge>
          <Badge variant="secondary">
            <Clock aria-hidden />
            {t("until", { time: formatTime(expiresAt, locale) })}
          </Badge>
        </div>
        <h1 className="text-3xl tracking-tight break-words">
          <bdi>{name}</bdi>
        </h1>
        <p className="text-muted-foreground">
          {tCard("age", { age: getAge(dateOfBirth, new Date()) })}
          {" · "}
          {t("born", { date: formatDate(dateOfBirth, locale) })}
        </p>
        {verified && (
          <Badge>
            <Check aria-hidden />
            {tCard("checked", {
              name: tRecords("doctor", { name: verified.doctorName }),
              date: formatDate(verified.at, locale),
            })}
          </Badge>
        )}
      </Card>
      <CardDetails card={card} />
      <CardContacts contacts={contacts} />
    </div>
  );
}
