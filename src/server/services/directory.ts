import "server-only";

import { db } from "~/server/db";

/** Public lists, the same for everyone. They only change with a deployment (prisma/seed/reference-data.ts). */
export const listSpecialties = () =>
  db.specialty.findMany({
    orderBy: { nameEn: "asc" },
    select: { id: true, nameAr: true, nameEn: true },
  });

export const listAreas = () =>
  db.area.findMany({
    orderBy: [{ governorate: "asc" }, { nameEn: "asc" }],
    select: { id: true, governorate: true, nameAr: true, nameEn: true },
  });
