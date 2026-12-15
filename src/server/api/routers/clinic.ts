import "server-only";

import {
  autoConfirmSchema,
  clinicContactSchema,
  openingHoursSchema,
  saveBranchSchema,
  saveRoomSchema,
  saveServiceSchema,
} from "~/schemas/clinic";
import {
  clinicProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  getClinicSettings,
  saveBranch,
  saveRoom,
  saveService,
  setClinicAutoConfirm,
  setOpeningHours,
  updateClinicContact,
} from "~/server/services/clinic-settings";

const manageProcedure = clinicProcedure.use(requirePermission("clinic:manage"));

/** The clinic chosen in the session, for its owner. */
export const clinicRouter = createTRPCRouter({
  settings: manageProcedure.query(({ ctx }) => getClinicSettings(ctx)),
  updateContact: manageProcedure
    .input(clinicContactSchema)
    .mutation(({ ctx, input }) => updateClinicContact(ctx, input)),
  setAutoConfirm: manageProcedure
    .input(autoConfirmSchema)
    .mutation(({ ctx, input }) => setClinicAutoConfirm(ctx, input.isOn)),
  saveBranch: manageProcedure
    .input(saveBranchSchema)
    .mutation(({ ctx, input }) => saveBranch(ctx, input)),
  setOpeningHours: manageProcedure
    .input(openingHoursSchema)
    .mutation(({ ctx, input }) =>
      setOpeningHours(ctx, input.branchId, input.days),
    ),
  saveRoom: manageProcedure
    .input(saveRoomSchema)
    .mutation(({ ctx, input }) => saveRoom(ctx, input)),
  saveService: manageProcedure
    .input(saveServiceSchema)
    .mutation(({ ctx, input }) => saveService(ctx, input)),
});
