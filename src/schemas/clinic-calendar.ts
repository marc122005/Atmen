import { z } from "zod";

import { idempotencyKeySchema } from "~/schemas/api";

export const clinicBranchSchema = z.object({ branchId: z.uuid() });
export type ClinicBranch = z.infer<typeof clinicBranchSchema>;

/** `date` is a date in Cairo. */
export const clinicDaySchema = clinicBranchSchema.extend({
  date: z.iso.date(),
});
export type ClinicDay = z.infer<typeof clinicDaySchema>;

/** The clinic books for someone it has registered. The fee and the length are the doctor's. */
export const deskBookingSchema = z.object({
  clinicPatientId: z.uuid(),
  doctorId: z.uuid(),
  branchId: z.uuid(),
  startsAt: z.date(),
  idempotencyKey: idempotencyKeySchema,
});
export type DeskBooking = z.infer<typeof deskBookingSchema>;
