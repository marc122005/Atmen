import "server-only";

import { platformSettingsSchema } from "~/schemas/platform-settings";
import {
  adminProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  getHealth,
  getOverview,
  getSecurity,
} from "~/server/services/admin-overview";
import {
  getPlatformSettings,
  savePlatformSettings,
} from "~/server/services/platform-settings";

const manageProcedure = adminProcedure.use(
  requirePermission("platform:manage"),
);

/** The platform as a whole. */
export const adminPlatformRouter = createTRPCRouter({
  overview: manageProcedure.query(() => getOverview()),
  health: manageProcedure.query(() => getHealth()),
  security: manageProcedure.query(() => getSecurity()),
  settings: manageProcedure.query(() => getPlatformSettings()),
  saveSettings: manageProcedure
    .input(platformSettingsSchema)
    .mutation(({ ctx, input }) => savePlatformSettings(ctx.actor, input)),
});
