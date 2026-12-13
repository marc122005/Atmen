import "server-only";

import { searchDoctorsSchema } from "~/schemas/directory";
import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { searchDoctors } from "~/server/services/doctor-directory";

/** For everyone, also without an account. */
export const directoryRouter = createTRPCRouter({
  search: publicProcedure
    .input(searchDoctorsSchema)
    .query(({ input }) => searchDoctors(input)),
});
