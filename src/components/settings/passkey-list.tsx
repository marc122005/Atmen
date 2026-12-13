"use client";

import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useAuthError } from "~/components/auth/use-auth-error";
import { SettingRow } from "~/components/settings/settings-card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { authClient } from "~/lib/auth-client";
import { getDeviceName } from "~/lib/device";
import { formatDate } from "~/lib/format";
import type { RouterOutputs } from "~/trpc/react";

export function PasskeyList({
  passkeys,
  reload,
}: Pick<RouterOutputs["account"]["security"], "passkeys"> & {
  reload: () => Promise<void>;
}) {
  const t = useTranslations("settings");
  const locale = useLocale();
  const { error, showError, clearError } = useAuthError();
  const [isBusy, setIsBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const add = async () => {
    clearError();
    setIsBusy(true);
    const { error } = await authClient.passkey.addPasskey({
      name: getDeviceName(navigator.userAgent) ?? undefined,
    });
    const code = error && "code" in error ? error.code : undefined;
    if (!error) await reload();
    // Closing the browser's own window is not an error.
    else if (code !== "ERROR_CEREMONY_ABORTED")
      showError({
        code: code === "SESSION_NOT_FRESH" ? code : "PASSKEY_NOT_ADDED",
      });
    setIsBusy(false);
  };

  const remove = async () => {
    if (!removing) return;
    clearError();
    setIsBusy(true);
    const { error } = await authClient.passkey.deletePasskey({ id: removing });
    if (error) showError({});
    else await reload();
    setRemoving(null);
    setIsBusy(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        title={t("security.passkeys.title")}
        detail={t("security.passkeys.detail")}
      >
        <Button variant="outline" size="sm" disabled={isBusy} onClick={add}>
          {t("security.passkeys.add")}
        </Button>
      </SettingRow>
      {error && <AuthAlert>{error}</AuthAlert>}
      {passkeys.length === 0 ? (
        <p className="text-[0.8125rem] text-muted-foreground">
          {t("security.passkeys.empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {passkeys.map(({ id, name, createdAt }) => {
            const label = name ?? t("security.passkeys.unnamed");
            return (
              <li key={id}>
                <SettingRow
                  title={<bdi>{label}</bdi>}
                  detail={t("security.passkeys.added", {
                    date: formatDate(createdAt, locale),
                  })}
                >
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={isBusy}
                    aria-label={t("security.passkeys.remove", { name: label })}
                    onClick={() => setRemoving(id)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </SettingRow>
              </li>
            );
          })}
        </ul>
      )}
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("security.passkeys.removeTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("security.passkeys.removeBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBusy}>
              {t("cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isBusy}
              onClick={(event) => {
                // It closes once the server has answered.
                event.preventDefault();
                void remove();
              }}
            >
              {t("security.passkeys.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
