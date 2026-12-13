"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useRelationshipName } from "~/components/family/use-family";
import { ChoiceCards } from "~/components/forms/choice-cards";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { ATTEMPT_WINDOW_MINUTES } from "~/lib/constants";
import { toCairo } from "~/lib/time";
import {
  dependentSchema,
  type FamilyInvitation,
  familyInvitationSchema,
  type NewDependent,
} from "~/schemas/family";
import { useTRPC } from "~/trpc/react";
import {
  BloodType,
  FamilyRelationship,
  Sex,
} from "../../../generated/prisma/enums";

type Kind = "dependent" | "invite";

/** Two ways into the family: a new file for someone without an account, or an invitation. */
export function AddMember({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations("family.form");
  const [kind, setKind] = useState<Kind>("dependent");
  return (
    <RecordSheet title={t("title")} description={t("body")} onClose={onClose}>
      <ChoiceCards
        label={t("kind")}
        choices={(["dependent", "invite"] as const).map((value) => ({
          value,
          title: t(value),
          detail: t(`${value}Hint`),
        }))}
        value={kind}
        onChange={setKind}
      />
      {kind === "dependent" ? (
        <DependentForm onDone={onDone} />
      ) : (
        <InviteForm onDone={onDone} />
      )}
    </RecordSheet>
  );
}

/** The relative's place in the family, before it is known who they are. */
export function useRelationshipChoices() {
  const getRelationship = useRelationshipName();
  return Object.values(FamilyRelationship).map(
    (value) => [value, getRelationship(value)] as const,
  );
}

function DependentForm({ onDone }: { onDone: (message: string) => void }) {
  const t = useTranslations("family.form");
  const tBlood = useTranslations("emergencyCard.bloodTypes");
  const relationships = useRelationshipChoices();
  const trpc = useTRPC();
  const add = useMutation(trpc.family.addDependent.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof dependentSchema>,
    unknown,
    NewDependent
  >({
    resolver: zodResolver(dependentSchema),
    defaultValues: {
      name: "",
      dateOfBirth: "",
      relationship: "CHILD",
      bloodType: null,
    },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await add.mutateAsync(values);
    } catch {
      return; // Shown below, from `isError`.
    }
    onDone(t("added", { name: values.name }));
  });

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <TextField
        control={control}
        name="name"
        label={t("name")}
        error={t("nameError")}
      />
      <SelectField
        control={control}
        name="relationship"
        label={t("relationship")}
        error={t("relationshipError")}
        choices={relationships}
      />
      <TextField
        control={control}
        name="dateOfBirth"
        type="date"
        max={toCairo(new Date()).date}
        label={t("dateOfBirth")}
        error={t("dateOfBirthError")}
      />
      <SelectField
        control={control}
        name="sex"
        label={t("sex")}
        error={t("sexError")}
        choices={Object.values(Sex).map(
          (value) => [value, t(`sexes.${value}`)] as const,
        )}
      />
      <SelectField
        control={control}
        name="bloodType"
        label={t("bloodType")}
        error={t("failed")}
        nothing={t("unknown")}
        choices={Object.values(BloodType).map(
          (type) =>
            [
              type,
              // Otherwise Arabic shows it as "+O".
              <bdi key={type} dir="ltr">
                {tBlood(type)}
              </bdi>,
            ] as const,
        )}
      />
      {add.isError && !formState.isSubmitting && (
        <AuthAlert>{t("failed")}</AuthAlert>
      )}
      <SubmitButton isSending={formState.isSubmitting}>
        {t("save")}
      </SubmitButton>
    </form>
  );
}

function InviteForm({ onDone }: { onDone: (message: string) => void }) {
  const t = useTranslations("family.form");
  const tErrors = useTranslations("errors");
  const relationships = useRelationshipChoices();
  const trpc = useTRPC();
  const invite = useMutation(trpc.family.invite.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof familyInvitationSchema>,
    unknown,
    FamilyInvitation
  >({
    resolver: zodResolver(familyInvitationSchema),
    defaultValues: { email: "" },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await invite.mutateAsync(values);
    } catch {
      return; // Shown below, from `error`.
    }
    onDone(t("sent"));
  });
  const getError = (message: string) => {
    if (message === "OWN_EMAIL") return t("ownEmail");
    if (message === "ALREADY_LINKED") return t("alreadyLinked");
    if (message === "TOO_MANY_ATTEMPTS")
      return tErrors("tooManyAttempts", { minutes: ATTEMPT_WINDOW_MINUTES });
    return t("failed");
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <TextField
        control={control}
        name="email"
        type="email"
        isLatin
        autoComplete="off"
        label={t("email")}
        error={t("emailError")}
      />
      <SelectField
        control={control}
        name="relationship"
        label={t("relationship")}
        error={t("relationshipError")}
        choices={relationships}
      />
      {invite.error && !formState.isSubmitting && (
        <AuthAlert>{getError(invite.error.message)}</AuthAlert>
      )}
      <SubmitButton isSending={formState.isSubmitting}>
        {t("send")}
      </SubmitButton>
    </form>
  );
}
