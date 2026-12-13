import { getLocale } from "next-intl/server";
import { z } from "zod";

import { BookingScreen } from "~/components/booking/booking-screen";
import { requirePortal } from "~/server/lib/portal-access";
import { listAreas, listSpecialties } from "~/server/services/directory";
import { getPublicDoctor } from "~/server/services/doctor-directory";

export default async function PatientBookPage({
  searchParams,
}: PageProps<"/patient/book">) {
  await requirePortal("patient");
  const doctorId = z.uuid().safeParse((await searchParams).doctor).data;
  const [locale, specialties, areas, doctor] = await Promise.all([
    getLocale(),
    listSpecialties(),
    listAreas(),
    doctorId ? getPublicDoctor(doctorId) : null,
  ]);
  const getName = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;
  return (
    <BookingScreen
      firstDoctor={doctor}
      specialties={specialties.map((item) => ({
        id: item.id,
        name: getName(item),
      }))}
      areas={areas.map((item) => ({
        id: item.id,
        name: getName(item),
        governorate: item.governorate,
      }))}
    />
  );
}
