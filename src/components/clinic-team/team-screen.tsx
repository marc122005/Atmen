"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { InvitationsCard } from "~/components/clinic-team/invitations-card";
import { InviteCard } from "~/components/clinic-team/invite-card";
import { DoctorCard, StaffCard } from "~/components/clinic-team/member-cards";
import { MemberSheet } from "~/components/clinic-team/member-sheet";
import { CardPlaceholder } from "~/components/settings/settings-card";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type Team = RouterOutputs["clinicTeam"]["get"];
export type TeamDoctor = Team["doctors"][number];
export type Member = TeamDoctor | Team["staff"][number];

const INVITE_ID = "invite";

/** The doctors and staff of the clinic. Only its owner can change who they are. */
export function TeamScreen() {
  const t = useTranslations("clinicTeam");
  const tPages = useTranslations("portals.clinic");
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data, isError, refetch } = useQuery(
    trpc.clinicTeam.get.queryOptions(),
  );
  const [opened, setOpened] = useState<Member | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const reload = () =>
    queryClient.invalidateQueries(trpc.clinicTeam.get.queryFilter());

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {tPages("doctors")}
          </p>
          <h1 className="text-4xl tracking-tight">
            {data
              ? t("title", { count: data.doctors.length })
              : tPages("doctors")}
          </h1>
        </div>
        {data?.canManage && (
          <Button asChild size="lg" className="xl:hidden">
            <a href={`#${INVITE_ID}`}>{t("invite.title")}</a>
          </Button>
        )}
      </div>
      <p role="status" className="text-sm text-primary empty:hidden">
        {message}
      </p>
      {!data ? (
        <Card className="px-5.5">
          <CardPlaceholder
            rows={4}
            isError={isError}
            onRetry={() => void refetch()}
          />
        </Card>
      ) : (
        <div
          className={
            data.canManage
              ? "grid items-start gap-5 xl:grid-cols-[1.5fr_1fr]"
              : "flex flex-col gap-5"
          }
        >
          <div className="flex min-w-0 flex-col gap-5">
            {data.doctors.length ? (
              <ul className="grid gap-4 md:grid-cols-2">
                {data.doctors.map((doctor) => (
                  <li key={doctor.id}>
                    <DoctorCard
                      doctor={doctor}
                      onEdit={
                        data.canManage ? () => setOpened(doctor) : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <Card className="px-5.5">
                <p className="text-muted-foreground">{t("empty")}</p>
              </Card>
            )}
            <StaffCard
              staff={data.staff}
              onEdit={data.canManage ? setOpened : undefined}
            />
          </div>
          {data.canManage && (
            <div
              id={INVITE_ID}
              className="flex min-w-0 scroll-mt-24 flex-col gap-5"
            >
              <InviteCard onSent={reload} />
              <InvitationsCard
                invitations={data.invitations}
                onChanged={reload}
              />
            </div>
          )}
        </div>
      )}
      {opened && data && (
        <MemberSheet
          member={opened}
          rooms={data.rooms}
          onClose={() => setOpened(null)}
          onChanged={async (text) => {
            await reload();
            setMessage(text);
            setOpened(null);
          }}
        />
      )}
    </div>
  );
}
