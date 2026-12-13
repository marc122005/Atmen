"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FieldError, FormField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Textarea } from "~/components/ui/textarea";
import {
  type AccessRequest,
  CONSENT_DURATIONS,
  requestAccessSchema,
} from "~/schemas/consent";
import { useTRPC } from "~/trpc/react";
import { RecordScope } from "../../../generated/prisma/enums";

const DEFAULT_DAYS = 7;

/** A button that asks a patient to share parts of their file. Without `patientId` the doctor chooses who. */
export function RequestAccess({
  patientId,
  children,
  variant,
}: {
  patientId?: string;
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
}) {
  const t = useTranslations("requestAccess");
  const [state, setState] = useState<"closed" | "open" | "sent">("closed");
  return (
    <>
      {state === "sent" ? (
        <AuthAlert tone="success">{t("sent")}</AuthAlert>
      ) : (
        <Button variant={variant} onClick={() => setState("open")}>
          {children}
        </Button>
      )}
      {state === "open" && (
        <RequestSheet
          patientId={patientId}
          onClose={() => setState("closed")}
          onSent={() => setState("sent")}
        />
      )}
    </>
  );
}

function RequestSheet({
  patientId,
  onClose,
  onSent,
}: {
  patientId?: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const t = useTranslations("requestAccess");
  const trpc = useTRPC();
  const people = useQuery(
    trpc.doctorPatient.toAsk.queryOptions(undefined, { staleTime: 0 }),
  );
  const toAsk = people.data?.filter(
    (person) => !patientId || person.patientId === patientId,
  );
  const free = toAsk?.filter(({ isWaiting }) => !isWaiting) ?? [];
  return (
    <RecordSheet title={t("title")} description={t("body")} onClose={onClose}>
      {!toAsk ? (
        <CardPlaceholder
          rows={3}
          isError={people.isError}
          onRetry={() => void people.refetch()}
        />
      ) : free.length ? (
        <RequestForm people={free} patientId={patientId} onSent={onSent} />
      ) : (
        <p>{t(toAsk.length ? "waiting" : "nobody")}</p>
      )}
    </RecordSheet>
  );
}

function RequestForm({
  people,
  patientId = "",
  onSent,
}: {
  people: { patientId: string; name: string }[];
  patientId?: string;
  onSent: () => void;
}) {
  const t = useTranslations("requestAccess");
  const tAccess = useTranslations("access");
  const id = useId();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const request = useMutation(trpc.consent.requestAccess.mutationOptions());
  const defaultValues: AccessRequest = {
    patientId,
    scopes: [],
    purpose: "",
    durationDays: DEFAULT_DAYS,
  };
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(requestAccessSchema),
    defaultValues,
  });
  const submit = handleSubmit(async (values) => {
    try {
      await request.mutateAsync(values);
    } catch {
      return; // Shown below, from `request.error`.
    }
    void queryClient.invalidateQueries({
      queryKey: trpc.doctorPatient.toAsk.pathKey(),
    });
    onSent();
  });
  const isOpenAlready =
    request.error instanceof TRPCClientError &&
    request.error.message === "CONSENT_ALREADY_OPEN";
  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      {patientId ? (
        <p className="text-lg font-bold break-words">
          <bdi>{people[0]?.name}</bdi>
        </p>
      ) : (
        <SelectField
          control={control}
          name="patientId"
          label={t("patient")}
          error={t("patientError")}
          choices={people.map(
            (person) => [person.patientId, person.name] as const,
          )}
        />
      )}
      <Controller
        control={control}
        name="scopes"
        render={({ field: { value, onChange }, fieldState: { invalid } }) => (
          <div
            role="group"
            aria-labelledby={`${id}-what`}
            className="flex flex-col gap-2"
          >
            <p id={`${id}-what`} className="text-sm font-semibold">
              {t("what")}
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.values(RecordScope).map((scope) => (
                <label
                  key={scope}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-secondary px-4 text-[0.8125rem] font-semibold text-secondary-foreground has-data-[state=checked]:bg-accent has-data-[state=checked]:text-primary"
                >
                  <Checkbox
                    checked={value.includes(scope)}
                    onCheckedChange={(checked) =>
                      onChange(
                        checked
                          ? [...value, scope]
                          : value.filter((other) => other !== scope),
                      )
                    }
                  />
                  {tAccess(`scopes.${scope}`)}
                </label>
              ))}
            </div>
            {invalid && (
              <FieldError id={`${id}-error`}>{t("whatError")}</FieldError>
            )}
          </div>
        )}
      />
      <Controller
        control={control}
        name="durationDays"
        render={({ field: { value, onChange } }) => (
          <div
            role="group"
            aria-labelledby={`${id}-long`}
            className="flex flex-col gap-2"
          >
            <p id={`${id}-long`} className="text-sm font-semibold">
              {tAccess("request.howLong")}
            </p>
            <div className="flex flex-wrap gap-2">
              {CONSENT_DURATIONS.map((days) => (
                <Button
                  key={days}
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-pressed={days === value}
                  onClick={() => onChange(days)}
                  className="aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:text-primary"
                >
                  {tAccess(`durations.${days}`)}
                </Button>
              ))}
            </div>
          </div>
        )}
      />
      <FormField
        control={control}
        name="purpose"
        label={t("purpose")}
        error={t("purposeError")}
      >
        {({ field, a11y }) => (
          <Textarea
            {...field}
            {...a11y}
            value={String(field.value)}
            placeholder={t("purposeHint")}
          />
        )}
      </FormField>
      {request.isError && (
        <AuthAlert>{t(isOpenAlready ? "alreadyOpen" : "failed")}</AuthAlert>
      )}
      <SubmitButton
        isSending={formState.isSubmitting}
        disabled={formState.isSubmitting}
      >
        {t("send")}
      </SubmitButton>
    </form>
  );
}
