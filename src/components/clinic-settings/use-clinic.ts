import { useQuery, useQueryClient } from "@tanstack/react-query";

import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type ClinicSettings = RouterOutputs["clinic"]["settings"];
export type Branch = ClinicSettings["branches"][number];

export function useClinicSettings() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(
    trpc.clinic.settings.queryOptions(undefined, {
      // Each time makes a new link to the logo, which is written in the audit log.
      refetchOnWindowFocus: false,
    }),
  );
  const reload = () =>
    queryClient.invalidateQueries(trpc.clinic.settings.queryFilter());
  return { ...query, reload };
}
