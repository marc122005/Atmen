"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type Branch,
  useClinicSettings,
} from "~/components/clinic-settings/use-clinic";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { type AreaChoice, AreaField } from "~/components/forms/area-field";
import { TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { branchDetailsSchema } from "~/schemas/clinic";
import { useTRPC } from "~/trpc/react";

export function BranchesCard({ areas }: { areas: AreaChoice[] }) {
  const t = useTranslations("clinicSettings.branches");
  const tSettings = useTranslations("clinicSettings");
  const getName = useLocalName();
  const router = useRouter();
  const { data, isError, refetch, reload } = useClinicSettings();
  const [opened, setOpened] = useState<Branch | "new" | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const open = (branch: Branch | "new") => {
    setIsSaved(false);
    setOpened(branch);
  };
  return (
    <SettingsCard
      title={t("title")}
      badge={
        data && (
          <Button
            variant="ghost"
            className="-me-5 text-primary"
            onClick={() => open("new")}
          >
            <Plus aria-hidden />
            {t("add")}
          </Button>
        )
      }
    >
      {isSaved && <AuthAlert tone="success">{t("saved")}</AuthAlert>}
      {data ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {data.branches.map((branch) => (
            <li key={branch.id}>
              <SettingRow
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <bdi>{branch.name}</bdi>
                    {branch.isMain && <Badge>{t("main")}</Badge>}
                  </span>
                }
                detail={
                  <>
                    {getName(branch.area)} · <bdi>{branch.addressLine}</bdi>
                    {branch.phone && (
                      <>
                        {" · "}
                        <bdi dir="ltr">{branch.phone}</bdi>
                      </>
                    )}
                  </>
                }
              >
                <Button
                  variant="outline"
                  aria-label={tSettings("editOne", { name: branch.name })}
                  onClick={() => open(branch)}
                >
                  {tSettings("edit")}
                </Button>
              </SettingRow>
            </li>
          ))}
        </ul>
      ) : (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
      {opened && (
        <BranchSheet
          branch={opened === "new" ? null : opened}
          areas={areas}
          onClose={() => setOpened(null)}
          onSaved={async () => {
            await reload();
            // The header lists the branches too.
            router.refresh();
            setOpened(null);
            setIsSaved(true);
          }}
        />
      )}
    </SettingsCard>
  );
}

function BranchSheet({
  branch,
  areas,
  onClose,
  onSaved,
}: {
  branch: Branch | null;
  areas: AreaChoice[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("clinicSettings.branches");
  const tSettings = useTranslations("clinicSettings");
  const tFields = useTranslations("auth.fields");
  const trpc = useTRPC();
  const save = useMutation(trpc.clinic.saveBranch.mutationOptions());
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(branchDetailsSchema),
    defaultValues: {
      name: branch?.name ?? "",
      areaId: branch?.areaId ?? "",
      addressLine: branch?.addressLine ?? "",
      phone: branch?.phone ?? "",
    },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync({ branchId: branch?.id ?? null, ...values });
    } catch {
      return; // Shown below, from `save.isError`.
    }
    await onSaved();
  });
  return (
    <RecordSheet
      title={branch ? <bdi>{branch.name}</bdi> : t("add")}
      description={t("formBody")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <TextField
          control={control}
          name="name"
          label={t("name")}
          error={t("nameError")}
        />
        <AreaField control={control} name="areaId" areas={areas} />
        <TextField
          control={control}
          name="addressLine"
          label={tFields("addressLine.label")}
          error={tFields("addressLine.error")}
        />
        <TextField
          control={control}
          name="phone"
          type="tel"
          isLatin
          label={tSettings("phone")}
          error={tSettings("phoneError")}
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
