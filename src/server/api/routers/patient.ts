import "server-only";

import { z } from "zod";

import { updateProfileSchema } from "~/schemas/patient";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { getPatientHome } from "~/server/services/patient-home";
import { getProfile, updateProfile } from "~/server/services/patient-profile";

const profileProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("profile:manage"),
);

export const patientRouter = createTRPCRouter({
  home: roleProcedure(["PATIENT"])
    .use(requirePermission("records:view"))
    .query(({ ctx }) => getPatientHome(ctx.actor)),
  profile: createTRPCRouter({
    get: profileProcedure
      .input(z.void())
      .query(({ ctx }) => getProfile(ctx.actor)),
    update: profileProcedure
      .input(updateProfileSchema)
      .mutation(({ ctx, input }) => updateProfile(ctx.actor, input)),
  }),
});
