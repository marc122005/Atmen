import "server-only";

import type { PatientIdentity } from "~/schemas/patient";
import { db } from "~/server/db";
import type { Transaction } from "~/server/lib/audit";
import { blindIndex, decrypt, encrypt } from "~/server/lib/encryption";

/**
 * A patient's national ID and phone are only stored encrypted, with a blind index (PRIV-03).
 * Nothing here checks who is asking: whoever calls this must do that first (AUTHZ-03).
 */

/** Saves the given fields and leaves the others as they are. A national ID someone else has is refused. */
export async function savePatientIdentity(
  patientId: string,
  { nationalId, phone }: PatientIdentity,
  tx: Transaction = db,
) {
  await tx.patient.update({
    where: { id: patientId },
    data: {
      ...(nationalId && {
        nationalIdEnc: encrypt(nationalId),
        nationalIdHash: blindIndex(nationalId, "digits"),
      }),
      ...(phone && {
        phoneEnc: encrypt(phone),
        phoneHash: blindIndex(phone, "digits"),
      }),
    },
    select: { id: true },
  });
}

export async function getPatientIdentity(patientId: string) {
  const { nationalIdEnc, phoneEnc } = await db.patient.findUniqueOrThrow({
    where: { id: patientId },
    select: { nationalIdEnc: true, phoneEnc: true },
  });
  return {
    nationalId: nationalIdEnc === null ? null : decrypt(nationalIdEnc),
    phone: phoneEnc === null ? null : decrypt(phoneEnc),
  };
}

/** The patient with exactly this national ID, found without decrypting anyone's. */
export async function findPatientIdByNationalId(nationalId: string) {
  const patient = await db.patient.findUnique({
    where: { nationalIdHash: blindIndex(nationalId, "digits") },
    select: { id: true },
  });
  return patient?.id ?? null;
}
