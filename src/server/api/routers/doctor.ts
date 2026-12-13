import "server-only";

import { z } from "zod";

import { clinicDetailsSchema } from "~/schemas/auth";
import {
  doctorFeesSchema,
  doctorProfileSchema,
  exceptionIdSchema,
  scheduleExceptionSchema,
  workingHoursSchema,
} from "~/schemas/doctor";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { countSharing } from "~/server/services/doctor-patients";
import {
  getDoctorProfile,
  registerOwnClinic,
  setAutoConfirm,
  updateDoctorFees,
  updateDoctorProfile,
} from "~/server/services/doctor-profile";
import {
  addScheduleException,
  getDoctorSchedule,
  removeScheduleException,
  setWorkingHours,
} from "~/server/services/doctor-schedule";

const profileProcedure = roleProcedure(["DOCTOR"]).use(
  requirePermission("doctor-profile:manage"),
);

/** What doctors say about themselves, and when they work. */
export const doctorRouter = createTRPCRouter({
  profile: profileProcedure.query(({ ctx }) => getDoctorProfile(ctx.actor)),
  updateProfile: profileProcedure
    .input(doctorProfileSchema)
    .mutation(({ ctx, input }) => updateDoctorProfile(ctx.actor, input)),
  updateFees: profileProcedure
    .input(doctorFeesSchema)
    .mutation(({ ctx, input }) => updateDoctorFees(ctx.actor, input)),
  setAutoConfirm: profileProcedure
    .input(z.object({ isOn: z.boolean() }))
    .mutation(({ ctx, input }) => setAutoConfirm(ctx.actor, input.isOn)),
  registerClinic: profileProcedure
    .input(clinicDetailsSchema)
    .mutation(({ ctx, input }) => registerOwnClinic(ctx.actor, input)),
  /** How many patients share records with the doctor. */
  sharing: roleProcedure(["DOCTOR"])
    .use(requirePermission("consents:request"))
    .query(({ ctx }) => countSharing(ctx.actor)),
  schedule: profileProcedure.query(({ ctx }) => getDoctorSchedule(ctx.actor)),
  setWorkingHours: profileProcedure
    .input(workingHoursSchema)
    .mutation(({ ctx, input }) => setWorkingHours(ctx.actor, input)),
  addException: profileProcedure
    .input(scheduleExceptionSchema)
    .mutation(({ ctx, input }) => addScheduleException(ctx.actor, input)),
  removeException: profileProcedure
    .input(exceptionIdSchema)
    .mutation(({ ctx, input }) =>
      removeScheduleException(ctx.actor, input.exceptionId),
    ),
});
