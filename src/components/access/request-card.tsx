"use client";

import { useMutation } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { GranteeAvatar, useGranteeName } from "~/components/access/grantee";
import { AuthAlert } from "~/components/auth/auth-alert";
import { FieldError } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Checkbox } from "~/components/ui/checkbox";
import { formatDate } from "~/lib/format";
import { CONSENT_DURATIONS, type ConsentDuration } from "~/schemas/consent";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import { RecordScope } from "../../../generated/prisma/enums";

type Request = RouterOutputs["consent"]["list"]["requests"][number];

/** The longest choice that isn't longer than what was asked for. */
const getFirstDuration = (requested: number | null): ConsentDuration =>
  CONSENT_DURATIONS.filter((days) => days <= (requested ?? 0)).at(-1) ??
  CONSENT_DURATIONS[0];

export function RequestCard({
  request,
  reload,
  onDone,
}: {
  request: Request;
  reload: () => Promise<void>;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("access");
  const trpc = useTRPC();
  const id = useId();
  const name = useGranteeName()(request);
  const [scopes, setScopes] = useState<RecordScope[]>(request.scopes);
  const [durationDays, setDurationDays] = useState(() =>
    getFirstDuration(request.requestedDurationDays),
  );
  const answered = (key: "allowed" | "declined") => ({
    onMutate: () => onDone(null),
    onSuccess: () => onDone(t(`request.${key}`, { name })),
    // Also after an error: the request may be gone.
    onSettled: reload,
  });
  const approve = useMutation(
    trpc.consent.approve.mutationOptions(answered("allowed")),
  );
  const reject = useMutation(
    trpc.consent.reject.mutationOptions(answered("declined")),
  );
  const isSending = approve.isPending || reject.isPending;

  return (
    <Card
      role="region"
      aria-label={t("request.region", { name })}
      className="gap-4 border-t-4 border-t-terracotta px-5.5"
    >
      <Requester request={request} name={name} />

      <div
        role="group"
        aria-labelledby={`${id}-what`}
        className="flex flex-col gap-2"
      >
        <p id={`${id}-what`} className="text-sm font-semibold">
          {t("request.what")}
        </p>
        <div className="flex flex-wrap gap-2">
          {Object.values(RecordScope).map((scope) => (
            <label
              key={scope}
              className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-secondary px-4 text-[0.8125rem] font-semibold text-secondary-foreground has-data-[state=checked]:bg-accent has-data-[state=checked]:text-primary"
            >
              <Checkbox
                checked={scopes.includes(scope)}
                disabled={isSending}
                onCheckedChange={(checked) =>
                  setScopes(
                    checked
                      ? [...scopes, scope]
                      : scopes.filter((other) => other !== scope),
                  )
                }
              />
              {t(`scopes.${scope}`)}
            </label>
          ))}
        </div>
        {!scopes.length && (
          <FieldError id={`${id}-error`}>{t("request.whatError")}</FieldError>
        )}
      </div>

      <div
        role="group"
        aria-labelledby={`${id}-long`}
        className="flex flex-col gap-2"
      >
        <p id={`${id}-long`} className="text-sm font-semibold">
          {t("request.howLong")}
        </p>
        <div className="flex flex-wrap gap-2">
          {CONSENT_DURATIONS.map((days) => (
            <Button
              key={days}
              variant="secondary"
              size="sm"
              disabled={isSending}
              aria-pressed={days === durationDays}
              onClick={() => setDurationDays(days)}
              className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
            >
              {t(`durations.${days}`)}
            </Button>
          ))}
        </div>
      </div>

      {(approve.isError || reject.isError) && !isSending && (
        <AuthAlert>{t("request.failed")}</AuthAlert>
      )}
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="outline"
          disabled={isSending}
          onClick={() => reject.mutate({ consentId: request.id })}
          className="flex-1"
        >
          {t("request.decline")}
        </Button>
        <SubmitButton
          type="button"
          size="default"
          isSending={approve.isPending}
          disabled={isSending || !scopes.length}
          onClick={() =>
            approve.mutate({ consentId: request.id, scopes, durationDays })
          }
          className="flex-2"
        >
          {t("request.allow", { duration: t(`durations.${durationDays}`) })}
        </SubmitButton>
      </div>
    </Card>
  );
}

function Requester({ request, name }: { request: Request; name: string }) {
  const t = useTranslations("access");
  const locale = useLocale();
  const { doctor, visit, purpose, requestedDurationDays: days } = request;
  const inLocale = (names?: { nameAr: string; nameEn: string } | null) =>
    names && (locale === "ar" ? names.nameAr : names.nameEn);
  const detail = [
    inLocale(doctor?.specialty),
    inLocale(visit?.clinic),
    visit && t("request.visit", { date: formatDate(visit.startsAt, locale) }),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <GranteeAvatar consent={request} />
        <div className="min-w-0 flex-1 basis-40">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="text-base break-words">
              <bdi>{name}</bdi>
            </h2>
            {doctor?.isVerified && (
              <Badge>
                <BadgeCheck aria-hidden />
                {t("request.verified")}
              </Badge>
            )}
          </div>
          <p className="text-[0.8125rem] break-words text-muted-foreground">
            {detail}
          </p>
        </div>
        <Badge variant="destructive">{t("request.waiting")}</Badge>
      </div>
      {Boolean(purpose ?? days) && (
        <div className="text-sm break-words">
          {purpose && <p>{t("request.reason", { reason: purpose })}</p>}
          {days && (
            <p className="text-muted-foreground">
              {t("request.asked", { duration: t("days", { count: days }) })}
            </p>
          )}
        </div>
      )}
    </>
  );
}
