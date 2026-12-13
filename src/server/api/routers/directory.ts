import "server-only";

import { doctorSlotsSchema, searchDoctorsSchema } from "~/schemas/directory";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { listSlots } from "~/server/services/availability";
import { searchDoctors } from "~/server/services/doctor-directory";

/** For everyone, also without an account. */
export const directoryRouter = createTRPCRouter({
  search: publicProcedure
    .input(searchDoctorsSchema)
    .query(({ input }) => searchDoctors(input)),
  /** The free times of one doctor, a few days at a time. */
  slots: publicProcedure
    .input(doctorSlotsSchema)
    .query(({ input }) => listSlots(input)),
});
