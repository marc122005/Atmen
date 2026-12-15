"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { SubmitButton } from "~/components/forms/submit-button";
import { Card } from "~/components/ui/card";
import { formatDate } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type Invitation = RouterOutputs["clinicTeam"]["ownInvitations"][number];

/** Clinics that ask the doctor to work there. Nothing when there are none. */
export function OwnInvitations() {
  const t = useTranslations("clinicInvitation");
  const trpc = useTRPC();
  const { data, isError } = useQuery(
    // A clinic may have cancelled one since.
    trpc.clinicTeam.ownInvitations.queryOptions(undefined, { staleTime: 0 }),
  );
  const [done, setDone] = useState<string | null>(null);
  return (
    <>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {isError && <AuthAlert>{t("loadFailed")}</AuthAlert>}
      {data?.map((invitation) => (
        <InvitationCard
          key={invitation.id}
          invitation={invitation}
          onDone={setDone}
        />
      ))}
    </>
  );
}

function InvitationCard({
  invitation: { id, clinic, expiresAt },
  onDone,
}: {
  invitation: Invitation;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("clinicInvitation");
  const locale = useLocale();
  const router = useRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const name = useLocalName()(clinic);
  const answer = useMutation(
    trpc.clinicTeam.answerInvitation.mutationOptions({
      onMutate: () => onDone(null),
      onSuccess: (_, { accept }) => {
        onDone(t(accept ? "accepted" : "declinedOne", { name }));
        // The sidebar says where they work.
        if (accept) router.refresh();
      },
      // Also after an error: the invitation may be gone.
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries(
            trpc.clinicTeam.ownInvitations.queryFilter(),
          ),
          queryClient.invalidateQueries({ queryKey: trpc.doctor.pathKey() }),
        ]),
    }),
  );
  const { isPending, variables } = answer;
  const send = (accept: boolean) =>
    answer.mutate({ invitation: { invitationId: id }, accept });
  return (
    <Card
      role="region"
      aria-label={t("region", { name })}
      className="gap-4 border-t-4 border-t-terracotta px-5.5"
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-lg break-words">{t("title", { clinic: name })}</h2>
        <p className="text-sm text-muted-foreground">{t("asDoctor")}</p>
        <p className="text-sm text-muted-foreground">
          {t("until", { date: formatDate(expiresAt, locale) })}
        </p>
      </div>
      {answer.isError && !isPending && (
        <AuthAlert>{t("answerFailed")}</AuthAlert>
      )}
      <div className="flex flex-wrap gap-2.5">
        <SubmitButton
          type="button"
          variant="outline"
          size="default"
          isSending={isPending && !variables.accept}
          disabled={isPending}
          onClick={() => send(false)}
          className="flex-1"
        >
          {t("decline")}
        </SubmitButton>
        <SubmitButton
          type="button"
          size="default"
          isSending={isPending && variables.accept}
          disabled={isPending}
          onClick={() => send(true)}
          className="flex-2"
        >
          {t("accept")}
        </SubmitButton>
      </div>
    </Card>
  );
}
