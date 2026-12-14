"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { PatientForm } from "~/components/clinic-patients/patient-form";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { ATTEMPT_WINDOW_MINUTES } from "~/lib/constants";
import { formatDate } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Person = RouterOutputs["clinicPatient"]["get"];
type OnSaved = (message: string) => Promise<void>;

/** What the clinic wrote down about someone, to read and change. */
export function PatientSheet({
  clinicPatientId,
  onClose,
  onSaved,
}: {
  clinicPatientId: string;
  onClose: () => void;
  onSaved: OnSaved;
}) {
  const t = useTranslations("clinicPatients");
  const trpc = useTRPC();
  const { data, isError, refetch } = useQuery(
    trpc.clinicPatient.get.queryOptions(
      { clinicPatientId },
      // Each time is in the audit log. Never an old copy, or saving would bring it back.
      { refetchOnWindowFocus: false, gcTime: 0, staleTime: Infinity },
    ),
  );
  const update = useMutation(trpc.clinicPatient.update.mutationOptions());
  return (
    <RecordSheet
      title={data ? <bdi>{data.name}</bdi> : t("edit.title")}
      description={t("edit.body")}
      onClose={onClose}
    >
      {data ? (
        <>
          <LinkSection person={data} onSaved={onSaved} />
          <PatientForm
            values={{
              name: data.name,
              phone: data.phone,
              dateOfBirth: data.dateOfBirth?.toISOString().slice(0, 10) ?? "",
              sex: data.sex ?? undefined,
              allergies: data.allergies,
              chronicConditions: data.chronicConditions,
            }}
            submit={t("edit.submit")}
            onSubmit={async (details) => {
              await update.mutateAsync({ clinicPatientId, ...details });
              await onSaved(t("edit.done", { name: details.name }));
            }}
          />
        </>
      ) : (
        <CardPlaceholder
          rows={4}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </RecordSheet>
  );
}

function LinkSection({
  person,
  onSaved,
}: {
  person: Person;
  onSaved: OnSaved;
}) {
  const t = useTranslations("clinicPatients.linking");
  const locale = useLocale();
  const trpc = useTRPC();
  const { id, name, link, askAgainAt } = person;
  const ask = useMutation(
    trpc.clinicPatient.requestLink.mutationOptions({
      onSuccess: () => onSaved(t("done", { name })),
    }),
  );
  const canAsk = link !== "LINKED" && (!askAgainAt || askAgainAt <= new Date());
  return (
    <section className="flex flex-col gap-3 rounded-md bg-sage p-4 text-sm text-primary">
      <h3 className="text-base">{t("title")}</h3>
      <p>
        {link === "ASKED" && askAgainAt
          ? t("ASKED", { date: formatDate(askAgainAt, locale) })
          : t(link === "LINKED" ? "LINKED" : "NOT_LINKED")}
      </p>
      {ask.isError && (
        <AuthAlert>
          {ask.error.message === "TOO_MANY_ATTEMPTS"
            ? t("tooMany", { minutes: ATTEMPT_WINDOW_MINUTES })
            : t("failed")}
        </AuthAlert>
      )}
      {canAsk && (
        <SubmitButton
          type="button"
          size="default"
          className="self-start"
          isSending={ask.isPending}
          onClick={() => ask.mutate({ clinicPatientId: id })}
        >
          {t("ask")}
        </SubmitButton>
      )}
    </section>
  );
}
