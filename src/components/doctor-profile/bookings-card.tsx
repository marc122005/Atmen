"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useDoctorProfile } from "~/components/doctor-profile/use-doctor";
import {
  CardPlaceholder,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { useTRPC } from "~/trpc/react";

export function BookingsCard() {
  const t = useTranslations("doctorProfile.bookings");
  const trpc = useTRPC();
  const { data, isError, refetch, reload } = useDoctorProfile();
  const save = useMutation(
    // Still saving until the new state is here, so the switch never jumps back for a moment.
    trpc.doctor.setAutoConfirm.mutationOptions({ onSuccess: reload }),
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
