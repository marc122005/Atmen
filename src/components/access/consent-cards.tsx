"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { GranteeAvatar, useGranteeName } from "~/components/access/grantee";
import { RequestCard } from "~/components/access/request-card";
import { RevokeDialog } from "~/components/access/revoke-dialog";
import { AuthAlert } from "~/components/auth/auth-alert";
import {
  CardPlaceholder,
  SettingRow,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { formatDateTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type ActiveConsent = RouterOutputs["consent"]["list"]["active"][number];

/** The requests that wait for an answer, and who has access now. */
export function ConsentCards() {
  const t = useTranslations("access");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const getName = useGranteeName();
  const { data, isError, refetch } = useQuery(trpc.consent.list.queryOptions());
  const [done, setDone] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ActiveConsent | null>(null);
  // Also the access log, which has the answer as its newest entry.
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: trpc.consent.pathKey() });

  return (
    <>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {data?.requests.map((request) => (
        <RequestCard
          key={request.id}
          request={request}
          reload={reload}
          onDone={setDone}
        />
      ))}
      <SettingsCard title={t("active.title")}>
        {!data ? (
          <CardPlaceholder
            rows={2}
            isError={isError}
            onRetry={() => void refetch()}
          />
        ) : data.active.length ? (
          <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
            {data.active.map((consent) => (
              <ActiveRow
                key={consent.id}
                consent={consent}
                onTurnOff={() => {
                  setDone(null);
                  setRevoking(consent);
                }}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{t("active.empty")}</p>
        )}
      </SettingsCard>
      {revoking && (
        <RevokeDialog
          consentId={revoking.id}
          name={getName(revoking)}
          reload={reload}
          onClose={() => setRevoking(null)}
          onDone={setDone}
        />
      )}
    </>
  );
}

function ActiveRow({
  consent,
  onTurnOff,
}: {
  consent: ActiveConsent;
  onTurnOff: () => void;
}) {
  const t = useTranslations("access");
  const locale = useLocale();
  const format = useFormatter();
  const name = useGranteeName()(consent);
  const details = [
    format.list(consent.scopes.map((scope) => t(`scopes.${scope}`))),
    consent.expiresAt &&
      t("active.until", { date: formatDateTime(consent.expiresAt, locale) }),
  ];
  return (
    <li className="flex items-center gap-3">
      <GranteeAvatar consent={consent} />
      <div className="min-w-0 flex-1">
        <SettingRow
          title={<bdi>{name}</bdi>}
          detail={details.filter(Boolean).join(" · ")}
        >
          <Button
            variant="destructive"
            aria-label={t("active.turnOffOne", { name })}
            onClick={onTurnOff}
          >
            {t("active.turnOff")}
          </Button>
        </SettingRow>
      </div>
    </li>
  );
}
