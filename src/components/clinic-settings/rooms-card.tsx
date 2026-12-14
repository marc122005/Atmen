"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type Branch,
  useClinicSettings,
} from "~/components/clinic-settings/use-clinic";
import { TextField } from "~/components/forms/form-field";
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
import { roomDetailsSchema } from "~/schemas/clinic";
import { useTRPC } from "~/trpc/react";

type Room = Branch["rooms"][number];

/** The rooms of the branch that is chosen in the header. */
export function RoomsCard({ branchId }: { branchId: string }) {
  const t = useTranslations("clinicSettings.rooms");
  const tSettings = useTranslations("clinicSettings");
  const { data, isError, refetch, reload } = useClinicSettings();
  const branch = data?.branches.find(({ id }) => id === branchId);
  const [opened, setOpened] = useState<Room | "new" | null>(null);
  return (
    <SettingsCard
      title={t("title")}
      badge={
        branch && (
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
      {branch ? (
        <>
          <p className="text-sm text-muted-foreground">
            {tSettings("ofBranch", { name: branch.name })}
          </p>
          {branch.rooms.length ? (
            <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
              {branch.rooms.map((room) => (
                <li key={room.id}>
                  <SettingRow
                    title={
                      <span className="flex flex-wrap items-center gap-2">
                        <bdi>{room.name}</bdi>
                        {!room.isActive && (
                          <Badge variant="secondary">
                            {tSettings("notUsed")}
                          </Badge>
                        )}
                      </span>
                    }
                  >
                    <Button
                      variant="outline"
                      aria-label={tSettings("editOne", { name: room.name })}
                      onClick={() => setOpened(room)}
                    >
                      {tSettings("edit")}
                    </Button>
                  </SettingRow>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("empty")}</p>
          )}
        </>
      ) : (
        <CardPlaceholder
          rows={2}
          isError={isError}
          onRetry={() => void refetch()}
        />
      )}
      {opened && (
        <RoomSheet
          room={opened === "new" ? null : opened}
          branchId={branchId}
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

function RoomSheet({
  room,
  branchId,
  onClose,
  onSaved,
}: {
  room: Room | null;
  branchId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("clinicSettings.rooms");
  const tSettings = useTranslations("clinicSettings");
  const trpc = useTRPC();
  const save = useMutation(trpc.clinic.saveRoom.mutationOptions());
  const { control, handleSubmit, formState } = useForm({
    resolver: zodResolver(roomDetailsSchema),
    defaultValues: { name: room?.name ?? "", isActive: room?.isActive ?? true },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync({ roomId: room?.id ?? null, branchId, ...values });
    } catch {
      return; // Shown below, from `save.error`.
    }
    await onSaved();
  });
  return (
    <RecordSheet
      title={room ? <bdi>{room.name}</bdi> : t("add")}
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
          <AuthAlert>
            {save.error.message === "NAME_TAKEN"
              ? t("taken")
              : tSettings("failed")}
          </AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {tSettings("save")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
