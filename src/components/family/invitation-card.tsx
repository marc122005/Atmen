"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { AuthAlert } from "~/components/auth/auth-alert";
import {
  type Family,
  useRelationshipName,
} from "~/components/family/use-family";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { useTRPC } from "~/trpc/react";

export function InvitationCard({
  invitation: { id, name, sex, relationship },
  reload,
  onDone,
}: {
  invitation: Family["invitations"][number];
  reload: () => Promise<void>;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("family.invitation");
  const getRelationship = useRelationshipName();
  const trpc = useTRPC();
  const answer = useMutation(
    trpc.family.answerInvitation.mutationOptions({
      onMutate: () => onDone(null),
      onSuccess: (_, { accept }) =>
        onDone(t(accept ? "accepted" : "declined", { name })),
      // Also after an error: the invitation may be gone.
      onSettled: reload,
    }),
  );
  const { isPending, variables } = answer;

  return (
    <Card
      role="region"
      aria-label={t("region", { name })}
      className="gap-4 border-t-4 border-t-terracotta px-5.5"
    >
      <div>
        <h2 className="text-lg break-words">{t("title", { name })}</h2>
        <p className="text-sm text-muted-foreground">
          {t("body", { relationship: getRelationship(relationship, sex) })}
        </p>
      </div>
      {answer.isError && !isPending && <AuthAlert>{t("failed")}</AuthAlert>}
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="outline"
          disabled={isPending}
          onClick={() => answer.mutate({ linkId: id, accept: false })}
          className="flex-1"
        >
          {t("decline")}
        </Button>
        <SubmitButton
          type="button"
          size="default"
          isSending={isPending && variables.accept}
          disabled={isPending}
          onClick={() => answer.mutate({ linkId: id, accept: true })}
          className="flex-2"
        >
          {t("accept")}
        </SubmitButton>
      </div>
    </Card>
  );
}
