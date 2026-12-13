import { beforeEach, describe, expect, it } from "vitest";

import { reviewVisitSchema } from "~/schemas/visit";
import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";
import type { AppointmentStatus } from "../../../generated/prisma/enums";

import { getPublicDoctor } from "./doctor-directory";
import { reviewVisit } from "./reviews";
import { listPatientVisits } from "./visits";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };

let doctor: Awaited<ReturnType<typeof createTestDoctor>>;
let patient: Awaited<ReturnType<typeof createTestPatient>>;
beforeEach(async () => {
  doctor = await createTestDoctor("doctor");
  patient = await createTestPatient("patient");
});

let hour = 0;
async function addVisit(
  status: AppointmentStatus = "COMPLETED",
  { patientId, userId } = patient,
) {
  const startsAt = new Date(Date.UTC(2026, 2, 10, hour++ % 24));
  const { id } = await db.appointment.create({
    data: {
      doctorId: doctor.doctorId,
      patientId,
      bookedById: userId,
      visitType: "TELEHEALTH",
      source: "PATIENT_APP",
      status,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
    },
  });
  return id;
}
const review = (appointmentId: string, rating: number, actor = patient.actor) =>
  reviewVisit(actor, { appointmentId, rating, comment: "" });
const getRating = async () => {
  const { ratingAvg, ratingCount } = (await getPublicDoctor(doctor.doctorId))!;
  return [ratingAvg, ratingCount];
};

describe("reviewing a visit", () => {
  it("changes the average on the public profile", async () => {
    expect(await getRating()).toEqual([0, 0]);
    const [first, second] = [await addVisit(), await addVisit()];
    await review(first, 5);
    expect(await getRating()).toEqual([5, 1]);
    await review(second, 2);
    expect(await getRating()).toEqual([3.5, 2]);

    const { items } = await listPatientVisits(patient.actor, {
      when: "past",
      limit: 20,
    });
    expect(items).toMatchObject([
      { id: second, rating: 2 },
      { id: first, rating: 5 },
    ]);
  });

  it("works once for each visit, also at the same moment", async () => {
    const id = await addVisit();
    const results = await Promise.allSettled([review(id, 5), review(id, 1)]);
    expect(results.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    await expect(review(id, 3)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await getRating())[1]).toBe(1);
  });

  it("counts reviews that come at the same moment", async () => {
    const ids = [await addVisit(), await addVisit(), await addVisit()];
    await Promise.all(ids.map((id, index) => review(id, index + 3)));
    expect(await getRating()).toEqual([4, 3]);
  });

  it("is only for someone's own visit that took place", async () => {
    const other = await createTestPatient("other");
    const id = await addVisit();
    for (const actor of [other.actor, doctor.actor])
      await expect(review(id, 5, actor)).rejects.toMatchObject(NOT_FOUND);
    for (const status of ["CONFIRMED", "CANCELLED", "NO_SHOW"] as const)
      await expect(review(await addVisit(status), 5)).rejects.toMatchObject(
        NOT_FOUND,
      );
    expect(await db.doctorReview.count()).toBe(0);
  });

  it("refuses anything but 1 to 5 whole stars", () => {
    const visit = { appointmentId: crypto.randomUUID(), comment: "" };
    for (const rating of [0, 6, 4.5, null])
      expect(reviewVisitSchema.safeParse({ ...visit, rating }).success).toBe(
        false,
      );
  });
});
