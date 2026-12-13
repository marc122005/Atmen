"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { placeOf, useSlots } from "~/components/booking/use-slots";
import { SubmitButton } from "~/components/forms/submit-button";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ChooseTime } from "~/components/visits/choose-time";
import { DeclineDialog } from "~/components/visits/decline-dialog";
import { MoveUpDialog } from "~/components/visits/move-up-dialog";
import {
  useRefreshVisits,
  useVisitError,
  useVisitFacts,
} from "~/components/visits/use-visits";
import { formatDay, formatTime } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { getAge, toCairo } from "~/lib/time";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Request = RouterOutputs["visit"]["requests"]["items"][number];

const URGENCY_BADGES = {
  URGENT: "destructive",
  SOON: "warning",
  ROUTINE: "secondary",
} as const;

export function RequestsScreen() {
  const t = useTranslations("requests");
  const trpc = useTRPC();
  const [done, setDone] = useState<string | null>(null);
  const { data, isError, refetch } = useQuery(
    trpc.visit.requests.queryOptions(undefined, {
      // A patient may have cancelled since the doctor last looked.
      staleTime: 0,
    }),
  );
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold tracking-wide text-primary uppercase">
          {t("eyebrow")}
        </p>
        <h1 className="text-4xl tracking-tight">
          {data ? t("count", { count: data.total }) : t("title")}
        </h1>
        <p className="text-muted-foreground">{t("subtitle")}</p>
      </div>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {!data ? (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={3}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      ) : data.items.length ? (
        <ul className="flex flex-col gap-5">
          {data.items.map((request) => (
            <RequestRow key={request.id} request={request} onDone={setDone} />
          ))}
        </ul>
      ) : (
        <Card className="px-5.5">
          <p className="text-muted-foreground">{t("empty")}</p>
        </Card>
      )}
      {data && data.total > data.items.length && (
        <p className="text-sm text-muted-foreground">
          {t("moreLater", { count: data.total - data.items.length })}
        </p>
      )}
      <p className="rounded-xl bg-secondary px-4.5 py-3.5 text-sm text-secondary-foreground">
        {t("note")}
      </p>
    </div>
  );
}

function RequestRow({
  request,
  onDone,
}: {
  request: Request;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("requests");
  const locale = useLocale();
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const getError = useVisitError();
  const getFacts = useVisitFacts();
  const [open, setOpen] = useState<"decline" | "propose" | "moveUp" | null>(
    null,
  );
  const {
    patientName: name,
    dateOfBirth,
    proposedStartsAt,
    startsAt,
    urgency,
    reason,
  } = request;
  const finish = (key: "accepted" | "proposed" | "declined" | "movedUp") => ({
    onMutate: () => onDone(null),
    onSuccess: () => {
      setOpen(null);
      onDone(t(`done.${key}`, { name }));
    },
    // Also after an error: the request may have changed.
    onSettled: refresh,
  });
  const accept = useMutation(
    trpc.visit.accept.mutationOptions(finish("accepted")),
  );
  const propose = useMutation(
    trpc.visit.propose.mutationOptions(finish("proposed")),
  );
  const decline = useMutation(
    trpc.visit.decline.mutationOptions(finish("declined")),
  );
  const moveUp = useMutation(
    trpc.visit.moveUp.mutationOptions(finish("movedUp")),
  );
  // Shared by all the requests, because it is the same question.
  const slots = useSlots(request.doctorId, toCairo(new Date()).date);
  const earlier = slots.data?.find(
    (slot) =>
      placeOf(slot) === placeOf(request) && new Date(slot.startsAt) < startsAt,
  );

  const key = { appointmentId: request.id, version: request.version };
  const isUrgent = urgency === "URGENT";
  const openDialog = (dialog: typeof open) => {
    for (const mutation of [accept, propose, decline, moveUp]) mutation.reset();
    setOpen(dialog);
  };
  const moveUpButton = earlier && (
    <Button
      variant={isUrgent ? "default" : "outline"}
      disabled={accept.isPending}
      onClick={() => openDialog("moveUp")}
    >
      {t("moveUp.open")}
    </Button>
  );
  return (
    <li aria-label={name}>
      <Card
        className={cn(
          "gap-5 px-5.5 xl:flex-row xl:items-center",
          isUrgent && "border-s-4 border-s-terracotta",
        )}
      >
        <div className="flex min-w-0 items-center gap-3.5 xl:basis-72">
          <Avatar className="size-11">
            <AvatarFallback aria-hidden>{getInitials(name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h2 className="text-base break-words">
              {t("person", { name, age: getAge(dateOfBirth, new Date()) })}
            </h2>
            <p className="text-[0.8125rem] break-words text-muted-foreground">
              {getFacts({ ...request, place: request.clinic })}
            </p>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
          {/* The AI sorts them in task 5.8. */}
          {urgency ? (
            <Badge variant={URGENCY_BADGES[urgency]}>
              {t(`urgency.${urgency}`)}
            </Badge>
          ) : (
            <Badge variant="secondary">
              <Sparkles aria-hidden />
              {t("urgency.soon")}
            </Badge>
          )}
          <p className="text-sm break-words whitespace-pre-line">
            {reason ?? t("noReason")}
          </p>
          {proposedStartsAt && (
            <p className="text-sm font-semibold text-primary">
              {t("waiting", {
                when: `${formatDay(proposedStartsAt, locale)} · ${formatTime(proposedStartsAt, locale)}`,
              })}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 min-[1400px]:max-w-none min-[1400px]:shrink-0 xl:max-w-100 xl:justify-end">
          <Button
            variant="outline"
            disabled={accept.isPending}
            onClick={() => openDialog("decline")}
          >
            {t("decline.open")}
          </Button>
          <Button
            variant="outline"
            disabled={accept.isPending}
            onClick={() => openDialog("propose")}
          >
            {t("propose.open")}
          </Button>
          {!isUrgent && moveUpButton}
          <SubmitButton
            type="button"
            size="default"
            variant={isUrgent && earlier ? "outline" : "default"}
            isSending={accept.isPending}
            onClick={() => accept.mutate(key)}
          >
            {t("accept")}
          </SubmitButton>
          {isUrgent && moveUpButton}
        </div>
      </Card>
      {accept.isError && (
        <div className="pt-2">
          <AuthAlert>{getError(accept.error)}</AuthAlert>
        </div>
      )}
      {open === "decline" && (
        <DeclineDialog
          name={name}
          failed={getError(decline.error)}
          isSending={decline.isPending}
          onConfirm={(text) => decline.mutate({ ...key, reason: text })}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "propose" && (
        <ChooseTime
          visit={request}
          title={t("propose.title", { name })}
          description={t("propose.body")}
          confirm={t("propose.confirm")}
          failed={getError(propose.error)}
          isSending={propose.isPending}
          onConfirm={(time) => propose.mutate({ ...key, startsAt: time })}
          onClose={() => setOpen(null)}
        />
      )}
      {open === "moveUp" && earlier && (
        <MoveUpDialog
          name={name}
          slot={earlier}
          failed={getError(moveUp.error)}
          isSending={moveUp.isPending}
          onConfirm={() =>
            moveUp.mutate({ ...key, startsAt: new Date(earlier.startsAt) })
          }
          onClose={() => setOpen(null)}
        />
      )}
    </li>
  );
}
