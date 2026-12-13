"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  type Control,
  Controller,
  type FieldPath,
  type FieldValues,
  useFieldArray,
  useForm,
} from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { FormField, TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { PrintPrescription } from "~/components/records/print-prescription";
import { RecordSheet } from "~/components/records/record-sheet";
import { SettingsCard } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";
import {
  doctorDiagnosisSchema,
  doctorNoteSchema,
  doctorPrescriptionSchema,
  type DoctorRecord,
  MAX_PRESCRIPTION_ITEMS,
} from "~/schemas/doctor-record";
import { SCOPE_OF } from "~/schemas/medical-record";
import { type RouterOutputs, useTRPC } from "~/trpc/react";
import {
  DiagnosisStatus,
  type RecordScope,
} from "../../../generated/prisma/enums";

type OpenFile = RouterOutputs["doctorPatient"]["open"];
type WrittenType = DoctorRecord["type"];

const TYPES = [
  "PRESCRIPTION",
  "DIAGNOSIS",
  "VISIT_NOTE",
] as const satisfies WrittenType[];

/** A doctor can only write in the parts that are shared. The server checks it again. */
function canWrite(type: WrittenType, scopes: RecordScope[]) {
  if (scopes.includes(SCOPE_OF[type])) return true;
  return type !== "PRESCRIPTION" && scopes.includes("MENTAL_HEALTH");
}

/** Adds a prescription, a diagnosis or a note to a patient's file. */
export function WriteCard({
  patientId,
  file,
}: {
  patientId: string;
  file: OpenFile;
}) {
  const t = useTranslations("writeRecord");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [type, setType] = useState<WrittenType | null>(null);
  const [saved, setSaved] = useState<{ id: string; type: WrittenType } | null>(
    null,
  );
  const types = TYPES.filter((one) => canWrite(one, file.scopes));
  return (
    <SettingsCard title={t("title")}>
      {saved && (
        <>
          <AuthAlert tone="success">{t("saved")}</AuthAlert>
          {saved.type === "PRESCRIPTION" && (
            <PrintPrescription recordId={saved.id} />
          )}
        </>
      )}
      {types.length ? (
        <div className="flex flex-col gap-2.5">
          {types.map((one, index) => (
            <Button
              key={one}
              variant={index === 0 ? "default" : "outline"}
              onClick={() => {
                setSaved(null);
                setType(one);
              }}
            >
              {t(`${one}.open`)}
            </Button>
          ))}
        </div>
      ) : (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("nothingShared")}
        </p>
      )}
      {type && (
        <RecordSheet
          title={t(`${type}.open`)}
          description={t("body")}
          onClose={() => setType(null)}
        >
          <WriteForm
            type={type}
            patientId={patientId}
            file={file}
            onSaved={(id) => {
              setType(null);
              setSaved({ id, type });
              void queryClient.invalidateQueries({
                queryKey: trpc.doctorPatient.records.pathKey(),
              });
              // The main conditions are at the top of the file.
              if (type === "DIAGNOSIS")
                void queryClient.invalidateQueries(
                  trpc.doctorPatient.open.queryFilter({ patientId }),
                );
            }}
          />
        </RecordSheet>
      )}
    </SettingsCard>
  );
}

function WriteForm({
  type,
  patientId,
  file,
  onSaved,
}: {
  type: WrittenType;
  patientId: string;
  file: OpenFile;
  onSaved: (recordId: string) => void;
}) {
  const t = useTranslations("writeRecord");
  const trpc = useTRPC();
  const write = useMutation(trpc.doctorPatient.write.mutationOptions());
  const save = async (record: DoctorRecord) => {
    try {
      const { id } = await write.mutateAsync({ patientId, record });
      onSaved(id);
    } catch {
      return; // Shown below, from `write.isError`.
    }
  };
  const footer = (
    <>
      {write.isError && <AuthAlert>{t("failed")}</AuthAlert>}
      <SubmitButton isSending={write.isPending} disabled={write.isPending}>
        {t("save")}
      </SubmitButton>
    </>
  );
  const props = { scopes: file.scopes, onSave: save, footer };
  if (type === "PRESCRIPTION")
    return <PrescriptionForm {...props} allergies={file.allergies} />;
  return type === "DIAGNOSIS" ? (
    <DiagnosisForm {...props} />
  ) : (
    <NoteForm {...props} />
  );
}

type FormProps = {
  scopes: RecordScope[];
  onSave: (record: DoctorRecord) => Promise<void>;
  footer: React.ReactNode;
};

function DiagnosisForm({ scopes, onSave, footer }: FormProps) {
  const t = useTranslations("writeRecord");
  const tRecords = useTranslations("records");
  const { control, handleSubmit } = useForm<
    z.infer<typeof doctorDiagnosisSchema>
  >({
    resolver: zodResolver(doctorDiagnosisSchema),
    defaultValues: {
      type: "DIAGNOSIS",
      title: "",
      clinicalStatus: "ACTIVE",
      details: "",
      isMentalHealth: !scopes.includes("DIAGNOSES"),
    },
  });
  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSave)}
      className="flex flex-col gap-5"
    >
      <TextField
        control={control}
        name="title"
        label={t("DIAGNOSIS.name")}
        error={tRecords("form.nameError")}
      />
      <SelectField
        control={control}
        name="clinicalStatus"
        label={tRecords("form.clinicalStatus")}
        error={tRecords("form.clinicalStatusError")}
        choices={Object.values(DiagnosisStatus).map(
          (status) => [status, tRecords(`diagnosisStatus.${status}`)] as const,
        )}
      />
      <LongText
        control={control}
        name="details"
        label={tRecords("form.details")}
        error={tRecords("form.detailsError")}
      />
      <MentalHealth
        control={control}
        name="isMentalHealth"
        scopes={scopes}
        isFixed={!scopes.includes("DIAGNOSES")}
      />
      {footer}
    </form>
  );
}

function NoteForm({ scopes, onSave, footer }: FormProps) {
  const t = useTranslations("writeRecord");
  const tRecords = useTranslations("records");
  const { control, handleSubmit } = useForm<z.infer<typeof doctorNoteSchema>>({
    resolver: zodResolver(doctorNoteSchema),
    defaultValues: {
      type: "VISIT_NOTE",
      title: "",
      details: "",
      privateNote: "",
      isMentalHealth: !scopes.includes("VISITS"),
    },
  });
  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSave)}
      className="flex flex-col gap-5"
    >
      <TextField
        control={control}
        name="title"
        label={t("VISIT_NOTE.name")}
        error={tRecords("form.nameError")}
      />
      <LongText
        control={control}
        name="details"
        label={t("VISIT_NOTE.details")}
        error={t("VISIT_NOTE.detailsError")}
      />
      <LongText
        control={control}
        name="privateNote"
        label={
          <span className="flex items-center gap-1.5">
            <Lock aria-hidden className="size-3.5" />
            {t("VISIT_NOTE.privateNote")}
          </span>
        }
        error={tRecords("form.detailsError")}
      />
      <MentalHealth
        control={control}
        name="isMentalHealth"
        scopes={scopes}
        isFixed={!scopes.includes("VISITS")}
      />
      {footer}
    </form>
  );
}

const NEW_ITEM = {
  drugName: "",
  strength: "",
  dose: "",
  frequency: "",
  durationDays: null,
  instructions: "",
};

function PrescriptionForm({
  allergies,
  onSave,
  footer,
}: FormProps & Pick<OpenFile, "allergies">) {
  const t = useTranslations("writeRecord.PRESCRIPTION");
  const tRecords = useTranslations("records.form");
  const { control, handleSubmit } = useForm({
    resolver: zodResolver(doctorPrescriptionSchema),
    defaultValues: { type: "PRESCRIPTION", items: [NEW_ITEM], notes: "" },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const text = (
    index: number,
    name: "drugName" | "strength" | "dose" | "frequency" | "instructions",
  ) => (
    <TextField
      control={control}
      name={`items.${index}.${name}`}
      // Or "20 mg" is read as "mg 20" on an Arabic page.
      dir="auto"
      label={t(name)}
      error={t(
        name === "strength" || name === "instructions"
          ? "shortError"
          : `${name}Error`,
      )}
    />
  );
  return (
    <form
      noValidate
      onSubmit={handleSubmit(onSave)}
      className="flex flex-col gap-5"
    >
      <AllergyWarning allergies={allergies} />
      {fields.map(({ id }, index) => (
        <fieldset
          key={id}
          className="flex min-w-0 flex-col gap-4 rounded-md border p-4"
        >
          <legend className="px-1 text-sm font-bold">
            {t("item", { number: index + 1 })}
          </legend>
          {text(index, "drugName")}
          <div className="grid gap-4 sm:grid-cols-2">
            {text(index, "strength")}
            {text(index, "dose")}
            {text(index, "frequency")}
            <FormField
              control={control}
              name={`items.${index}.durationDays`}
              label={t("durationDays")}
              error={t("durationDaysError")}
            >
              {({ field: { value, onChange, ...field }, a11y }) => (
                <Input
                  {...field}
                  {...a11y}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={typeof value === "number" ? value : ""}
                  onChange={({ target }) =>
                    onChange(target.value ? Number(target.value) : null)
                  }
                />
              )}
            </FormField>
          </div>
          {text(index, "instructions")}
          {fields.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="self-start"
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden />
              {t("remove", { number: index + 1 })}
            </Button>
          )}
        </fieldset>
      ))}
      {fields.length < MAX_PRESCRIPTION_ITEMS && (
        <Button
          type="button"
          variant="outline"
          onClick={() => append(NEW_ITEM)}
        >
          <Plus aria-hidden />
          {t("add")}
        </Button>
      )}
      <LongText
        control={control}
        name="notes"
        label={t("notes")}
        error={tRecords("detailsError")}
      />
      {footer}
    </form>
  );
}

/** The doctor compares: names of medicines and allergies are free text, so this can't be checked for them. */
function AllergyWarning({ allergies }: Pick<OpenFile, "allergies">) {
  const t = useTranslations("writeRecord.PRESCRIPTION.allergies");
  if (allergies?.length === 0)
    return <p className="text-sm text-muted-foreground">{t("none")}</p>;
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-md bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive"
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      {allergies ? (
        <span className="min-w-0 break-words">
          {t("some")}{" "}
          {allergies.map(({ id, allergen }, index) => (
            <span key={id}>
              {index > 0 && " · "}
              <bdi>{allergen}</bdi>
            </span>
          ))}
        </span>
      ) : (
        t("notShared")
      )}
    </p>
  );
}

function LongText<T extends FieldValues, Output>(props: {
  control: Control<T, unknown, Output>;
  name: FieldPath<T>;
  label: React.ReactNode;
  error: string;
}) {
  return (
    <FormField {...props}>
      {({ field: { value, ...field }, a11y }) => (
        <Textarea {...field} {...a11y} value={String(value ?? "")} />
      )}
    </FormField>
  );
}

/** Only when the patient shares that part. `isFixed` when the usual part isn't shared, so it can't be turned off. */
function MentalHealth<T extends FieldValues, Output>({
  control,
  name,
  scopes,
  isFixed,
}: {
  control: Control<T, unknown, Output>;
  name: FieldPath<T>;
  scopes: RecordScope[];
  isFixed: boolean;
}) {
  const t = useTranslations("writeRecord.mentalHealth");
  const id = useId();
  if (!scopes.includes("MENTAL_HEALTH")) return null;
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, ref } }) => (
        <label className="flex min-h-11 cursor-pointer items-start gap-3">
          <Checkbox
            ref={ref}
            checked={Boolean(value)}
            disabled={isFixed}
            aria-describedby={id}
            onCheckedChange={(checked) => onChange(checked === true)}
            className="mt-0.5"
          />
          <span>
            <span className="block text-sm font-bold">{t("label")}</span>
            <span id={id} className="text-[0.8125rem] text-muted-foreground">
              {t("detail")}
            </span>
          </span>
        </label>
      )}
    />
  );
}
