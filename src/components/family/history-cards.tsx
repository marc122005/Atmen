"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useRelationshipChoices } from "~/components/family/add-member";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import {
  type Family,
  useRelationshipName,
} from "~/components/family/use-family";
import { TextField } from "~/components/forms/form-field";
import { SelectField } from "~/components/forms/select-field";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { SettingsCard } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { familyHistorySchema, type NewFamilyHistory } from "~/schemas/family";
import { useTRPC } from "~/trpc/react";

/** Illnesses that could be inherited. Found by fixed rules, not by AI, so it isn't an AI card. */
export function RisksCard({ risks }: Pick<Family, "risks">) {
  const t = useTranslations("family.risks");
  const format = useFormatter();
  const getRelationship = useRelationshipName();
  return (
    <SettingsCard title={t("title")}>
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      {risks.length ? (
        <ul className="flex flex-col gap-4 divide-y *:not-last:pb-4">
          {risks.map(({ condition, relatives, isOwn }) => (
            <li
              key={condition}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2"
            >
              <div className="min-w-0">
                <p className="text-[0.9375rem] font-bold">
                  {t(`conditions.${condition}`)}
                </p>
                <p className="text-[0.8125rem] text-muted-foreground">
                  {format.list(
                    relatives.map(({ relationship, sex }) =>
                      getRelationship(relationship, sex),
                    ),
                  )}
                  {isOwn && ` · ${t("isOwn")}`}
                </p>
              </div>
              <Badge variant="warning">{t(`advice.${condition}`)}</Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">{t("empty")}</p>
      )}
    </SettingsCard>
  );
}

type Entry = Family["history"][number];

/** What the patient says about relatives who are not on Atmen. */
export function HistoryCard({
  history,
  reload,
  onDone,
}: {
  history: Entry[];
  reload: () => Promise<void>;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("family.history");
  const getRelationship = useRelationshipName();
  const trpc = useTRPC();
  const [isAdding, setIsAdding] = useState(false);
  const [removing, setRemoving] = useState<Entry | null>(null);
  const remove = useMutation(
    trpc.family.removeHistory.mutationOptions({
      onSuccess: async () => {
        await reload();
        setRemoving(null);
        onDone(t("removed"));
      },
    }),
  );

  return (
    <SettingsCard title={t("title")}>
      <p className="text-sm text-muted-foreground">{t("body")}</p>
      {history.length ? (
        <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
          {history.map((entry) => (
            <li key={entry.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[0.9375rem] font-bold break-words">
                  <bdi>{entry.conditionName}</bdi>
                </p>
                <p className="text-[0.8125rem] break-words text-muted-foreground">
                  {getRelationship(entry.relationship)}
                  {entry.notes && (
                    <>
                      {" · "}
                      <bdi>{entry.notes}</bdi>
                    </>
                  )}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("remove", { condition: entry.conditionName })}
                onClick={() => {
                  remove.reset();
                  setRemoving(entry);
                }}
              >
                <Trash2 aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm">{t("empty")}</p>
      )}
      <Button variant="outline" onClick={() => setIsAdding(true)}>
        <Plus aria-hidden />
        {t("add")}
      </Button>

      {isAdding && (
        <AddHistory
          onClose={() => setIsAdding(false)}
          onSaved={async () => {
            await reload();
            setIsAdding(false);
            onDone(t("saved"));
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("removeTitle", {
            condition: `⁨${removing.conditionName}⁩`,
          })}
          body={t("removeBody")}
          confirm={t("confirm")}
          failed={remove.isError ? t("removeFailed") : null}
          isSending={remove.isPending}
          onConfirm={() => remove.mutate({ entryId: removing.id })}
          onClose={() => setRemoving(null)}
        />
      )}
    </SettingsCard>
  );
}

function AddHistory({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations("family.history");
  const tForm = useTranslations("family.form");
  const relationships = useRelationshipChoices();
  const trpc = useTRPC();
  const add = useMutation(trpc.family.addHistory.mutationOptions());
  const { control, handleSubmit, formState } = useForm<
    z.input<typeof familyHistorySchema>,
    unknown,
    NewFamilyHistory
  >({
    resolver: zodResolver(familyHistorySchema),
    defaultValues: { conditionName: "", notes: "" },
  });
  const submit = handleSubmit(async (values) => {
    try {
      await add.mutateAsync(values);
    } catch {
      return; // Shown below, from `isError`.
    }
    await onSaved();
  });
  return (
    <RecordSheet
      title={t("formTitle")}
      description={t("body")}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <SelectField
          control={control}
          name="relationship"
          label={t("relationship")}
          error={tForm("relationshipError")}
          choices={relationships}
        />
        <TextField
          control={control}
          name="conditionName"
          label={t("condition")}
          placeholder={t("conditionHint")}
          error={t("conditionError")}
        />
        <TextField
          control={control}
          name="notes"
          label={t("notes")}
          placeholder={t("notesHint")}
          error={t("notesError")}
        />
        {add.isError && !formState.isSubmitting && (
          <AuthAlert>{t("failed")}</AuthAlert>
        )}
        <SubmitButton isSending={formState.isSubmitting}>
          {t("save")}
        </SubmitButton>
      </form>
    </RecordSheet>
  );
}
