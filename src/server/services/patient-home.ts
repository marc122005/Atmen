import "server-only";

import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { notFound } from "~/server/services/medical-record";

const RESULTS_SHOWN = 3;
/** Enough reports to find that many different tests. */
const REPORTS_READ = 10;

/** What matters most in the patient's own file right now. */
export async function getPatientHome({ actorUserId }: Actor) {
  const patient = actorUserId
    ? await db.patient.findUnique({
        where: { userId: actorUserId },
        select: { id: true },
      })
    : null;
  if (!patient) throw notFound();
  const current = { patientId: patient.id, status: "ACTIVE" } as const;
  const newestFirst = [
    { occurredAt: "desc" as const },
    { id: "desc" as const },
  ];

  const [allergies, medicines, reports] = await Promise.all([
    db.medicalRecord.findMany({
      where: { ...current, allergy: { isActive: true } },
      // The worst first.
      orderBy: [{ allergy: { severity: "desc" } }, ...newestFirst],
      select: { allergy: { select: { allergen: true } } },
    }),
    db.medicalRecord.findMany({
      where: { ...current, medication: { isActive: true } },
      orderBy: newestFirst,
      select: { medication: { select: { drugName: true } } },
    }),
    db.medicalRecord.findMany({
      where: { ...current, labResults: { some: {} } },
      orderBy: newestFirst,
      take: REPORTS_READ,
      select: {
        occurredAt: true,
        labResults: {
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          select: {
            id: true,
            testName: true,
            valueNumeric: true,
            valueText: true,
            unit: true,
            flag: true,
          },
        },
      },
    }),
  ]);

  const results = reports.flatMap(({ occurredAt, labResults }) =>
    labResults.map(({ valueNumeric, valueText, ...result }) => ({
      ...result,
      occurredAt,
      value: valueNumeric?.toString() ?? valueText,
    })),
  );
  return {
    allergies: [...new Set(allergies.map(({ allergy }) => allergy!.allergen))],
    medicines: medicines.map(({ medication }) => medication!.drugName),
    /** Only the newest value of each test. */
    results: results
      .filter(
        ({ testName }, index) =>
          results.findIndex((other) => other.testName === testName) === index,
      )
      .slice(0, RESULTS_SHOWN),
  };
}
