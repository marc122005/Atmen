import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";

import { useLocalName } from "~/components/doctor-profile/use-doctor";
import { formatDay, formatTime } from "~/lib/format";
import { type RouterOutputs, useTRPC } from "~/trpc/react";

export type Slot = RouterOutputs["directory"]["slots"][number];
/** What both the search and the public page know about a doctor. */
export type BookableDoctor =
  RouterOutputs["directory"]["search"]["items"][number];

export const WEEK_DAYS = 7;

export function useSlots(doctorId: string, from: string) {
  const trpc = useTRPC();
  return useQuery(
    trpc.directory.slots.queryOptions({ doctorId, from, days: WEEK_DAYS }),
  );
}

/** "Thursday, 17 December, 6:30 PM" */
export function useSlotTime() {
  const locale = useLocale();
  return ({ startsAt }: Pick<Slot, "startsAt">) => {
    const date = new Date(startsAt);
    const comma = locale === "ar" ? "، " : ", ";
    return [formatDay(date, locale), formatTime(date, locale)].join(comma);
  };
}

/** A place to visit, or a video call. The key tells the places of one doctor apart. */
export const VIDEO = "VIDEO";
export const placeOf = ({ branchId }: Pick<Slot, "branchId">) =>
  branchId ?? VIDEO;

export function usePlaceName(doctor: BookableDoctor) {
  const t = useTranslations("booking");
  const getName = useLocalName();
  return (key: string) => {
    const place = doctor.places.find(({ id }) => id === key);
    return place
      ? `${getName(place.clinic)} · ${getName(place.area)}`
      : t("video");
  };
}

export const getFee = (doctor: BookableDoctor, place: string) =>
  place === VIDEO ? doctor.feeTelehealthPiasters : doctor.feeInClinicPiasters;
