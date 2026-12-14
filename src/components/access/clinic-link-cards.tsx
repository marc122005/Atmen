"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

type LinkRequest = RouterOutputs["clinicLink"]["requests"][number];

/** Clinics that registered the patient, and ask to connect that to their account. */
export function ClinicLinkCards() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data, isError } = useQuery(trpc.clinicLink.requests.queryOptions());
  const [done, setDone] = useState<string | null>(null);
  const t = useTranslations("access.clinicLink");
  return (
    <>
      {done && <AuthAlert tone="success">{done}</AuthAlert>}
      {isError && <AuthAlert>{t("loadFailed")}</AuthAlert>}
      {data?.map((request) => (
        <LinkCard
          key={request.id}
          request={request}
          reload={() =>
            queryClient.invalidateQueries(
              trpc.clinicLink.requests.queryFilter(),
            )
          }
          onDone={setDone}
        />
      ))}
    </>
  );
}

function LinkCard({
  request: { id, clinic },
  reload,
  onDone,
}: {
  request: LinkRequest;
  reload: () => Promise<void>;
  onDone: (message: string | null) => void;
}) {
  const t = useTranslations("access.clinicLink");
  const name = useLocale() === "ar" ? clinic.nameAr : clinic.nameEn;
  const trpc = useTRPC();
  const answer = useMutation(
    trpc.clinicLink.answer.mutationOptions({
      onMutate: () => onDone(null),
      onSuccess: (_, { accept }) =>
        onDone(t(accept ? "accepted" : "declined", { name })),
      // Also after an error: the request may be gone.
      onSettled: reload,
    }),
  );
  const { isPending, variables } = answer;
  const send = (accept: boolean) =>
    answer.mutate({ clinicPatientId: id, accept });
  return (
    <Card
      role="region"
      aria-label={t("region", { name })}
      className="gap-4 border-t-4 border-t-terracotta px-5.5"
    >
      <div>
        <h2 className="text-lg break-words">{t("title", { name })}</h2>
        <p className="text-sm text-muted-foreground">{t("body")}</p>
      </div>
      {answer.isError && !isPending && <AuthAlert>{t("failed")}</AuthAlert>}
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant="outline"
          disabled={isPending}
          onClick={() => send(false)}
          className="flex-1"
        >
          {t("decline")}
        </Button>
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
