import { useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useLocale, useTranslations } from "next-intl";

import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { formatShortDay, formatTime } from "~/lib/format";
import { useTRPC } from "~/trpc/react";
import type { VisitType } from "../../../generated/prisma/enums";

/** Loads the visits and the free times again. */
export function useRefreshVisits() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(
      [
        trpc.visit.pathKey(),
        trpc.clinicCalendar.pathKey(),
        trpc.clinicOverview.pathKey(),
        trpc.directory.slots.pathKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  };
}

/** What went wrong with a change of a visit, in words. Null when nothing did. */
export function useVisitError() {
  const t = useTranslations("visits.errors");
  return (error: unknown) => {
    if (!error) return null;
    const message = error instanceof TRPCClientError ? error.message : "";
    if (message === "SLOT_TAKEN") return t("taken");
    if (message === "BOOKINGS_PAUSED") return t("paused");
    return t(message === "VISIT_CHANGED" ? "changed" : "failed");
  };
}

type Names = { nameAr: string; nameEn: string };

/** "Wed, 9 Dec · 10:30 AM · In clinic, Heliopolis" */
export function useVisitFacts() {
  const t = useTranslations("visits");
  const locale = useLocale();
  const getName = useLocalName();
  return ({
    startsAt,
    visitType,
    place,
  }: {
    startsAt: Date;
    visitType: VisitType;
    place?: Names | null;
  }) =>
    [
      formatShortDay(startsAt, locale),
      formatTime(startsAt, locale),
      visitType === "TELEHEALTH"
        ? t("video")
        : place
          ? t("inClinicAt", { place: getName(place) })
          : t("inClinic"),
    ].join(" · ");
}
