"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type ClinicSettings,
  useClinicSettings,
} from "~/components/clinic-settings/use-clinic";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { formatMoney } from "~/lib/format";
import { type serviceDetailsSchema, serviceFormSchema } from "~/schemas/clinic";
import { toPounds } from "~/schemas/money";
import { useTRPC } from "~/trpc/react";
import { VisitType } from "../../../generated/prisma/enums";

type Service = ClinicSettings["services"][number];

export function ServicesCard() {
  const t = useTranslations("clinicSettings.services");
  const tSettings = useTranslations("clinicSettings");
  const locale = useLocale();
  const getName = useLocalName();
  const { data, isError, refetch, reload } = useClinicSettings();
  const [opened, setOpened] = useState<Service | "new" | null>(null);
  return (
    <SettingsCard
      title={t("title")}
      badge={
        data && (
          <Button
            variant="ghost"
            className="-me-5 text-primary"
            onClick={() => setOpened("new")}
          >
            <Plus aria-hidden />
            {t("add")}
          </Button>
        )
      }
    >
      {!data ? (
        <CardPlaceholder
          rows={3}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : data.services.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {data.services.map((service) => (
            <li key={service.id}>
              <SettingRow
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <bdi>{getName(service)}</bdi>
                    {!service.isActive && (
                      <Badge variant="secondary">{tSettings("notUsed")}</Badge>
                    )}
                  </span>
                }
                detail={t("length", { count: service.durationMinutes })}
              >
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-bold">
                    {formatMoney(service.pricePiasters, locale)}
                  </span>
                  <Button
                    variant="outline"
                    aria-label={tSettings("editOne", {
                      name: getName(service),
                    })}
                    onClick={() => setOpened(service)}
                  >
                    {tSettings("edit")}
                  </Button>
                </div>
              </SettingRow>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}
      {opened && (
        <ServiceSheet
          service={opened === "new" ? null : opened}
          onClose={() => setOpened(null)}
          onSaved={async () => {
            await reload();
            setOpened(null);
          }}
        />
      )}
    </SettingsCard>
  );
}

function ServiceSheet({
  service,
  onClose,
  onSaved,
}: {
  service: Service | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("clinicSettings.services");
  const tSettings = useTranslations("clinicSettings");
  const trpc = useTRPC();
  const save = useMutation(trpc.clinic.saveService.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof serviceFormSchema>,
    unknown,
    z.infer<typeof serviceDetailsSchema>
  >({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: {
      nameAr: service?.nameAr ?? "",
      nameEn: service?.nameEn ?? "",
      pricePiasters: toPounds(service?.pricePiasters ?? null),
      durationMinutes: String(service?.durationMinutes ?? 30),
      visitType: service?.visitType ?? null,
      isActive: service?.isActive ?? true,
    },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync({ serviceId: service?.id ?? null, ...values });
    } catch {
      return; // Shown below, from `save.isError`.
    }
    await onSaved();
  });
  return (
    <RecordSheet
      title={t(service ? "editTitle" : "add")}
      description={t("formBody")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          control={control}
          name="nameAr"
          lang="ar"
          dir="rtl"
          label={t("nameAr")}
          error={t("nameError")}
        />
        <TextField
          control={control}
          name="nameEn"
          lang="en"
          isLatin
          label={t("nameEn")}
          error={t("nameError")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            control={control}
            name="pricePiasters"
            inputMode="decimal"
            isLatin
            label={t("price")}
            error={t("priceError")}
          />
          <TextField
            control={control}
            name="durationMinutes"
            inputMode="numeric"
            isLatin
            label={t("minutes")}
            error={t("minutesError")}
          />
        </div>
        <SelectField
          control={control}
          name="visitType"
          label={t("where")}
          error={t("whereError")}
          nothing={t("both")}
          choices={Object.values(VisitType).map(
            (type) => [type, t(type)] as const,
          )}
        />
        <Controller
          control={control}
          name="isActive"
          render={({ field: { value, onChange } }) => (
            <SwitchRow
              title={t("active")}
              detail={t("activeHint")}
              checked={value}
              onCheckedChange={onChange}
            />
          )}
        />
        {save.isError && !formState.isSubmitting && (
          <AuthAlert>{tSettings("failed")}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {tSettings("save")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
