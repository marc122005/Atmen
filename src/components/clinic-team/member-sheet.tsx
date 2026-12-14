"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import type { Member, Team } from "~/components/clinic-team/team-screen";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Button } from "~/components/ui/button";
import { useTRPC } from "~/trpc/react";

/** Someone's usual room, and removing them from the clinic. */
export function MemberSheet({
  member,
  rooms,
  onClose,
  onChanged,
}: {
  member: Member;
  rooms: Team["rooms"];
  onClose: () => void;
  /** With what happened, in words. */
  onChanged: (message: string) => Promise<void>;
}) {
  const t = useTranslations("clinicTeam");
  const trpc = useTRPC();
  const assign = useMutation(trpc.clinicTeam.assignRoom.mutationOptions());
  const remove = useMutation(trpc.clinicTeam.remove.mutationOptions());
  const [isRemoving, setIsRemoving] = useState(false);
  const { control, handleSubmit, formState } = useForm<{
    roomId: string | null;
  }>({ defaultValues: { roomId: member.defaultRoomId } });
  const { id: memberId, name } = member;

  const submit = handleSubmit(async ({ roomId }) => {
    try {
      await assign.mutateAsync({ memberId, roomId });
    } catch {
      return; // Shown below, from `assign.error`.
    }
    await onChanged(t("roomSaved", { name }));
  });
  const confirmRemove = () =>
    remove.mutate(
      { memberId },
      {
        onSuccess: ({ bookedCount }) =>
          void onChanged(
            bookedCount
              ? t("remove.doneBooked", { name, count: bookedCount })
              : t("remove.done", { name }),
          ),
      },
    );

  return (
    <RecordSheet
      title={<bdi>{name}</bdi>}
      description={t(`roles.${member.memberRole}`)}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <SelectField
          control={control}
          name="roomId"
          label={t("room")}
          error={t("failed")}
          nothing={t("noRoom")}
          choices={rooms.map(
            (room) => [room.id, `${room.name} · ${room.branch.name}`] as const,
          )}
        />
        {!rooms.length && (
          <p className="text-sm text-muted-foreground">{t("addRooms")}</p>
        )}
        {assign.isError && !formState.isSubmitting && (
          <AuthAlert>{t("failed")}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("save")}
        </SubmitButton>
      </form>
      {member.memberRole !== "OWNER" && (
        <Button
          variant="ghost"
          className="self-start text-destructive"
          onClick={() => setIsRemoving(true)}
        >
          {t("remove.action")}
        </Button>
      )}
      {isRemoving && (
        <ConfirmDialog
          title={t("remove.title", { name })}
          body={t("remove.body")}
          confirm={t("remove.action")}
          failed={remove.isError ? t("failed") : null}
          isSending={remove.isPending}
          onConfirm={confirmRemove}
          onClose={() => setIsRemoving(false)}
        />
      )}
    </RecordSheet>
  );
}
