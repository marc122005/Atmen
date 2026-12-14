"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { PatientForm } from "~/components/clinic-patients/patient-form";
import { SettingsCard } from "~/components/settings/settings-card";
import { useTRPC } from "~/trpc/react";

export function RegisterCard({
  onSaved,
}: {
  onSaved: (message: string) => Promise<void>;
}) {
  const t = useTranslations("clinicPatients.register");
  const trpc = useTRPC();
  const register = useMutation(trpc.clinicPatient.register.mutationOptions());
  // A new form each time, because a select doesn't empty itself.
  const [formNumber, setFormNumber] = useState(0);
  return (
    <SettingsCard title={t("title")} className="border-t-4 border-t-primary">
      <PatientForm
        key={formNumber}
        submit={t("submit")}
        onSubmit={async (details) => {
          await register.mutateAsync(details);
          await onSaved(t("done", { name: details.name }));
          setFormNumber((number) => number + 1);
        }}
      >
        <p className="rounded-md bg-sage px-4 py-3.5 text-sm text-primary">
          {t("note")}
        </p>
      </PatientForm>
    </SettingsCard>
  );
}
