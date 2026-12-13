import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { DirectoryScreen } from "~/components/directory/directory-screen";
import { listAreas, listSpecialties } from "~/server/services/directory";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("directory");
  return { title: t("metaTitle"), description: t("subtitle") };
}

export default async function DoctorsPage() {
  const [locale, specialties, areas] = await Promise.all([
    getLocale(),
    listSpecialties(),
    listAreas(),
  ]);
  const name = (item: { nameAr: string; nameEn: string }) =>
    locale === "ar" ? item.nameAr : item.nameEn;
  return (
    <DirectoryScreen
      specialties={specialties.map((item) => ({
        id: item.id,
        name: name(item),
      }))}
      areas={areas.map((item) => ({
        id: item.id,
        name: name(item),
        governorate: item.governorate,
      }))}
    />
  );
}
