"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { AccessSheet } from "~/components/family/access-sheet";
import { AddMember } from "~/components/family/add-member";
import { FamilyTree } from "~/components/family/family-tree";
import { HistoryCard, RisksCard } from "~/components/family/history-cards";
import { InvitationCard } from "~/components/family/invitation-card";
import { MembersCard } from "~/components/family/members-card";
import type { FamilyMember } from "~/components/family/use-family";
import {
  CardPlaceholder,
  SettingsCard,
} from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useTRPC } from "~/trpc/react";

export function FamilyScreen() {
  const t = useTranslations("family");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const {
    data: family,
    isError,
    refetch,
  } = useQuery(
    trpc.family.get.queryOptions(undefined, {
      // Reading what relatives share is written in their audit log each time.
      refetchOnWindowFocus: false,
    }),
  );
  const [done, setDone] = useState<string | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [changing, setChanging] = useState<FamilyMember | null>(null);
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: trpc.family.get.queryKey() });
  const finish = async (message: string) => {
    await reload();
    setIsAdding(false);
    setChanging(null);
    setDone(message);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        <Button
          disabled={!family}
          onClick={() => {
            setDone(null);
            setIsAdding(true);
          }}
        >
          <Plus aria-hidden />
          {t("add")}
        </Button>
      </div>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}

      {family ? (
        <div className="grid items-start gap-5 xl:grid-cols-[1.39fr_1fr]">
          <div className="flex min-w-0 flex-col gap-5">
            {family.invitations.map((invitation) => (
              <InvitationCard
                key={invitation.id}
                invitation={invitation}
                reload={reload}
                onDone={setDone}
              />
            ))}
            <FamilyTree family={family} />
            <MembersCard
              members={family.members}
              onChangeAccess={(member) => {
                setDone(null);
                setChanging(member);
              }}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <RisksCard risks={family.risks} />
            <HistoryCard
              history={family.history}
              reload={reload}
              onDone={setDone}
            />
            <SettingsCard title={t("private.title")}>
              <p className="flex items-start gap-3 text-sm text-muted-foreground">
                <Lock
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                {t("private.body")}
              </p>
            </SettingsCard>
          </div>
        </div>
      ) : (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={5}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      )}

      {isAdding && (
        <AddMember onClose={() => setIsAdding(false)} onDone={finish} />
      )}
      {changing && (
        <AccessSheet
          member={changing}
          onClose={() => setChanging(null)}
          onDone={finish}
        />
      )}
    </div>
  );
}
