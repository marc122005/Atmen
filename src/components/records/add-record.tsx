"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { type Control, Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField, TextField } from "~/components/forms/form-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordFiles } from "~/components/records/record-files";
import { RecordSheet } from "~/components/records/record-sheet";
import { Checkbox } from "~/components/ui/checkbox";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import { TEXT_DIRECTION } from "~/i18n/config";
import { toCairo } from "~/lib/time";
import type { FileKind } from "~/schemas/file";
import { type NewRecord, newRecordSchema } from "~/schemas/medical-record";
import { useTRPC } from "~/trpc/react";
import {
  AllergyCategory,
  AllergySeverity,
  DiagnosisStatus,
  ImagingModality,
} from "../../../generated/prisma/enums";

type FormValues = z.input<typeof newRecordSchema>;
type FormControl = Control<FormValues, unknown, NewRecord>;
type NewType = NewRecord["type"];

/** In the order of the plan. "VISIT_NOTE" is called a note here. */
const TYPES = [
  "LAB_REPORT",
  "DIAGNOSIS",
  "PRESCRIPTION",
  "IMAGING",
  "ALLERGY",
  "MEDICATION",
  "VISIT_NOTE",
] as const satisfies NewType[];

const FILE_KIND_OF: Partial<Record<NewType, FileKind>> = {
  LAB_REPORT: "LAB_REPORT",
  IMAGING: "IMAGING",
  PRESCRIPTION: "PRESCRIPTION",
};

/** The fields of every type. The schema only keeps what belongs to the chosen one. */
const EMPTY = {
  title: "",
  details: "",
  labName: "",
  dose: "",
  frequency: "",
  reaction: "",
  isActive: true,
};

export function AddRecord({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("records.form");
  const tTypes = useTranslations("records.types");
  const dir = TEXT_DIRECTION[useLocale()];
  const trpc = useTRPC();
  const typeId = useId();
  const [type, setType] = useState<NewType>("LAB_REPORT");
  const [isUploading, setIsUploading] = useState(false);
  const add = useMutation(trpc.medicalRecord.add.mutationOptions());
  const today = toCairo(new Date()).date;
  const { control, handleSubmit, setValue, clearErrors, formState } = useForm<
    FormValues,
    unknown,
    NewRecord
  >({
    resolver: zodResolver(newRecordSchema),
    defaultValues: { ...EMPTY, type, date: today, fileIds: [] },
  });

  const submit = handleSubmit(async (record) => {
    try {
      await add.mutateAsync(record);
    } catch {
      return; // Shown below, from `add.isError`.
    }
    onSaved();
  });

  return (
    <RecordSheet title={t("title")} description={t("body")} onClose={onClose}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <Label htmlFor={typeId}>{t("type")}</Label>
          <Select
            dir={dir}
            value={type}
            onValueChange={(value: NewType) => {
              setType(value);
              setValue("type", value);
              clearErrors();
            }}
          >
            <SelectTrigger id={typeId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper">
              {TYPES.map((value) => (
                <SelectItem key={value} value={value}>
                  {tTypes(value === "VISIT_NOTE" ? "NOTE" : value)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <TextField
          control={control}
          name="title"
          label={t(`name.${type}`)}
          error={t("nameError")}
        />
        <TypeFields type={type} control={control} />
        <TextField
          control={control}
          name="date"
          type="date"
          max={today}
          label={t("date")}
          error={t("dateError")}
        />
        <FormField
          control={control}
          name="details"
          label={t("details")}
          error={t("detailsError")}
        >
          {({ field: { value, ...field }, a11y }) => (
            <Textarea
              {...field}
              {...a11y}
              value={typeof value === "string" ? value : ""}
            />
          )}
        </FormField>
        <FormField
          control={control}
          name="fileIds"
          label={t("files")}
          error={t("filesError")}
        >
          {({ field: { onChange }, a11y }) => (
            <RecordFiles
              a11y={a11y}
              kind={FILE_KIND_OF[type] ?? "MEDICAL_DOCUMENT"}
              onChange={onChange}
              onBusyChange={setIsUploading}
            />
          )}
        </FormField>
        {add.isError && <AuthAlert>{t("failed")}</AuthAlert>}
        {isUploading && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("waiting")}
          </p>
        )}
        <SubmitButton
          isSending={formState.isSubmitting}
          disabled={isUploading || formState.isSubmitting}
        >
          {t("save")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}

function TypeFields({
  type,
  control,
}: {
  type: NewType;
  control: FormControl;
}) {
  const t = useTranslations("records");
  switch (type) {
    case "LAB_REPORT":
      return <OptionalText control={control} name="labName" />;
    case "IMAGING":
      return (
        <ChoiceField
          control={control}
          name="modality"
          choices={Object.values(ImagingModality)}
          getName={(value) => t(`modality.${value}`)}
        />
      );
    case "DIAGNOSIS":
      return (
        <ChoiceField
          control={control}
          name="clinicalStatus"
          choices={Object.values(DiagnosisStatus)}
          getName={(value) => t(`diagnosisStatus.${value}`)}
        />
      );
    case "ALLERGY":
      return (
        <>
          <ChoiceField
            control={control}
            name="category"
            choices={Object.values(AllergyCategory)}
            getName={(value) => t(`category.${value}`)}
          />
          <ChoiceField
            control={control}
            name="severity"
            choices={Object.values(AllergySeverity)}
            getName={(value) => t(`severity.${value}`)}
          />
          <OptionalText control={control} name="reaction" />
        </>
      );
    case "MEDICATION":
      return (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <OptionalText control={control} name="dose" />
            <OptionalText control={control} name="frequency" />
          </div>
          <TakingNow control={control} />
        </>
      );
    default:
      return null;
  }
}

function OptionalText({
  control,
  name,
}: {
  control: FormControl;
  name: "labName" | "dose" | "frequency" | "reaction";
}) {
  const t = useTranslations("records.form");
  return (
    <TextField
      control={control}
      name={name}
      label={t(name)}
      error={t("shortError")}
    />
  );
}

function ChoiceField<T extends string>({
  control,
  name,
  choices,
  getName,
}: {
  control: FormControl;
  name: "modality" | "clinicalStatus" | "category" | "severity";
  choices: T[];
  getName: (value: T) => string;
}) {
  const t = useTranslations("records.form");
  const dir = TEXT_DIRECTION[useLocale()];
  return (
    <FormField
      control={control}
      name={name}
      label={t(name)}
      error={t(`${name}Error`)}
    >
      {({ field: { onChange, value, ref, ...field }, a11y }) => (
        <Select
          {...field}
          dir={dir}
          value={typeof value === "string" ? value : ""}
          onValueChange={onChange}
        >
          <SelectTrigger ref={ref} {...a11y}>
            <SelectValue placeholder={t("choose")} />
          </SelectTrigger>
          <SelectContent position="popper">
            {choices.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {getName(choice)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}

function TakingNow({ control }: { control: FormControl }) {
  const t = useTranslations("records.form");
  return (
    <Controller
      control={control}
      name="isActive"
      render={({ field: { value, onChange, ...field } }) => (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
          <Checkbox
            {...field}
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
          />
          {t("isActive")}
        </label>
      )}
    />
  );
}
