import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";
import { isForward, timeSchema } from "~/schemas/doctor";
import { MAX_FEE_PIASTERS, typedNumber, typedPounds } from "~/schemas/money";
import { VisitType } from "../../generated/prisma/enums";

const text = (max: number) => z.string().trim().min(1).max(max);

/** Not only mobile numbers: a clinic can have a landline or a short number, like 16000. May be empty. */
const clinicPhoneSchema = z
  .string()
  .transform((value) => toWesternDigits(value).trim())
  .pipe(z.string().regex(/^(\+?\d[\d\s-]{3,18}\d)?$/));

/** The name isn't here: it was checked together with the license. */
export const clinicContactSchema = z.object({
  phone: clinicPhoneSchema,
  email: z.literal("").or(z.string().trim().pipe(z.email())),
  /** A new logo that was just uploaded. */
  logoFileId: z.literal("").or(z.uuid()),
});
export type ClinicContact = z.infer<typeof clinicContactSchema>;

/** Whether bookings are confirmed at once. */
export const autoConfirmSchema = z.object({ isOn: z.boolean() });

export const branchDetailsSchema = z.object({
  name: text(100),
  areaId: z.uuid(),
  addressLine: text(300),
  phone: clinicPhoneSchema,
});
/** Without an id, it is a new one. The same goes for rooms and services. */
export const saveBranchSchema = branchDetailsSchema.extend({
  branchId: z.uuid().nullable(),
});
export type BranchUpdate = z.infer<typeof saveBranchSchema>;

const openDaySchema = z
  .object({
    weekday: z.int().min(0).max(6),
    startTime: timeSchema,
    endTime: timeSchema,
  })
  .refine(isForward, { path: ["endTime"] });
/** The days that a branch is open, on the clock in Cairo (TIME-07). A day that isn't here is closed. */
export const openDaysSchema = z
  .array(openDaySchema)
  .refine(
    (days) => new Set(days.map(({ weekday }) => weekday)).size === days.length,
  );
export type OpenDays = z.infer<typeof openDaysSchema>;
export const openingHoursSchema = z.object({
  branchId: z.uuid(),
  days: openDaysSchema,
});

/** The form has every day. The hours of a closed one don't matter. */
export const openingHoursFormSchema = z
  .object({
    days: z.array(
      z
        .object({
          weekday: z.int(),
          isOpen: z.boolean(),
          startTime: z.string(),
          endTime: z.string(),
        })
        .refine(
          ({ isOpen, ...day }) =>
            !isOpen || openDaySchema.safeParse(day).success,
          { path: ["endTime"] },
        ),
    ),
  })
  .transform(({ days }) =>
    days
      .filter(({ isOpen }) => isOpen)
      .map(({ weekday, startTime, endTime }) => ({
        weekday,
        startTime,
        endTime,
      })),
  );

export const roomDetailsSchema = z.object({
  name: text(100),
  isActive: z.boolean(),
});
export const saveRoomSchema = roomDetailsSchema.extend({
  roomId: z.uuid().nullable(),
  branchId: z.uuid(),
});
export type RoomUpdate = z.infer<typeof saveRoomSchema>;

export const serviceDetailsSchema = z.object({
  nameAr: text(150),
  nameEn: text(150),
  pricePiasters: z.int().min(0).max(MAX_FEE_PIASTERS),
  durationMinutes: z.int().min(5).max(480),
  /** Null when it can be both. */
  visitType: z.enum(VisitType).nullable(),
  isActive: z.boolean(),
});
export const saveServiceSchema = serviceDetailsSchema.extend({
  serviceId: z.uuid().nullable(),
});
export type ServiceUpdate = z.infer<typeof saveServiceSchema>;
export const serviceFormSchema = z
  .object({
    ...serviceDetailsSchema.shape,
    pricePiasters: typedPounds,
    durationMinutes: typedNumber(/^\d*$/),
  })
  .pipe(serviceDetailsSchema);
