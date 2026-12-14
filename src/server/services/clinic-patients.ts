import "server-only";

import { TRPCError } from "@trpc/server";

import type {
  ClinicPatientDetails,
  ClinicPatientsInput,
} from "~/schemas/clinic-patient";
import { phoneSchema } from "~/schemas/patient";
import { writeAudit } from "~/server/lib/audit";
import { blindIndex, decrypt, encrypt } from "~/server/lib/encryption";
import { pageArgs, toPage } from "~/server/lib/pagination";
import {
  getNextLinkRequest,
  requestLink,
} from "~/server/services/clinic-links";
import type { ClinicContext } from "~/server/services/clinic-settings";
import { containing } from "~/server/services/medical-record";
import type { LinkStatus } from "../../../generated/prisma/enums";

/**
 * The people a clinic has registered. It only sees what it wrote down itself and its own visits
 * (AUTHZ-07), so nothing here reads the patient's Atmen file, or says that there is one.
 */

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "NOT_FOUND" });

const getLink = (person: {
  linkStatus: LinkStatus;
  linkRequestedAt: Date | null;
}): "LINKED" | "ASKED" | "NOT_LINKED" => {
  if (person.linkStatus === "ACTIVE") return "LINKED";
  // Also when nobody has that phone, or they said no.
  return person.linkRequestedAt ? "ASKED" : "NOT_LINKED";
};

const toRow = ({
  name,
  phone,
  dateOfBirth,
  sex,
  allergies,
  chronicConditions,
}: ClinicPatientDetails) => ({
  fullName: name,
  phoneEnc: encrypt(phone),
  phoneHash: blindIndex(phone, "digits"),
  dateOfBirth: new Date(dateOfBirth),
  sex,
  allergiesNote: allergies || null,
  chronicConditionsNote: chronicConditions || null,
});

export const countClinicPatients = ({ clinicDb }: ClinicContext) =>
  clinicDb.clinicPatient.count();

/** The newest first, each with their last visit in this clinic. */
export async function listClinicPatients(
  { clinicDb }: ClinicContext,
  { search, ...page }: ClinicPatientsInput,
) {
  const { data: phone } = phoneSchema.safeParse(search ?? "");
  const rows = await clinicDb.clinicPatient.findMany({
    ...pageArgs(page),
    where: search
      ? {
          OR: [
            { fullName: containing(search) },
            ...(phone ? [{ phoneHash: blindIndex(phone, "digits") }] : []),
          ],
        }
      : {},
    orderBy: { id: "desc" },
    select: {
      id: true,
      fullName: true,
      phoneEnc: true,
      dateOfBirth: true,
      sex: true,
      linkStatus: true,
      linkRequestedAt: true,
      appointments: {
        where: {
          status: { in: ["CHECKED_IN", "IN_PROGRESS", "COMPLETED"] },
          deletedAt: null,
        },
        orderBy: { startsAt: "desc" },
        take: 1,
        select: {
          startsAt: true,
          doctor: { select: { user: { select: { name: true } } } },
        },
      },
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(({ appointments: [visit], ...person }) => ({
      id: person.id,
      name: person.fullName,
      phone: person.phoneEnc && decrypt(person.phoneEnc),
      dateOfBirth: person.dateOfBirth,
      sex: person.sex,
      link: getLink(person),
      lastVisit: visit
        ? { at: visit.startsAt, doctor: visit.doctor.user.name }
        : null,
    })),
    nextCursor,
  };
}

/** With the notes about their health, so reading it is in the audit log. */
export async function getClinicPatient(
  { actor, clinicDb }: ClinicContext,
  clinicPatientId: string,
) {
  const person = await clinicDb.clinicPatient.findUnique({
    where: { id: clinicPatientId },
    select: {
      id: true,
      fullName: true,
      phoneEnc: true,
      dateOfBirth: true,
      sex: true,
      allergiesNote: true,
      chronicConditionsNote: true,
      linkStatus: true,
      linkRequestedAt: true,
    },
  });
  if (!person) throw notFound();
  await writeAudit({
    ...actor,
    action: "RECORD_VIEWED",
    resourceType: "clinic_patient",
    resourceId: clinicPatientId,
  });
  const link = getLink(person);
  return {
    id: person.id,
    name: person.fullName,
    phone: person.phoneEnc ? decrypt(person.phoneEnc) : "",
    dateOfBirth: person.dateOfBirth,
    sex: person.sex,
    allergies: person.allergiesNote ?? "",
    chronicConditions: person.chronicConditionsNote ?? "",
    link,
    /** Null when the clinic can ask now. */
    askAgainAt:
      link === "ASKED" ? getNextLinkRequest(person.linkRequestedAt) : null,
  };
}

/** Writes someone down, and asks them to link their account if they have one. */
export async function registerClinicPatient(
  clinic: ClinicContext,
  details: ClinicPatientDetails,
) {
  const { actor, clinicId, clinicDb } = clinic;
  const { id } = await clinicDb.$transaction(async (tx) => {
    const person = await tx.clinicPatient.create({
      data: { ...toRow(details), clinicId, createdById: actor.actorUserId! },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "RECORD_CREATED",
        resourceType: "clinic_patient",
        resourceId: person.id,
      },
      tx,
    );
    return person;
  });
  try {
    await requestLink(clinic, id);
  } catch (error) {
    // Too many requests to one phone. They are registered, and the clinic can ask later.
    if (!(error instanceof TRPCError)) throw error;
  }
  return { id };
}

export async function updateClinicPatient(
  { actor, clinicDb }: ClinicContext,
  clinicPatientId: string,
  details: ClinicPatientDetails,
): Promise<void> {
  const row = toRow(details);
  await clinicDb.$transaction(async (tx) => {
    const old = await tx.clinicPatient.findUnique({
      where: { id: clinicPatientId },
      select: { phoneHash: true, dateOfBirth: true, linkStatus: true },
    });
    if (!old) throw notFound();
    const isSomeoneElse =
      old.phoneHash !== row.phoneHash ||
      old.dateOfBirth?.getTime() !== row.dateOfBirth.getTime();
    await tx.clinicPatient.update({
      where: { id: clinicPatientId },
      data: {
        ...row,
        // The request went to the wrong person. A link that was accepted stays.
        ...(isSomeoneElse &&
          old.linkStatus !== "ACTIVE" && {
            patientId: null,
            linkStatus: "PENDING" as const,
            linkRequestedAt: null,
          }),
      },
      select: { id: true },
    });
    await writeAudit(
      {
        ...actor,
        action: "RECORD_AMENDED",
        resourceType: "clinic_patient",
        resourceId: clinicPatientId,
      },
      tx,
    );
  });
}
