import { beforeEach, describe, expect, it } from "vitest";

import { patientIdentitySchema } from "~/schemas/patient";
import { db } from "~/server/db";
import { setupTestDatabase } from "~/server/test/database";

import {
  findPatientIdByNationalId,
  getPatientIdentity,
  savePatientIdentity,
} from "./patient";

setupTestDatabase();

const NATIONAL_ID = "29203141234567";
const identity = patientIdentitySchema.parse({
  nationalId: NATIONAL_ID,
  phone: "0100 221 9044",
});

let patientId: string;
let otherPatientId: string;

beforeEach(async () => {
  const user = await db.user.create({
    data: { name: "Test", email: "user@example.test", role: "PATIENT" },
  });
  const createPatient = (mrn: string) =>
    db.patient.create({
      data: {
        mrn,
        fullName: "Test",
        dateOfBirth: new Date("1992-03-14"),
        sex: "FEMALE",
        createdById: user.id,
      },
    });
  patientId = (await createPatient("MRN-1")).id;
  otherPatientId = (await createPatient("MRN-2")).id;
});

describe("patient identity (PRIV-03)", () => {
  it("is only stored encrypted, and reads back the same", async () => {
    await savePatientIdentity(patientId, identity);

    const [row] = await db.$queryRaw<
      [{ line: string; id: string; phone: string }]
    >`
      SELECT p::text AS line, national_id_enc AS id, phone_enc AS phone
      FROM patients p WHERE id = ${patientId}::uuid`;
    expect(row.id).toMatch(/^v1:/);
    expect(row.phone).toMatch(/^v1:/);
    expect(row.line).not.toContain(NATIONAL_ID);
    expect(row.line).not.toContain("1002219044");

    expect(await getPatientIdentity(patientId)).toEqual({
      nationalId: NATIONAL_ID,
      phone: "+201002219044",
    });
  });

  it("finds a patient by national ID", async () => {
    await savePatientIdentity(patientId, identity);
    expect(await findPatientIdByNationalId(NATIONAL_ID)).toBe(patientId);
    expect(await findPatientIdByNationalId("29203141234568")).toBeNull();
  });

  it("refuses a national ID twice, but lets a family share a phone", async () => {
    await savePatientIdentity(patientId, identity);
    await expect(
      savePatientIdentity(otherPatientId, { nationalId: NATIONAL_ID }),
    ).rejects.toMatchObject({ code: "P2002" });
    await savePatientIdentity(otherPatientId, { phone: identity.phone });
  });

  it("changes only what is given", async () => {
    await savePatientIdentity(patientId, { phone: identity.phone });
    expect(await getPatientIdentity(patientId)).toEqual({
      nationalId: null,
      phone: "+201002219044",
    });
    await savePatientIdentity(patientId, { nationalId: NATIONAL_ID });
    expect(await getPatientIdentity(patientId)).toEqual({
      nationalId: NATIONAL_ID,
      phone: "+201002219044",
    });
  });
});
