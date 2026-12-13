import "server-only";

import type {
  DoctorRecord,
  PrintPrescription,
  WriteRecord,
} from "~/schemas/doctor-record";
import { SCOPE_OF } from "~/schemas/medical-record";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";
import { encrypt } from "~/server/lib/encryption";
import { renderPrescriptionPdf } from "~/server/pdf/prescription";
import { assertConsent } from "~/server/services/consent";
import { getOwnDoctorId } from "~/server/services/doctor-profile";
import { notFound } from "~/server/services/medical-record";
import type { Prisma } from "../../../generated/prisma/client";

const MAX_TITLE_LENGTH = 200;

const isPrivate = (record: DoctorRecord) =>
  record.type !== "PRESCRIPTION" && record.isMentalHealth;

/** "Atorvastatin 20 mg, Aspirin" */
function getTitle(record: DoctorRecord) {
  if (record.type !== "PRESCRIPTION") return record.title;
  const title = record.items
    .map(({ drugName, strength }) => [drugName, strength].join(" ").trim())
    .join(", ");
  return title.length > MAX_TITLE_LENGTH
    ? `${title.slice(0, MAX_TITLE_LENGTH - 1)}…`
    : title;
}

function getContent(
  record: DoctorRecord,
  doctorId: string,
  now: Date,
): Partial<Prisma.MedicalRecordUncheckedCreateInput> {
  // The details of someone's mental health are only saved encrypted (PRIV-02).
  const isSealed = isPrivate(record);
  switch (record.type) {
    case "DIAGNOSIS": {
      const { title: name, clinicalStatus, details } = record;
      return {
        ...(isSealed
          ? { detailsEnc: details ? encrypt(details) : null }
          : { summary: details || null }),
        diagnosis: { create: { name, clinicalStatus } },
      };
    }
    case "VISIT_NOTE": {
      const { details, privateNote } = record;
      return {
        ...(isSealed && { detailsEnc: encrypt(details) }),
        clinicalNote: {
          create: {
            noteText: isSealed ? null : details,
            privateNoteEnc: privateNote ? encrypt(privateNote) : null,
          },
        },
      };
    }
    case "PRESCRIPTION":
      return {
        prescription: {
          create: {
            prescriberDoctorId: doctorId,
            issuedAt: now,
            notes: record.notes || null,
            items: {
              create: record.items.map(
                ({ strength, instructions, ...item }) => ({
                  ...item,
                  strength: strength || null,
                  instructions: instructions || null,
                }),
              ),
            },
          },
        },
      };
  }
}

/**
 * A doctor adds to a patient's file, in a part that is shared with them. It belongs to the visit that is
 * going on, if there is one. Nobody can change it afterwards (DATA-06).
 */
export async function writeRecord(
  actor: Actor,
  { patientId, record }: WriteRecord,
) {
  const { actorUserId } = actor;
  if (!actorUserId || actor.actorRole !== "DOCTOR") throw notFound();
  const { type } = record;
  const scope = isPrivate(record) ? "MENTAL_HEALTH" : SCOPE_OF[type];
  await assertConsent({ actor, patientId, scope });
  const doctorId = await getOwnDoctorId(actor);
  const now = new Date();

  return db.$transaction(async (tx) => {
    const visit = await tx.appointment.findFirst({
      where: { doctorId, patientId, status: "IN_PROGRESS" },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      select: { id: true, clinicId: true },
    });
    const { id } = await tx.medicalRecord.create({
      data: {
        patientId,
        createdById: actorUserId,
        doctorId,
        appointmentId: visit?.id,
        clinicId: visit?.clinicId,
        type,
        scope,
        sensitivity: isPrivate(record) ? "RESTRICTED" : "NORMAL",
        source: "DOCTOR",
        occurredAt: now,
        title: getTitle(record),
        ...getContent(record, doctorId, now),
      } satisfies Prisma.MedicalRecordUncheckedCreateInput,
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "RECORD_CREATED",
        patientId,
        resourceType: "medical_record",
        resourceId: id,
        metadata: { scopes: [scope] },
      },
      tx,
    );
    return { id };
  });
}

/** A prescription that a doctor wrote here, to print. For everyone who may read it. */
export async function printPrescription(
  actor: Actor,
  { recordId, locale }: PrintPrescription,
): Promise<{ pdf: string }> {
  const owner = await db.medicalRecord.findUnique({
    where: { id: recordId, type: "PRESCRIPTION" },
    select: { patientId: true, scope: true },
  });
  if (!owner) throw notFound();
  await assertConsent({ actor, ...owner, recordId });

  const { patient, clinic, prescription } =
    await db.medicalRecord.findUniqueOrThrow({
      where: { id: recordId },
      select: {
        patient: { select: { fullName: true, mrn: true, dateOfBirth: true } },
        clinic: { select: { nameAr: true, nameEn: true } },
        prescription: {
          select: {
            issuedAt: true,
            notes: true,
            items: {
              orderBy: { id: "asc" },
              select: {
                id: true,
                drugName: true,
                strength: true,
                dose: true,
                frequency: true,
                durationDays: true,
                instructions: true,
              },
            },
            prescriber: {
              select: {
                title: true,
                licenseNumber: true,
                user: { select: { name: true } },
                specialties: {
                  orderBy: { isPrimary: "desc" },
                  take: 1,
                  select: {
                    specialty: { select: { nameAr: true, nameEn: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
  // What a patient copied from paper has no doctor here to answer for it.
  if (!prescription?.prescriber) throw notFound();
  const { prescriber, ...content } = prescription;
  const pdf = await renderPrescriptionPdf(
    {
      ...content,
      patient,
      clinic,
      doctor: {
        name: prescriber.user.name,
        title: prescriber.title,
        licenseNumber: prescriber.licenseNumber,
        specialty: prescriber.specialties[0]?.specialty ?? null,
      },
    },
    locale,
    new Date(),
  );
  // If this throws, nobody gets the file (AUDIT-01).
  await writeAudit({
    ...actor,
    action: "RECORD_EXPORTED",
    patientId: owner.patientId,
    resourceType: "medical_record",
    resourceId: recordId,
    metadata: { scopes: [owner.scope] },
  });
  return { pdf: pdf.toString("base64") };
}
