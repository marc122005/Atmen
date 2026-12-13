import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import { z } from "zod";

import { SignInToBook } from "~/components/booking/sign-in-to-book";
import { NextTimes } from "~/components/directory/next-times";
import { Rating, VerifiedBadge } from "~/components/directory/doctor-facts";
import { SettingsCard } from "~/components/settings/settings-card";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Button } from "~/components/ui/button";
import { formatMoney } from "~/lib/format";
import { getInitials } from "~/lib/initials";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import { daysAfter, toCairo } from "~/lib/time";
import { getStartPath } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";
import { getAvailableSlots } from "~/server/services/availability";
import { getPublicDoctor } from "~/server/services/doctor-directory";

/** How far ahead free times are shown. */
const SHOWN_DAYS = 14;

/** Once for the title and the page. */
const findDoctor = cache(async (doctorId: string) => {
  const doctor = z.uuid().safeParse(doctorId).success
    ? await getPublicDoctor(doctorId)
    : null;
  return doctor ?? notFound();
});

export async function generateMetadata({
  params,
}: PageProps<"/doctors/[doctorId]">): Promise<Metadata> {
  const [{ name, title }, t] = await Promise.all([
    params.then(({ doctorId }) => findDoctor(doctorId)),
    getTranslations("records"),
  ]);
  return { title: t("doctor", { name }), description: title ?? undefined };
}

/** What anyone can see about an approved doctor. */
export default async function DoctorPage({
  params,
}: PageProps<"/doctors/[doctorId]">) {
  const [doctor, t, tRecords, tBooking, locale, session] = await Promise.all([
    params.then(({ doctorId }) => findDoctor(doctorId)),
    getTranslations("directory"),
    getTranslations("records"),
    getTranslations("booking"),
    getLocale(),
    getSession(),
  ]);
  const bookingPath = `${PORTALS.patient.book}?doctor=${doctor.id}`;
  const now = new Date();
  const slots = await getAvailableSlots(
    doctor.id,
    toCairo(now).date,
    toCairo(daysAfter(now, SHOWN_DAYS - 1)).date,
  );
  const getName = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;
  const { yearsExperience, title } = doctor;
  // In the other language when that is all there is.
  const bio =
    locale === "ar"
      ? (doctor.bioAr ?? doctor.bioEn)
      : (doctor.bioEn ?? doctor.bioAr);
  const fees = [
    [t("inClinic"), doctor.feeInClinicPiasters],
    [t("video"), doctor.feeTelehealthPiasters],
  ] as const;
  const knownFees = fees.filter(([, fee]) => fee !== null);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={ROUTES.doctors}
        className="inline-flex min-h-11 items-center gap-2 self-start font-semibold text-primary underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
        {t("profile.back")}
      </Link>
      <div className="flex flex-wrap items-center gap-5">
        <Avatar className="size-20">
          <AvatarFallback aria-hidden className="text-xl">
            {getInitials(doctor.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
          <h1 className="text-3xl tracking-tight break-words sm:text-4xl">
            {tRecords("doctor", { name: doctor.name })}
          </h1>
          <VerifiedBadge />
          <p className="break-words text-muted-foreground">
            {[
              title,
              ...doctor.specialties.map(getName),
              yearsExperience !== null &&
                t("profile.years", { count: yearsExperience }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {!session ? (
          <SignInToBook path={bookingPath} />
        ) : (
          // Only patients book.
          getStartPath(session.user) === PORTALS.patient.home && (
            <Button asChild size="lg">
              <Link href={bookingPath}>{tBooking("bookThis")}</Link>
            </Button>
          )
        )}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex min-w-0 flex-col gap-5">
          <SettingsCard title={t("times.title")}>
            <NextTimes slots={slots} />
          </SettingsCard>
          <SettingsCard title={t("profile.about")}>
            <p
              dir="auto"
              className="leading-relaxed break-words whitespace-pre-line"
            >
              {bio ?? t("profile.noBio")}
            </p>
          </SettingsCard>
          <SettingsCard title={t("profile.places")}>
            {doctor.places.length ? (
              <ul className="flex flex-col gap-3 divide-y *:not-last:pb-3">
                {doctor.places.map((place) => (
                  <li key={place.id}>
                    <p className="font-bold break-words">
                      <bdi>{getName(place.clinic)}</bdi>
                    </p>
                    <p className="text-sm break-words text-muted-foreground">
                      {getName(place.area)} · <bdi>{place.addressLine}</bdi>
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">
                {t(
                  doctor.feeTelehealthPiasters === null
                    ? "profile.notYet"
                    : "profile.noPlaces",
                )}
              </p>
            )}
          </SettingsCard>
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <SettingsCard title={t("profile.fees")}>
            {knownFees.length ? (
              <dl className="flex flex-col gap-3">
                {knownFees.map(([label, fee]) => (
                  <div key={label} className="flex justify-between gap-4">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="font-bold text-primary">
                      {formatMoney(fee!, locale)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-muted-foreground">{t("noFee")}</p>
            )}
          </SettingsCard>
          <SettingsCard title={t("profile.reviews")}>
            <p>
              <Rating {...doctor} />
            </p>
          </SettingsCard>
        </div>
      </div>
    </div>
  );
}
