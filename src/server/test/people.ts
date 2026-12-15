import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import type { UserRole } from "../../../generated/prisma/enums";

const actorOf = (actorUserId: string, actorRole: UserRole): Actor => ({
  actorUserId,
  actorRole,
  ip: "203.0.113.7",
  userAgent: "Test browser",
});

const createUser = (name: string, role: UserRole) =>
  db.user.create({
    data: {
      name,
      // Always lowercase, like the app saves them (CHECK in SQL).
      email: `${name.toLowerCase()}@example.test`,
      emailVerified: true,
      role,
      status: "APPROVED",
    },
  });

/** A patient with an account. `name` must be different each time. */
export async function createTestPatient(name: string) {
  const { id: userId } = await createUser(name, "PATIENT");
  const { id: patientId } = await db.patient.create({
    data: {
      userId,
      createdById: userId,
      mrn: `MRN-${name}`,
      fullName: name,
      dateOfBirth: new Date("1992-03-14"),
      sex: "FEMALE",
    },
  });
  return { userId, patientId, actor: actorOf(userId, "PATIENT") };
}

/** An approved doctor. `name` must be different each time. */
export async function createTestDoctor(name: string) {
  const { id: userId } = await createUser(name, "DOCTOR");
  const { id: doctorId } = await db.doctor.create({
    data: { userId, licenseNumber: name, verificationStatus: "APPROVED" },
  });
  return { userId, doctorId, actor: actorOf(userId, "DOCTOR") };
}
