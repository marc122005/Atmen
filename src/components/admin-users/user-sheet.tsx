"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { isBlocked } from "~/lib/account-status";
import { STATUS_LOOK } from "~/components/admin-users/users-screen";
import { ConfirmDialog } from "~/components/family/confirm-dialog";
import { RecordSheet } from "~/components/records/record-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { formatDateTime } from "~/lib/format";
import { useTRPC } from "~/trpc/react";
import type { UserRole } from "../../../generated/prisma/enums";

type Step = "suspend" | "reactivate" | "endSessions" | { newRole: UserRole };

/** One account, without anything medical, and what can be done about it. */
export function UserSheet({
  accountId,
  onClose,
  onSaved,
}: {
  accountId: string;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const t = useTranslations("adminUsers");
  const locale = useLocale();
  const trpc = useTRPC();
  const [step, setStep] = useState<Step | null>(null);
  const { data, isError, refetch } = useQuery(
    trpc.adminUser.get.queryOptions({ accountId }, { staleTime: 0 }),
  );
  const name = step && typeof step === "object" ? "changeRole" : step;
  const onSuccess = () => onSaved(t(`done.${name!}`));
  const suspend = useMutation(
    trpc.adminUser.suspend.mutationOptions({ onSuccess }),
  );
  const reactivate = useMutation(
    trpc.adminUser.reactivate.mutationOptions({ onSuccess }),
  );
  const endSessions = useMutation(
    trpc.adminUser.endSessions.mutationOptions({ onSuccess }),
  );
  const changeRole = useMutation(
    trpc.adminUser.changeRole.mutationOptions({ onSuccess }),
  );
  const actions = { suspend, reactivate, endSessions, changeRole };
  const action = name && actions[name];
  const ask = (next: Step) => {
    for (const one of Object.values(actions)) one.reset();
    setStep(next);
  };
  const confirm = () => {
    if (!step) return;
    if (typeof step === "object") changeRole.mutate({ accountId, ...step });
    else actions[step].mutate({ accountId });
  };

  return (
    <RecordSheet
      title={data?.name ?? t("account")}
      description={t("summary")}
      onClose={onClose}
    >
      {!data ? (
        <CardPlaceholder
          rows={5}
          isError={isError}
          onRetry={() => void refetch()}
        />
      ) : (
        <>
          <dl className="flex flex-col divide-y text-sm">
            {(
              [
                [t("columns.role"), t(`role.${data.role}`)],
                [
                  t("columns.status"),
                  <Badge key="status" variant={STATUS_LOOK[data.status]}>
                    {t(`status.${data.status}`)}
                  </Badge>,
                ],
                [t("email"), <bdi key="email">{data.email}</bdi>],
                [t("emailConfirmed"), t(data.emailVerified ? "yes" : "no")],
                [t("twoStep"), t(data.twoFactorEnabled ? "yes" : "no")],
                [t("createdAt"), formatDateTime(data.createdAt, locale)],
                [
                  t("columns.lastLogin"),
                  data.lastLoginAt
                    ? formatDateTime(data.lastLoginAt, locale)
                    : t("never"),
                ],
                ...(data.closedAt
                  ? ([
                      [t("closedAt"), formatDateTime(data.closedAt, locale)],
                    ] as const)
                  : []),
                [t("sessions"), data.sessionCount],
                [
                  t("id"),
                  <bdi key="id" className="font-mono text-xs">
                    {data.id}
                  </bdi>,
                ],
              ] satisfies (readonly [string, React.ReactNode])[]
            ).map(([label, value]) => (
              <div
                key={label}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3"
              >
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="min-w-0 font-bold break-all">{value}</dd>
              </div>
            ))}
          </dl>
          {data.isYou && (
            <p className="text-sm text-muted-foreground">{t("isYou")}</p>
          )}
          <div className="flex flex-wrap gap-2.5">
            {!data.isYou &&
              (isBlocked(data.status) ? (
                <Button onClick={() => ask("reactivate")}>
                  {t("reactivate")}
                </Button>
              ) : (
                <Button variant="destructive" onClick={() => ask("suspend")}>
                  {t("suspend")}
                </Button>
              ))}
            <Button variant="destructive" onClick={() => ask("endSessions")}>
              {t("endSessions")}
            </Button>
            {!data.isYou &&
              data.possibleRoles.map((newRole) => (
                <Button
                  key={newRole}
                  variant="outline"
                  onClick={() => ask({ newRole })}
                >
                  {t("changeRole", { role: t(`role.${newRole}`) })}
                </Button>
              ))}
          </div>
          {step && name && action && (
            <ConfirmDialog
              title={t(`ask.${name}.title`, { name: data.name })}
              body={t(`ask.${name}.body`)}
              confirm={
                typeof step === "object"
                  ? t("changeRole", { role: t(`role.${step.newRole}`) })
                  : t(step)
              }
              failed={action.isError ? t("failed") : null}
              isSending={action.isPending}
              onConfirm={confirm}
              onClose={() => setStep(null)}
            />
          )}
        </>
      )}
    </RecordSheet>
  );
}
