import { beforeEach, describe, expect, it } from "vitest";

import { db } from "~/server/db";
import type { Prisma } from "../../../generated/prisma/client";

import { setupTestDatabase } from "./database";

setupTestDatabase();

const now = new Date("2026-09-21T10:00:00Z");
const later = new Date("2026-09-28T10:00:00Z");

let userId: string;
let patientId: string;
let doctorId: string;
let clinicId: string;

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "user@example.test", role: "DOCTOR" },
  });
  userId = user.id;
  const doctor = await db.doctor.create({
    data: { userId, licenseNumber: "TEST-1" },
  });
  doctorId = doctor.id;
  const patient = await db.patient.create({
    data: {
      mrn: "MRN-1",
      fullName: "Test",
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
      createdById: userId,
    },
  });
  patientId = patient.id;
  const clinic = await db.clinic.create({
    data: {
      ownerUserId: userId,
      nameAr: "عيادة",
      nameEn: "Clinic",
      licenseNumber: "CLINIC-1",
    },
  });
  clinicId = clinic.id;
});

type ConsentData = Partial<Prisma.ConsentUncheckedCreateInput>;

const createConsent = (data: ConsentData = {}) =>
  db.consent.create({
    data: {
      patientId,
      granteeType: "DOCTOR",
      granteeDoctorId: doctorId,
      requestedById: userId,
      scopes: ["LABS", "IMAGING"],
      ...data,
    },
  });

describe("consents", () => {
  it("starts as a request for certain parts of the file", async () => {
    expect(await createConsent()).toMatchObject({
      status: "REQUESTED",
      scopes: ["LABS", "IMAGING"],
      expiresAt: null,
    });
  });

  it("is for exactly the doctor or clinic it says", async () => {
    const wrong: ConsentData[] = [
      { granteeDoctorId: null },
      { granteeClinicId: clinicId },
      { granteeType: "CLINIC" },
      { granteeType: "CLINIC", granteeClinicId: clinicId },
      { granteeType: "CLINIC", granteeDoctorId: null },
    ];
    for (const data of wrong)
      await expect(createConsent(data)).rejects.toThrow(/consents_one_grantee/);
  });

  it("is never active without an end", async () => {
    const wrong: ConsentData[] = [{}, { startsAt: now }, { expiresAt: later }];
    for (const data of wrong)
      await expect(
        createConsent({ status: "ACTIVE", ...data }),
      ).rejects.toThrow(/consents_active_has_dates/);
    await expect(
      createConsent({ status: "ACTIVE", startsAt: later, expiresAt: now }),
    ).rejects.toThrow(/consents_valid_range/);
    await createConsent({ status: "ACTIVE", startsAt: now, expiresAt: later });
  });

  it.each(["doctor", "clinic"])(
    "has one open consent per patient and %s",
    async (grantee) => {
      const who: ConsentData =
        grantee === "doctor"
          ? {}
          : {
              granteeType: "CLINIC",
              granteeDoctorId: null,
              granteeClinicId: clinicId,
            };
      const first = await createConsent(who);
      await expect(createConsent(who)).rejects.toMatchObject({ code: "P2002" });

      // Closing it makes room for a new one.
      await db.consent.update({
        where: { id: first.id },
        data: { status: "REVOKED" },
      });
      const second = await createConsent(who);
      await db.consent.update({
        where: { id: second.id },
        data: { deletedAt: now },
      });
      await createConsent(who);
    },
  );
});

describe("emergency access", () => {
  it("has one card per patient, with nothing assumed", async () => {
    const create = () =>
      db.emergencyProfile.create({
        data: { patientId, qrTokenHash: "hash", qrTokenEnc: "v1:a:b:c" },
      });
    expect(await create()).toMatchObject({
      resuscitationStatus: "UNKNOWN",
      organDonor: null,
    });
    await expect(create()).rejects.toMatchObject({ code: "P2002" });
  });

  it("always has an end and a known person, and waits for review", async () => {
    const open = (data: Partial<Prisma.BreakGlassAccessUncheckedCreateInput>) =>
      db.breakGlassAccess.create({
        data: {
          patientId,
          accessorUserId: userId,
          method: "QR",
          reason: "Unconscious after an accident",
          startedAt: now,
          expiresAt: later,
          ip: "203.0.113.7",
          ...data,
        },
      });
    await expect(open({ accessorUserId: null })).rejects.toThrow(
      /break_glass_accesses_has_accessor/,
    );
    await expect(open({ expiresAt: now })).rejects.toThrow(
      /break_glass_accesses_valid_range/,
    );
    expect(await open({})).toMatchObject({ reviewStatus: "PENDING_REVIEW" });
    await open({ accessorUserId: null, accessorName: "Paramedic" });
  });
});
