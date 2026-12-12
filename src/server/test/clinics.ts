import { db } from "~/server/db";

/** A clinic with an owner and one row of each kind that the tests need. `name` must be different each time. */
export async function createTestClinic(name: string) {
  const owner = await db.user.create({
    data: {
      name: `Owner ${name}`,
      email: `owner-${name}@example.test`,
      emailVerified: true,
      role: "CLINIC_OWNER",
      status: "APPROVED",
    },
  });
  const area = await db.area.create({
    data: { governorate: "CAIRO", slug: name, nameAr: name, nameEn: name },
  });
  const clinic = await db.clinic.create({
    data: {
      ownerUserId: owner.id,
      nameAr: name,
      nameEn: name,
      licenseNumber: name,
      verificationStatus: "APPROVED",
    },
  });
  const clinicId = clinic.id;
  const createdById = owner.id;
  const member = await db.clinicMember.create({
    data: { clinicId, userId: owner.id, memberRole: "OWNER", status: "ACTIVE" },
  });
  const branch = await db.clinicBranch.create({
    data: { clinicId, areaId: area.id, name, addressLine: name, isMain: true },
  });
  const branchId = branch.id;
  const task = await db.clinicTask.create({
    data: { clinicId, branchId, createdById, title: `Task ${name}` },
  });
  const clinicPatient = await db.clinicPatient.create({
    data: { clinicId, createdById, fullName: name },
  });
  const invoice = await db.invoice.create({
    data: {
      clinicId,
      branchId,
      createdById,
      clinicPatientId: clinicPatient.id,
      number: `${name}-1`,
      subtotalPiasters: 100,
      totalPiasters: 100,
    },
  });
  return {
    clinicId,
    branchId,
    ownerId: owner.id,
    memberId: member.id,
    taskId: task.id,
    clinicPatientId: clinicPatient.id,
    invoiceId: invoice.id,
  };
}
