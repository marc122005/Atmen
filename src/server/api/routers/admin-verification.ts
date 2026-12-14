import "server-only";

import {
  reviewSchema,
  verificationIdSchema,
  verificationsSchema,
} from "~/schemas/admin-verification";
import {
  adminProcedure,
  createTRPCRouter,
  requirePermission,
} from "~/server/api/trpc";
import {
  countWaiting,
  getLicenseUrl,
  getVerification,
  listVerifications,
  reviewVerification,
} from "~/server/services/admin-verifications";

const reviewProcedure = adminProcedure.use(
  requirePermission("licenses:review"),
);

/** Licenses of doctors and clinics, before they can see patients (AUTH-03). */
export const adminVerificationRouter = createTRPCRouter({
  countWaiting: reviewProcedure.query(() => countWaiting()),
  list: reviewProcedure
    .input(verificationsSchema)
    .query(({ input }) => listVerifications(input)),
  get: reviewProcedure
    .input(verificationIdSchema)
    .query(({ input }) => getVerification(input.requestId)),
  // A mutation: each link is logged, so it isn't asked for again by itself.
  openLicense: reviewProcedure
    .input(verificationIdSchema)
    .mutation(({ ctx, input }) => getLicenseUrl(ctx.actor, input.requestId)),
  review: reviewProcedure
    .input(reviewSchema)
    .mutation(({ ctx, input }) => reviewVerification(ctx.actor, input)),
});
