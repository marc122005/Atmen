import { useMutation, useQuery } from "@tanstack/react-query";

import { useRefreshVisits } from "~/components/visits/use-visits";
import { WAITING_ROOM_REFRESH_SECONDS } from "~/lib/constants";
import { toCairo } from "~/lib/time";
import type { VisitStep } from "~/schemas/visit";
import { IN_BACKGROUND } from "~/trpc/background";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type CalendarDoctor = RouterOutputs["clinicCalendar"]["day"][number];
export type ClinicVisit = CalendarDoctor["visits"][number];

/** One day of a branch. Patients, doctors and other people at the desk change it too. */
export function useClinicDay(
  branchId: string,
  date: string,
  { isLive = false } = {},
) {
  const trpc = useTRPC();
  return useQuery(
    trpc.clinicCalendar.day.queryOptions(
      { branchId, date },
      {
        staleTime: 0,
        ...(isLive && {
          // A screen nobody touches still has to sign out (AUTH-05).
          trpc: { context: IN_BACKGROUND },
          refetchInterval: ({ state }) =>
            state.status === "error"
              ? false
              : WAITING_ROOM_REFRESH_SECONDS * 1_000,
        }),
      },
    ),
  );
}

/** Someone arrived, is with the doctor, is done, or never came. */
export function useVisitStep() {
  const trpc = useTRPC();
  const refresh = useRefreshVisits();
  const { mutateAsync, isPending, variables, error, reset } = useMutation(
    trpc.clinicCalendar.setStep.mutationOptions({
      // Also after an error: the visit may have changed.
      onSettled: refresh,
    }),
  );
  return {
    /** Throws when it isn't saved. */
    save: ({ id, version }: ClinicVisit, status: VisitStep) =>
      mutateAsync({ appointmentId: id, version, status }),
    isSaving: (id: string, status: VisitStep) =>
      isPending &&
      variables.appointmentId === id &&
      variables.status === status,
    isPending,
    error,
    reset,
  };
}

/** Whether someone can arrive for this visit now. */
export const canCheckIn = ({ status, startsAt }: ClinicVisit) =>
  status === "CONFIRMED" && toCairo(startsAt).date === toCairo(new Date()).date;
