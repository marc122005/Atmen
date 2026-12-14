import "server-only";

import { z } from "zod";

import { passwordSchema } from "~/schemas/auth";
import { localeSchema } from "~/schemas/locale";
import { updateProfileSchema } from "~/schemas/patient";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import { closeOwnAccount } from "~/server/services/close-account";
import { exportEverything } from "~/server/services/data-export";
import { getPatientHome } from "~/server/services/patient-home";
import { getProfile, updateProfile } from "~/server/services/patient-profile";

const profileProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("profile:manage"),
);

export const patientRouter = createTRPCRouter({
  home: roleProcedure(["PATIENT"])
    .use(requirePermission("records:view"))
    .query(({ ctx }) => getPatientHome(ctx.actor)),
  /** A mutation, because each export is written in the audit log. */
  exportData: roleProcedure(["PATIENT"])
    .use(requirePermission("records:export"))
    .input(z.object({ locale: localeSchema }))
    .mutation(({ ctx, input }) => exportEverything(ctx.actor, input.locale)),
  closeAccount: profileProcedure
    .input(passwordSchema)
    .mutation(({ ctx, input }) =>
      closeOwnAccount(ctx.actor, input.password, ctx.headers),
    ),
  profile: createTRPCRouter({
    get: profileProcedure
      .input(z.void())
      .query(({ ctx }) => getProfile(ctx.actor)),
    update: profileProcedure
      .input(updateProfileSchema)
      .mutation(({ ctx, input }) => updateProfile(ctx.actor, input)),
  }),
});
