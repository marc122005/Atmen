import { useMutation, useQuery } from "@tanstack/react-query";

import { useRefreshVisits } from "~/components/visits/use-visits";
import { WAITING_ROOM_REFRESH_SECONDS } from "~/lib/constants";
import { toCairo } from "~/lib/time";
import type { VisitStep } from "~/schemas/visit";
import { IN_BACKGROUND } from "~/trpc/background";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type CalendarDoctor = RouterOutputs["clinicCalendar"]["day"][number];
export type ClinicVisit = CalendarDoctor["visits"][number];
export type ClinicRequest =
  RouterOutputs["clinicCalendar"]["requests"]["items"][number];

/** A screen nobody touches still has to sign out (AUTH-05). */
const LIVE = {
  trpc: { context: IN_BACKGROUND },
  refetchInterval: ({ state }: { state: { status: string } }) =>
    state.status === "error" ? false : WAITING_ROOM_REFRESH_SECONDS * 1_000,
} as const;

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
      { staleTime: 0, ...(isLive && LIVE) },
    ),
  );
}

/** What the clinic still has to answer, in all its branches. */
export function useClinicRequests({ isLive = false } = {}) {
  const trpc = useTRPC();
  return useQuery(
    trpc.clinicCalendar.requests.queryOptions(undefined, {
      // A patient may have cancelled since someone last looked.
      staleTime: 0,
      ...(isLive && LIVE),
    }),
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
