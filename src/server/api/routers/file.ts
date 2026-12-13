import "server-only";

import { getIP } from "better-auth/api";

import {
  confirmUploadSchema,
  fileIdSchema,
  licenseUploadSchema,
  uploadSchema,
} from "~/schemas/file";
import {
  createTRPCRouter,
  publicProcedure,
  roleProcedure,
} from "~/server/api/trpc";
import { auth } from "~/server/auth";
import {
  confirmLicenseUpload,
  confirmUpload,
  getLicenseUploadUrl,
  getUploadUrl,
  getViewUrl,
} from "~/server/services/file";
import { UserRole } from "../../../../generated/prisma/enums";

/** Any role, but only once the account is approved and protected. */
const approvedProcedure = roleProcedure(Object.values(UserRole));

export const fileRouter = createTRPCRouter({
  getUploadUrl: approvedProcedure
    .input(uploadSchema)
    .mutation(({ ctx, input }) => getUploadUrl(ctx.actor, input)),
  confirmUpload: approvedProcedure
    .input(confirmUploadSchema)
    .mutation(({ ctx, input }) => confirmUpload(ctx.actor, input)),
  /** A mutation, because each link is written in the audit log. */
  getViewUrl: approvedProcedure
    .input(fileIdSchema)
    .mutation(({ ctx, input }) => getViewUrl(ctx.actor, input.fileId)),

  // The sign-up form: these people have no account yet.
  getLicenseUploadUrl: publicProcedure
    .input(licenseUploadSchema)
    .mutation(({ ctx }) =>
      getLicenseUploadUrl(getIP(ctx.headers, auth.options)),
    ),
  confirmLicenseUpload: publicProcedure
    .input(confirmUploadSchema)
    .mutation(({ input }) => confirmLicenseUpload(input)),
});
