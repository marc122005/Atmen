import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { useVisitFacts } from "~/components/visits/use-visits";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { getInitials } from "~/lib/initials";
import type { RouterOutputs } from "~/trpc/react";

export type PatientVisit = RouterOutputs["visit"]["list"]["items"][number];

const BADGES = {
  REQUESTED: "warning",
  CONFIRMED: "default",
  CHECKED_IN: "default",
  IN_PROGRESS: "default",
  COMPLETED: "secondary",
  CANCELLED: "secondary",
  DECLINED: "destructive",
  NO_SHOW: "destructive",
} as const satisfies Record<PatientVisit["status"], string>;

/** One visit, as its patient sees it. `children` is below it, such as what they can do. */
export function VisitRow({
  visit,
  isPast = false,
  children,
}: {
  visit: PatientVisit;
  isPast?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("visits");
  const tRecords = useTranslations("records");
  const getName = useLocalName();
  const getFacts = useVisitFacts();
  const { status, doctorName, specialty, patientName, area, clinic } = visit;
  const name = tRecords("doctor", { name: doctorName });
  return (
    <li
      aria-label={name}
      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
    >
      <div className="flex flex-wrap items-center gap-3">
        <Avatar className="size-10">
          <AvatarFallback aria-hidden>{getInitials(doctorName)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-[0.9375rem] font-bold break-words">
            <bdi>{name}</bdi>
            {specialty && ` · ${getName(specialty)}`}
          </p>
          <p className="text-[0.8125rem] break-words text-muted-foreground">
            {getFacts({ ...visit, place: area ?? clinic })}
          </p>
          {patientName && (
            <p className="text-[0.8125rem] break-words text-muted-foreground">
              {t("for", { name: patientName })}
            </p>
          )}
        </div>
        <Badge variant={BADGES[status]}>
          {status === "CONFIRMED" && <Check aria-hidden />}
          {t(
            status !== "REQUESTED"
              ? `status.${status}`
              : isPast
                ? "notAnswered"
                : visit.proposedStartsAt
                  ? "proposal.waiting"
                  : "status.REQUESTED",
          )}
        </Badge>
      </div>
      {children}
    </li>
  );
}
