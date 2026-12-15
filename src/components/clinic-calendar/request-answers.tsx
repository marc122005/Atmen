import { useMutation } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { AuthAlert } from "~/components/auth/auth-alert";
import { SubmitButton } from "~/components/forms/submit-button";
import { Button } from "~/components/ui/button";
import { ChooseTime } from "~/components/visits/choose-time";
import { DeclineDialog } from "~/components/visits/decline-dialog";
import {
  useRefreshVisits,
  useVisitError,
} from "~/components/visits/use-visits";
import { formatDay, formatTime } from "~/lib/format";
import { useTRPC } from "~/trpc/react";

type Request = {
  id: string;
  version: Date;
  doctorId: string;
  branchId: string | null;
  patientName: string;
};

/** What the clinic can say to a request, in the list of requests and in the calendar. */
export function useRequestAnswers(
  { id, version, patientName: name }: Request,
  onDone: (message: string) => void,
) {
  const t = useTranslations("requests");
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const [open, setOpen] = useState<"decline" | "propose" | null>(null);
  const finish = (key: "accepted" | "proposed" | "declined") => ({
    onSuccess: () => {
      setOpen(null);
      onDone(t(`done.${key}`, { name }));
    },
    // Also after an error: the request may have changed.
    onSettled: refresh,
  });
  const accept = useMutation(
    trpc.clinicCalendar.accept.mutationOptions(finish("accepted")),
  );
  const propose = useMutation(
    trpc.clinicCalendar.propose.mutationOptions(finish("proposed")),
  );
  const decline = useMutation(
    trpc.clinicCalendar.decline.mutationOptions(finish("declined")),
  );
  return {
    key: { appointmentId: id, version },
    accept,
    propose,
    decline,
    open,
    openDialog: (dialog: typeof open) => {
      for (const mutation of [accept, propose, decline]) mutation.reset();
      setOpen(dialog);
    },
    close: () => setOpen(null),
  };
}
type Answers = ReturnType<typeof useRequestAnswers>;

export function RequestButtons({
  answers: { key, accept, openDialog },
}: {
  answers: Answers;
}) {
  const t = useTranslations("requests");
  const getError = useVisitError();
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={accept.isPending}
          onClick={() => openDialog("decline")}
        >
          {t("decline.open")}
        </Button>
        <Button
          variant="outline"
          disabled={accept.isPending}
          onClick={() => openDialog("propose")}
        >
          {t("propose.open")}
        </Button>
        <SubmitButton
          type="button"
          size="default"
          isSending={accept.isPending}
          onClick={() => accept.mutate(key)}
        >
          {t("accept")}
        </SubmitButton>
      </div>
      {accept.isError && <AuthAlert>{getError(accept.error)}</AuthAlert>}
    </div>
  );
}

export function RequestDialogs({
  request,
  answers: { key, propose, decline, open, close },
}: {
  request: Request;
  answers: Answers;
}) {
  const t = useTranslations("requests");
  const getError = useVisitError();
  const name = request.patientName;
  return (
    <>
      {open === "decline" && (
        <DeclineDialog
          name={name}
          failed={getError(decline.error)}
          isSending={decline.isPending}
          onConfirm={(reason) => decline.mutate({ ...key, reason })}
          onClose={close}
        />
      )}
      {open === "propose" && (
        <ChooseTime
          visit={request}
          title={t("propose.title", { name })}
          description={t("propose.body")}
          confirm={t("propose.confirm")}
          failed={getError(propose.error)}
          isSending={propose.isPending}
          onConfirm={(startsAt) => propose.mutate({ ...key, startsAt })}
          onClose={close}
        />
      )}
    </>
  );
}

/** The time that the patient hasn't answered yet. */
export function ProposedTime({ startsAt }: { startsAt: Date | null }) {
  const t = useTranslations("requests");
  const locale = useLocale();
  return (
    startsAt && (
      <p className="text-sm font-semibold text-primary">
        {t("waiting", {
          when: `${formatDay(startsAt, locale)} · ${formatTime(startsAt, locale)}`,
        })}
      </p>
    )
  );
}
