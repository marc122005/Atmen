import { z } from "zod";

import { idempotencyKeySchema } from "~/schemas/api";
import { VisitType } from "../../generated/prisma/enums";

export const bookingSchema = z
  .object({
    /** Left out for the patient's own visit, or someone whose file they manage. */
    patientId: z.uuid().optional(),
    doctorId: z.uuid(),
    startsAt: z.date(),
    visitType: z.enum(VisitType),
    /** Null for a video visit. */
    branchId: z.uuid().nullable(),
    reason: z.string().trim().max(500).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .refine(
    ({ visitType, branchId }) =>
      (visitType === "TELEHEALTH") === (branchId === null),
    { path: ["branchId"] },
  );
export type Booking = z.infer<typeof bookingSchema>;
