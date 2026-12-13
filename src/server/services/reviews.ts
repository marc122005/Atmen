import "server-only";

import { TRPCError } from "@trpc/server";

import type { VisitReview } from "~/schemas/visit";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { forgetDirectory } from "~/server/services/doctor-directory";
import { visitsOf } from "~/server/services/visits";

/** A patient rates a visit that took place, once. The doctor's average changes with it. */
export async function reviewVisit(
  { actorUserId }: Actor,
  { appointmentId, rating, comment }: VisitReview,
) {
  const visit = actorUserId
    ? await db.appointment.findFirst({
        where: {
          id: appointmentId,
          status: "COMPLETED",
          ...visitsOf(actorUserId),
        },
        select: { doctorId: true, patientId: true },
      })
    : null;
  if (!visit?.patientId) throw new TRPCError({ code: "NOT_FOUND" });
  const { doctorId, patientId } = visit;

  await db.$transaction(async (tx) => {
    // One review of a doctor at a time, so that no average is worked out without the other.
    await tx.$executeRaw`SELECT 1 FROM doctors WHERE id = ${doctorId}::uuid FOR UPDATE`;
    const { count } = await tx.doctorReview.createMany({
      data: {
        doctorId,
        patientId,
        appointmentId,
        rating,
        comment: comment || null,
      },
      skipDuplicates: true,
    });
    if (count === 0)
      throw new TRPCError({ code: "CONFLICT", message: "VISIT_CHANGED" });
    const { _avg, _count } = await tx.doctorReview.aggregate({
      where: { doctorId, isHidden: false },
      _avg: { rating: true },
      _count: true,
    });
    await tx.doctor.update({
      where: { id: doctorId },
      data: { ratingAvg: _avg.rating ?? 0, ratingCount: _count },
      select: { id: true },
    });
  });
  await forgetDirectory();
}
