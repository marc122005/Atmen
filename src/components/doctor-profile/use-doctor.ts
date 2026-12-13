import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale } from "next-intl";

import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type DoctorProfile = RouterOutputs["doctor"]["profile"];
export type DoctorSchedule = RouterOutputs["doctor"]["schedule"];

export function useDoctorProfile() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.doctor.profile.queryOptions());
  const reload = () =>
    queryClient.invalidateQueries(trpc.doctor.profile.queryFilter());
  return { ...query, reload };
}

export function useDoctorSchedule() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const query = useQuery(trpc.doctor.schedule.queryOptions());
  const reload = () =>
    queryClient.invalidateQueries(trpc.doctor.schedule.queryFilter());
  return { ...query, reload };
}

/** Clinics, specialties and areas have a name in each language. */
export function useLocalName() {
  const locale = useLocale();
  return (names: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? names.nameAr : names.nameEn;
}

/** Every place where the doctor can see patients: each branch of their clinics. */
export function usePlaceChoices(profile: DoctorProfile) {
  const getName = useLocalName();
  return profile.workplaces.flatMap((clinic) =>
    clinic.branches.map(
      (branch) =>
        [
          branch.id,
          // Most clinics have one branch, so its name would only repeat the area.
          clinic.branches.length > 1
            ? `${getName(clinic)} · ${getName(branch.area)}`
            : getName(clinic),
        ] as const,
    ),
  );
}
