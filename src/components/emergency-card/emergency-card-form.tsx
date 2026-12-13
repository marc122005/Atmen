"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type Control, useFieldArray, useForm } from "react-hook-form";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Button } from "~/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { TEXT_DIRECTION } from "~/i18n/config";
import {
  type EmergencyCardInput,
  emergencyCardSchema,
  type EmergencyCardUpdate,
  MAX_CONTACTS,
} from "~/schemas/emergency-card";
import type { EmergencyCard } from "~/server/services/emergency-card";
import { useTRPC } from "~/trpc/react";
import {
  BloodType,
  ResuscitationStatus,
} from "../../../generated/prisma/enums";

type FormControl = Control<EmergencyCardInput, unknown, EmergencyCardUpdate>;

/** A select can't have an empty choice. */
const NOT_STATED = "NOT_STATED";

const getValues = ({
  profile,
  knownBloodType,
  contacts,
}: EmergencyCard): EmergencyCardInput => ({
  bloodType: profile ? profile.bloodType : knownBloodType,
  resuscitationStatus: profile?.resuscitationStatus ?? "UNKNOWN",
  organDonor: profile?.organDonor ?? null,
  conditions: profile?.conditions ?? "",
  contacts: contacts.map(({ name, relationship, phone }) => ({
    name,
    relationship,
    phone,
  })),
});

export function EmergencyCardForm({
  card,
  onClose,
  onSaved,
}: {
  card: EmergencyCard;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("emergencyCard");
  const trpc = useTRPC();
  const save = useMutation(trpc.emergencyCard.save.mutationOptions());
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm({
    resolver: zodResolver(emergencyCardSchema),
    defaultValues: getValues(card),
  });

  const submit = handleSubmit(async (values) => {
    try {
      await save.mutateAsync(values);
    } catch {
      return; // Shown below, from `isError`.
    }
    await onSaved();
  });

  return (
    <RecordSheet
      title={t("form.title")}
      description={t("form.description")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <MedicalFields control={control} />
        <ContactFields control={control} />
        {save.isError && !isSubmitting && <AuthAlert>{t("failed")}</AuthAlert>}
        <SubmitButton isSending={isSubmitting}>{t("form.save")}</SubmitButton>
      </form>
    </RecordSheet>
  );
}

function MedicalFields({ control }: { control: FormControl }) {
  const t = useTranslations("emergencyCard");
  return (
    <>
      <FormField
        control={control}
        name="bloodType"
        label={t("bloodType")}
        error={t("failed")}
      >
        {({ field: { value, onChange }, a11y }) => (
          <Choice
            a11y={a11y}
            value={typeof value === "string" ? value : NOT_STATED}
            onChange={(next) => onChange(next === NOT_STATED ? null : next)}
            choices={[
              [NOT_STATED, t("notStated")],
              ...Object.values(BloodType).map(
                (type) =>
                  [
                    type,
                    // Otherwise Arabic shows it as "+O".
                    <bdi key={type} dir="ltr">
                      {t(`bloodTypes.${type}`)}
                    </bdi>,
                  ] as const,
              ),
            ]}
          />
        )}
      </FormField>
      <FormField
        control={control}
        name="conditions"
        label={t("conditions")}
        error={t("form.conditionsError")}
      >
        {({ field: { value, ...field }, a11y }) => (
          <Textarea
            {...field}
            {...a11y}
            value={typeof value === "string" ? value : ""}
            placeholder={t("form.conditionsHint")}
          />
        )}
      </FormField>
      <div className="flex flex-col gap-2">
        <FormField
          control={control}
          name="resuscitationStatus"
          label={t("resuscitation")}
          error={t("failed")}
        >
          {({ field: { value, onChange }, a11y }) => (
            <Choice
              a11y={a11y}
              value={typeof value === "string" ? value : "UNKNOWN"}
              onChange={onChange}
              choices={Object.values(ResuscitationStatus).map((status) => [
                status,
                t(`resuscitationStatus.${status}`),
              ])}
            />
          )}
        </FormField>
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("form.resuscitationHint")}
        </p>
      </div>
      <FormField
        control={control}
        name="organDonor"
        label={t("organDonor")}
        error={t("failed")}
      >
        {({ field: { value, onChange }, a11y }) => (
          <Choice
            a11y={a11y}
            value={typeof value === "boolean" ? `${value}` : NOT_STATED}
            onChange={(next) =>
              onChange(next === NOT_STATED ? null : next === "true")
            }
            choices={[
              [NOT_STATED, t("notStated")],
              ["true", t("yesNo.true")],
              ["false", t("yesNo.false")],
            ]}
          />
        )}
      </FormField>
    </>
  );
}

function ContactFields({ control }: { control: FormControl }) {
  const t = useTranslations("emergencyCard");
  const { fields, append, remove } = useFieldArray({
    control,
    name: "contacts",
  });
  return (
    <div className="flex flex-col gap-4 border-t pt-5">
      <div>
        <h3 className="text-base">{t("contacts.title")}</h3>
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("form.contactsHint")}
        </p>
      </div>
      {fields.map(({ id }, index) => {
        const title = t("form.contact", { number: index + 1 });
        return (
          <div
            key={id}
            role="group"
            aria-label={title}
            className="flex flex-col gap-4 rounded-lg border p-4"
          >
            <p aria-hidden className="text-sm font-bold">
              {title}
            </p>
            <TextField
              control={control}
              name={`contacts.${index}.name`}
              label={t("form.name")}
              error={t("form.nameError")}
            />
            <TextField
              control={control}
              name={`contacts.${index}.relationship`}
              label={t("form.relationship")}
              error={t("form.relationshipError")}
              placeholder={t("form.relationshipHint")}
            />
            <TextField
              control={control}
              name={`contacts.${index}.phone`}
              type="tel"
              isLatin
              label={t("form.phone")}
              error={t("form.phoneError")}
              placeholder="01x xxxx xxxx"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden />
              {t("form.remove", { number: index + 1 })}
            </Button>
          </div>
        );
      })}
      {fields.length < MAX_CONTACTS && (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => append({ name: "", relationship: "", phone: "" })}
        >
          <Plus aria-hidden />
          {t("form.add")}
        </Button>
      )}
    </div>
  );
}

function Choice({
  a11y,
  value,
  onChange,
  choices,
}: {
  a11y: React.ComponentProps<typeof SelectTrigger>;
  value: string;
  onChange: (value: string) => void;
  choices: (readonly [value: string, name: React.ReactNode])[];
}) {
  return (
    <Select
      dir={TEXT_DIRECTION[useLocale()]}
      value={value}
      onValueChange={onChange}
    >
      <SelectTrigger {...a11y}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper">
        {choices.map(([choice, name]) => (
          <SelectItem key={choice} value={choice}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
