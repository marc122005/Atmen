import type { PrismaClient } from "../../generated/prisma/client";
import { AREAS, SPECIALTIES } from "./reference-data";

/** Adds missing specialties and areas and corrects their names. Never deletes, because other rows may use them. */
export async function seedReferenceData(
  db: Pick<PrismaClient, "area" | "specialty">,
) {
  for (const { slug, ...names } of SPECIALTIES) {
    await db.specialty.upsert({
      where: { slug },
      create: { slug, ...names },
      update: names,
    });
  }
  for (const { governorate, slug, ...names } of AREAS) {
    await db.area.upsert({
      where: { governorate_slug: { governorate, slug } },
      create: { governorate, slug, ...names },
      update: names,
    });
  }
}
