import { z } from "zod";

import { toWesternDigits } from "~/lib/digits";
import { daysAfter, nextDate, toCairo } from "~/lib/time";

const PIASTERS_PER_POUND = 100;
const MAX_FEE_POUNDS = 100_000;

const optionalText = (max: number) => z.string().trim().max(max);

export const doctorProfileSchema = z
  .object({
    title: optionalText(100),
    yearsExperience: z.int().min(0).max(70).nullable(),
    specialtyId: z.uuid(),
    otherSpecialtyId: z.uuid().nullable(),
    bioAr: optionalText(1000),
    bioEn: optionalText(1000),
  })
  .refine(
    ({ specialtyId, otherSpecialtyId }) => specialtyId !== otherSpecialtyId,
    { path: ["otherSpecialtyId"] },
  );
export type DoctorProfileUpdate = z.infer<typeof doctorProfileSchema>;

const feeSchema = z
  .int()
  .min(0)
  .max(MAX_FEE_POUNDS * PIASTERS_PER_POUND)
  .nullable();
/** In piasters (DATA-04). */
export const doctorFeesSchema = z
  .object({
    inClinic: feeSchema,
    telehealth: feeSchema,
    acceptsVideo: z.boolean(),
  })
  // Patients have to know what a video visit costs.
  .refine(
    ({ acceptsVideo, telehealth }) => !acceptsVideo || telehealth !== null,
    { path: ["telehealth"] },
  );
export type DoctorFees = z.infer<typeof doctorFeesSchema>;

/** A number typed in a form, also in Arabic digits. Null when it is empty. */
const typedNumber = (format: RegExp) =>
  z
    .string()
    .transform((value) => toWesternDigits(value).replace(/[\s,]/g, ""))
    .pipe(z.string().regex(format))
    .transform((value) => (value ? Number(value) : null));

/** What the forms hold. They give what the schemas above want. */
export const doctorProfileFormSchema = z
  .object({
    ...doctorProfileSchema.shape,
    yearsExperience: typedNumber(/^\d*$/),
  })
  .pipe(doctorProfileSchema);
/** "550" or "550.50" pounds. */
const typedFee = typedNumber(/^(\d+(\.\d{1,2})?)?$/).transform((pounds) =>
  pounds === null ? null : Math.round(pounds * PIASTERS_PER_POUND),
);
export const doctorFeesFormSchema = z
  .object({
    inClinic: typedFee,
    telehealth: typedFee,
    acceptsVideo: z.boolean(),
  })
  .pipe(doctorFeesSchema);

export const toPounds = (piasters: number | null) =>
  piasters === null ? "" : String(piasters / PIASTERS_PER_POUND);

export const SLOT_MINUTES = [10, 15, 20, 30, 45, 60] as const;
export const BUFFER_MINUTES = [0, 5, 10, 15, 30] as const;
const oneOf = (choices: readonly number[]) =>
  z.int().refine((value) => choices.includes(value));

/** At the end of a day. It is how the database writes it too. */
const MIDNIGHT = "00:00";
/** So text order is time order. */
const toEnd = (time: string) => (time === MIDNIGHT ? "24:00" : time);

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const hoursSchema = z.object({
  startTime: timeSchema,
  endTime: timeSchema,
  /** Null for video visits. */
  branchId: z.uuid().nullable(),
});
const isForward = ({
  startTime,
  endTime,
}: {
  startTime: string;
  endTime: string;
}) => startTime < toEnd(endTime);

const MAX_HOURS = 50;

/** The whole week at once. Times are on the clock in Cairo (TIME-07). */
export const workingHoursSchema = z
  .object({
    slotMinutes: oneOf(SLOT_MINUTES),
    bufferMinutes: oneOf(BUFFER_MINUTES),
    hours: z
      .array(hoursSchema.extend({ weekday: z.int().min(0).max(6) }))
      .max(MAX_HOURS),
  })
  .superRefine(({ hours }, ctx) => {
    for (const [index, row] of hours.entries()) {
      const report = (field: string, message: string) =>
        ctx.addIssue({
          code: "custom",
          path: ["hours", index, field],
          message,
        });
      if (!isForward(row)) report("endTime", "ORDER");
      // The same hours can be for video and in a clinic. Nobody is in two clinics at once.
      const isTaken = hours
        .slice(0, index)
        .some(
          (other) =>
            other.weekday === row.weekday &&
            (other.branchId === null) === (row.branchId === null) &&
            other.startTime < toEnd(row.endTime) &&
            row.startTime < toEnd(other.endTime),
        );
      if (isTaken) report("startTime", "OVERLAP");
    }
  });
export type WorkingHours = z.infer<typeof workingHoursSchema>;

/** What the form holds: a list to choose from only has texts. */
const chosenNumber = z.string().min(1).transform(Number);
export const workingHoursFormSchema = z
  .object({
    slotMinutes: chosenNumber,
    bufferMinutes: chosenNumber,
    hours: z.array(hoursSchema.extend({ weekday: chosenNumber })),
  })
  .pipe(workingHoursSchema);

const FURTHEST_DAYS = 366;
/** From today, in Cairo. */
const dateSchema = z.iso.date().refine((date) => {
  const now = new Date();
  return (
    date >= toCairo(now).date &&
    date <= toCairo(daysAfter(now, FURTHEST_DAYS)).date
  );
});
const reason = optionalText(200);

export const daysOffSchema = z
  .object({
    type: z.literal("TIME_OFF"),
    /** Both days are off too. */
    from: dateSchema,
    to: dateSchema,
    reason,
  })
  .refine(({ from, to }) => from <= to, { path: ["to"] });
export const extraHoursSchema = hoursSchema
  .extend({ type: z.literal("EXTRA_HOURS"), date: dateSchema, reason })
  .refine(isForward, { path: ["endTime"] });
export const scheduleExceptionSchema = z.union([
  daysOffSchema,
  extraHoursSchema,
]);
export type ScheduleException = z.infer<typeof scheduleExceptionSchema>;

export const exceptionIdSchema = z.object({ exceptionId: z.uuid() });

/** The date and time when hours end. Midnight is the start of the next day. */
export const getEnd = (date: string, endTime: string) =>
  endTime === MIDNIGHT
    ? ([nextDate(date), MIDNIGHT] as const)
    : ([date, endTime] as const);
