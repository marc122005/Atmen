"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { BookVisit } from "~/components/booking/book-visit";
import { type Booked, BookedCard } from "~/components/booking/booked-card";
import { NextSlots } from "~/components/booking/next-slots";
import type { BookableDoctor, Slot } from "~/components/booking/use-slots";
import { DirectoryFiltersProvider } from "~/components/directory/directory-filters";
import { DoctorFinder } from "~/components/directory/directory-screen";
import type { AreaChoice } from "~/components/forms/area-field";

type Props = {
  specialties: { id: string; name: string }[];
  areas: AreaChoice[];
  /** From the page of a doctor, so there is no need to search. */
  firstDoctor: BookableDoctor | null;
};

/** Choose a doctor, then a time, then confirm. Asking in words comes with the AI (phase 5). */
export function BookingScreen({ firstDoctor, ...choices }: Props) {
  const t = useTranslations("booking");
  const [chosen, setChosen] = useState<{
    doctor: BookableDoctor;
    slot: Slot | null;
  } | null>(firstDoctor && { doctor: firstDoctor, slot: null });
  const [booked, setBooked] = useState<Booked | null>(null);

  return (
    <DirectoryFiltersProvider>
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-bold tracking-wide text-primary uppercase">
            {t("eyebrow")}
          </p>
          <h1 className="text-4xl tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground">{t("subtitle")}</p>
        </div>
        {booked ? (
          <BookedCard
            booked={booked}
            onAnother={() => {
              setBooked(null);
              setChosen(null);
            }}
          />
        ) : chosen ? (
          <BookVisit
            doctor={chosen.doctor}
            firstSlot={chosen.slot}
            onBack={() => setChosen(null)}
            onBooked={setBooked}
          />
        ) : (
          <DoctorFinder
            {...choices}
            renderAction={(doctor) => (
              <NextSlots
                doctor={doctor}
                onChoose={(slot) => setChosen({ doctor, slot })}
              />
            )}
          />
        )}
      </div>
    </DirectoryFiltersProvider>
  );
}
