"use client";

import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import type { FamilyMember } from "~/components/family/use-family";
import { ChoiceCards } from "~/components/forms/choice-cards";
import { SubmitButton } from "~/components/forms/submit-button";
import { RecordSheet } from "~/components/records/record-sheet";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { FAMILY_SCOPES } from "~/schemas/family";
import { useTRPC } from "~/trpc/react";

const LEVELS = ["NONE", "VIEW", "MANAGE"] as const;

/** What one relative may do with the patient's own file. */
export function AccessSheet({
  member: { patientId, name, ownFile },
  onClose,
  onDone,
}: {
  member: FamilyMember;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const t = useTranslations("family");
  const tScopes = useTranslations("access.scopes");
  const trpc = useTRPC();
  const [access, setAccess] = useState(ownFile.access);
  const [scopes, setScopes] = useState(() =>
    FAMILY_SCOPES.filter((scope) => ownFile.scopes.includes(scope)),
  );
  const [isRemoving, setIsRemoving] = useState(false);
  const save = useMutation(
    trpc.family.setAccess.mutationOptions({
      onSuccess: () => onDone(t("access.saved", { name })),
    }),
  );
  const remove = useMutation(
    trpc.family.remove.mutationOptions({
      onSuccess: () => onDone(t("remove.done", { name })),
    }),
  );

  return (
    <RecordSheet
      title={t("access.title", { name })}
      description={t("access.body")}
      onClose={onClose}
    >
      <ChoiceCards
        label={t("access.level")}
        choices={LEVELS.map((value) => ({
          value,
          title: t(`access.${value}`),
          detail: t(`access.${value}Hint`),
        }))}
        value={access}
        disabled={save.isPending}
        onChange={setAccess}
      />
      {access !== "NONE" && (
        <fieldset className="flex flex-col gap-2">
          <legend className="pb-2 text-sm font-semibold">
            {t("access.what")}
          </legend>
          <div className="flex flex-wrap gap-2">
            {FAMILY_SCOPES.map((scope) => (
              <label
                key={scope}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-secondary px-4 text-[0.8125rem] font-semibold text-secondary-foreground has-data-[state=checked]:bg-accent has-data-[state=checked]:text-primary"
              >
                <Checkbox
                  checked={scopes.includes(scope)}
                  disabled={save.isPending}
                  onCheckedChange={(checked) =>
                    setScopes(
                      checked
                        ? [...scopes, scope]
                        : scopes.filter((other) => other !== scope),
                    )
                  }
                />
                {tScopes(scope)}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Lock aria-hidden className="mt-0.5 size-4 shrink-0" />
        {t("access.private")}
      </p>
      {save.isError && <AuthAlert>{t("access.failed")}</AuthAlert>}
      <SubmitButton
        type="button"
        isSending={save.isPending}
        onClick={() => save.mutate({ patientId, access, scopes })}
      >
        {t("access.save")}
      </SubmitButton>
      <Button
        variant="destructive"
        disabled={save.isPending}
        onClick={() => setIsRemoving(true)}
      >
        {t("access.remove")}
      </Button>
      {isRemoving && (
        <ConfirmDialog
          title={t("remove.title", { name })}
          body={t("remove.body")}
          confirm={t("remove.confirm")}
          failed={remove.isError ? t("remove.failed") : null}
          isSending={remove.isPending}
          onConfirm={() => remove.mutate({ patientId })}
          onClose={() => setIsRemoving(false)}
        />
      )}
    </RecordSheet>
  );
}
