import "server-only";

import { z } from "zod";

import { emergencyCardSchema } from "~/schemas/emergency-card";
import { localeSchema } from "~/schemas/locale";
import {
  createTRPCRouter,
  requirePermission,
  roleProcedure,
} from "~/server/api/trpc";
import {
  getOwnCard,
  getWalletCard,
  saveOwnCard,
  startPrinting,
} from "~/server/services/emergency-card";

const patientProcedure = roleProcedure(["PATIENT"]).use(
  requirePermission("emergency-card:manage"),
);

export const emergencyCardRouter = createTRPCRouter({
  /** Each time is written in the audit log. */
  get: patientProcedure.query(({ ctx }) => getOwnCard(ctx.actor)),
  save: patientProcedure
    .input(emergencyCardSchema)
    .mutation(({ ctx, input }) => saveOwnCard(ctx.actor, input)),
  print: patientProcedure.mutation(({ ctx }) => startPrinting(ctx.actor)),
  wallet: patientProcedure
    .input(z.object({ locale: localeSchema }))
    .mutation(({ ctx, input }) => getWalletCard(ctx.actor, input.locale)),
});
