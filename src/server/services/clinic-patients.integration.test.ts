import { beforeEach, describe, expect, it } from "vitest";

import { LINK_RETRY_DAYS } from "~/lib/constants";
import { daysAfter } from "~/lib/time";
import { db } from "~/server/db";
import { createClinicDb } from "~/server/lib/clinic-db";
import { blindIndex } from "~/server/lib/encryption";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  answerLinkRequest,
  listLinkRequests,
  requestLink,
} from "~/server/services/clinic-links";
import {
  getClinicPatient,
  listClinicPatients,
  registerClinicPatient,
  updateClinicPatient,
} from "~/server/services/clinic-patients";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { createTestDoctor, createTestPatient } from "~/server/test/people";

setupTestDatabase();

const NOT_FOUND = { code: "NOT_FOUND" };
const PHONE = "+201002219044";
/** The birthday that createTestPatient uses. */
const DETAILS = {
  name: "Salma Hassan",
  phone: PHONE,
  dateOfBirth: "1992-03-14",
  sex: "FEMALE",
  allergies: "Penicillin",
  chronicConditions: "",
} as const;
const PAGE = { limit: 20 };

type Clinic = Awaited<ReturnType<typeof createTestClinic>>;
let a: Clinic;
let b: Clinic;
let patient: Awaited<ReturnType<typeof createTestPatient>>;

const contextOf = ({ clinicId, ownerId }: Clinic) => ({
  actor: {
    actorUserId: ownerId,
    actorRole: "CLINIC_OWNER" as const,
    ip: null,
    userAgent: null,
  },
  clinicId,
  clinicDb: createClinicDb(clinicId),
});

beforeEach(async () => {
  clearAttempts();
  a = await createTestClinic("a");
  b = await createTestClinic("b");
  // Each starts with one person already.
  await db.clinicPatient.updateMany({ data: { fullName: "Someone else" } });
  patient = await createTestPatient("salma");
  await db.patient.update({
    where: { id: patient.patientId },
    data: { phoneHash: blindIndex(PHONE, "digits") },
  });
});

const countMessages = () =>
  db.notification.count({ where: { userId: patient.userId } });

describe("the people a clinic registers", () => {
  it("are found by name or phone, in that clinic only", async () => {
    const { id } = await registerClinicPatient(contextOf(a), DETAILS);
    const search = async (clinic: Clinic, text: string) =>
      (
        await listClinicPatients(contextOf(clinic), { ...PAGE, search: text })
      ).items.map((person) => person.id);
    expect(await search(a, "salma")).toEqual([id]);
    expect(await search(a, "0100 221 9044")).toEqual([id]);
    expect(await search(a, "0100 221 9045")).toEqual([]);
    expect(await search(b, "salma")).toEqual([]);
    await expect(getClinicPatient(contextOf(b), id)).rejects.toMatchObject(
      NOT_FOUND,
    );
    await expect(
      updateClinicPatient(contextOf(b), id, DETAILS),
    ).rejects.toMatchObject(NOT_FOUND);

    const saved = await db.clinicPatient.findUniqueOrThrow({ where: { id } });
    expect(JSON.stringify(saved)).not.toContain("1002219044");
  });

  it("can be changed, and reading the notes is in the audit log", async () => {
    const { id } = await registerClinicPatient(contextOf(a), DETAILS);
    await updateClinicPatient(contextOf(a), id, {
      ...DETAILS,
      name: "Salma H.",
      chronicConditions: "Asthma",
    });
    expect(await getClinicPatient(contextOf(a), id)).toMatchObject({
      name: "Salma H.",
      phone: PHONE,
      allergies: "Penicillin",
      chronicConditions: "Asthma",
    });
    const log = await db.auditLog.findMany({
      where: { resourceId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(log.map(({ action }) => action)).toEqual([
      "RECORD_CREATED",
      "RECORD_AMENDED",
      "RECORD_VIEWED",
    ]);
  });
});

describe("linking to an Atmen account", () => {
  it("needs the patient's yes, and shows them their earlier visits", async () => {
    const { id } = await registerClinicPatient(contextOf(a), DETAILS);
    const doctor = await createTestDoctor("dr");
    const visit = await db.appointment.create({
      data: {
        doctorId: doctor.doctorId,
        clinicPatientId: id,
        clinicId: a.clinicId,
        branchId: a.branchId,
        bookedById: a.ownerId,
        visitType: "IN_CLINIC",
        status: "COMPLETED",
        source: "CLINIC_DESK",
        startsAt: new Date("2026-01-05T08:00:00Z"),
        endsAt: new Date("2026-01-05T08:30:00Z"),
      },
    });
    expect(await countMessages()).toBe(1);
    expect(await listLinkRequests(patient.actor)).toMatchObject([
      { id, clinic: { nameEn: "a" } },
    ]);
    const other = await createTestPatient("other");
    await expect(
      answerLinkRequest(other.actor, id, true),
    ).rejects.toMatchObject(NOT_FOUND);

    await answerLinkRequest(patient.actor, id, true);
    expect(await getClinicPatient(contextOf(a), id)).toMatchObject({
      link: "LINKED",
    });
    expect(
      await db.appointment.findUniqueOrThrow({ where: { id: visit.id } }),
    ).toMatchObject({ patientId: patient.patientId, clinicPatientId: id });
    await expect(
      answerLinkRequest(patient.actor, id, false),
    ).rejects.toMatchObject(NOT_FOUND);
    // The clinic still can't open the file.
    expect(await db.consent.count()).toBe(0);
  });

  it("looks the same when nobody has an account, or they said no", async () => {
    const { id: known } = await registerClinicPatient(contextOf(a), DETAILS);
    const { id: unknown } = await registerClinicPatient(contextOf(a), {
      ...DETAILS,
      phone: "+201002219045",
    });
    const { id: otherBirthday } = await registerClinicPatient(contextOf(a), {
      ...DETAILS,
      dateOfBirth: "1992-03-15",
    });
    await answerLinkRequest(patient.actor, known, false);
    const { items } = await listClinicPatients(contextOf(a), PAGE);
    const linkOf = (id: string) => items.find((item) => item.id === id)?.link;
    expect([known, unknown, otherBirthday].map(linkOf)).toEqual([
      "ASKED",
      "ASKED",
      "ASKED",
    ]);
    expect(await countMessages()).toBe(1);
    for (const id of [known, unknown])
      await expect(requestLink(contextOf(a), id)).rejects.toMatchObject({
        message: "ALREADY_ASKED",
      });
  });

  it("can be asked again after a while, and not about the same person twice", async () => {
    const { id } = await registerClinicPatient(contextOf(a), DETAILS);
    await registerClinicPatient(contextOf(a), DETAILS);
    expect(await countMessages()).toBe(1);
    expect(await listLinkRequests(patient.actor)).toHaveLength(1);

    await answerLinkRequest(patient.actor, id, false);
    await db.clinicPatient.update({
      where: { id },
      data: { linkRequestedAt: daysAfter(new Date(), -LINK_RETRY_DAYS - 1) },
    });
    await requestLink(contextOf(a), id);
    expect(await countMessages()).toBe(2);
    await expect(requestLink(contextOf(b), id)).rejects.toMatchObject(
      NOT_FOUND,
    );
  });

  it("is taken back when the phone number was wrong", async () => {
    const { id } = await registerClinicPatient(contextOf(a), DETAILS);
    await updateClinicPatient(contextOf(a), id, {
      ...DETAILS,
      phone: "+201002219045",
    });
    expect(await listLinkRequests(patient.actor)).toEqual([]);
    expect(await getClinicPatient(contextOf(a), id)).toMatchObject({
      link: "NOT_LINKED",
    });
  });
});
