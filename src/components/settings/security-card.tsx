"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DeviceList } from "~/components/settings/device-list";
import { PasskeyList } from "~/components/settings/passkey-list";
import {
  CardPlaceholder,
  SettingsCard,
  SwitchRow,
} from "~/components/settings/settings-card";
import { TurnOffTwoStep } from "~/components/settings/turn-off-two-step";
import { ROUTES } from "~/lib/routes";
import { useTRPC } from "~/trpc/react";

/** Two-step sign-in, passkeys and the devices someone is signed in on. */
export function SecurityCard({
  needsTwoStep = false,
}: {
  /** For accounts that can't work without two-step sign-in (AUTH-04). */
  needsTwoStep?: boolean;
}) {
  const t = useTranslations("settings.security");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(
    trpc.account.security.queryOptions(undefined, {
      // Two-step sign-in is turned on on another page, so this must not be from before that.
      staleTime: 0,
    }),
  );
  const reload = () =>
    queryClient.invalidateQueries(trpc.account.security.queryFilter());

  return (
    <SettingsCard title={t("title")}>
      {query.data ? (
        <div className="flex flex-col gap-4 divide-y *:not-last:pb-4">
          <TwoStep
            isOn={query.data.twoFactorEnabled}
            isRequired={needsTwoStep}
            reload={reload}
          />
          <PasskeyList passkeys={query.data.passkeys} reload={reload} />
          <DeviceList sessions={query.data.sessions} reload={reload} />
        </div>
      ) : (
        <CardPlaceholder
          rows={3}
          isError={query.isError}
          onRetry={() => void query.refetch()}
        />
      )}
    </SettingsCard>
  );
}

function TwoStep({
  isOn,
  isRequired,
  reload,
}: {
  isOn: boolean;
  isRequired: boolean;
  reload: () => Promise<void>;
}) {
  const t = useTranslations("settings.security.twoStep");
  const router = useRouter();
  const [isTurningOff, setIsTurningOff] = useState(false);
  return (
    <div>
      <SwitchRow
        title={t("title")}
        detail={t(isRequired ? "required" : "detail")}
        checked={isOn}
        disabled={isRequired}
        onCheckedChange={(checked) =>
          checked ? router.push(ROUTES.twoStepSetup) : setIsTurningOff(true)
        }
      />
      <TurnOffTwoStep
        isOpen={isTurningOff}
        onClose={() => setIsTurningOff(false)}
        onDone={reload}
      />
    </div>
  );
}
