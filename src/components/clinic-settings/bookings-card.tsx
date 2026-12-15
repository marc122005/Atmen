"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useClinicSettings } from "~/components/clinic-settings/use-clinic";
import {
  CardPlaceholder,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { useTRPC } from "~/trpc/react";

export function BookingsCard() {
  const t = useTranslations("clinicSettings.bookings");
  const trpc = useTRPC();
  const { data, isError, refetch, reload } = useClinicSettings();
  const save = useMutation(
    // Still saving until the new state is here, so the switch never jumps back for a moment.
    trpc.clinic.setAutoConfirm.mutationOptions({ onSuccess: reload }),
  );
  return (
    <SettingsCard title={t("title")}>
      {save.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      {data ? (
        <SwitchRow
          title={t("auto")}
          detail={t("autoHint")}
          checked={
            save.isPending ? save.variables.isOn : data.autoConfirmBookings
          }
          disabled={save.isPending}
          onCheckedChange={(isOn) => save.mutate({ isOn })}
        />
      ) : (
        <CardPlaceholder
          rows={1}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
    </SettingsCard>
  );
}
