import "server-only";

import {
  experimental_standaloneMiddleware as standaloneMiddleware,
  initTRPC,
  TRPCError,
} from "@trpc/server";
import { getIP } from "better-auth/api";
import superjson from "superjson";
import { z, ZodError } from "zod";

import { isBlocked } from "~/lib/account-status";
import { auth } from "~/server/auth";
import { db } from "~/server/db";
import type { Actor } from "~/server/lib/audit";
import { createClinicDb } from "~/server/lib/clinic-db";
import { getPublicMessage, mapError } from "~/server/lib/map-error";
import {
  type Action,
  can,
  needsTwoFactor,
  ROLE_IN_CLINIC,
} from "~/server/lib/permissions";
import { BACKGROUND_HEADER } from "~/trpc/background";
import type { UserRole } from "../../../generated/prisma/enums";

/**
 * Context available to every procedure. Shared by the HTTP handler and the RSC caller.
 * Reading the session also extends it, so the cookies that come back go on the response. Not when a page
 * asks by itself: then nobody is there (AUTH-05).
 */
export const createTRPCContext = async ({
  headers,
  resHeaders,
}: {
  headers: Headers;
  resHeaders?: Headers;
}) => {
  const session = await auth.api.getSession({
    headers,
    returnHeaders: true,
    query: { disableRefresh: headers.has(BACKGROUND_HEADER) },
  });
  for (const cookie of session.headers?.getSetCookie() ?? [])
    resHeaders?.append("Set-Cookie", cookie);
  return { db, headers, session: session.response };
};

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      message: getPublicMessage(error),
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? z.flattenError(error.cause) : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const createTRPCRouter = t.router;

// The procedures below are the only ones allowed (API-02). Who is asking always comes from the
// session: an input never has a field called userId, clinicId or role (API-03).

/** For public pages only. */
export const publicProcedure = t.procedure.use(async ({ next }) => {
  const result = await next();
  if (!result.ok) throw mapError(result.error);
  return result;
});

/** Anyone signed in, even a doctor or clinic that is still waiting for approval. */
export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  const { session } = ctx;
  // Suspending someone already signs them out. This is in case that ever fails.
  if (!session || isBlocked(session.user.status))
    throw new TRPCError({ code: "UNAUTHORIZED" });
  const { id, role } = session.user;
  return next({
    ctx: {
      session,
      userId: id,
      role,
      /** For services and the audit log. */
      actor: {
        actorUserId: id,
        actorRole: role,
        ip: getIP(ctx.headers, auth.options),
        userAgent: ctx.headers.get("user-agent"),
      } satisfies Actor,
    },
  });
});

/** Only these roles, and only after an admin has approved the account (AUTH-03). */
export const roleProcedure = (roles: readonly UserRole[]) =>
  protectedProcedure.use(({ ctx, next }) => {
    const { status, twoFactorEnabled } = ctx.session.user;
    if (
      !roles.includes(ctx.role) ||
      status !== "APPROVED" ||
      (needsTwoFactor(ctx.role) && !twoFactorEnabled)
    )
      throw new TRPCError({ code: "FORBIDDEN" });
    return next();
  });

/**
 * A member of the clinic chosen in the session (AUTHZ-05). `ctx.clinicDb` only sees that clinic, and
 * `ctx.role` becomes the person's role inside it.
 */
export const clinicProcedure = roleProcedure([
  "DOCTOR",
  "CLINIC_OWNER",
  "CLINIC_STAFF",
]).use(async ({ ctx, next }) => {
  const clinicId = ctx.session.session.activeClinicId;
  // Read every time, so removing someone works at once.
  const member =
    clinicId &&
    (await ctx.db.clinicMember.findFirst({
      where: {
        clinicId,
        userId: ctx.userId,
        status: "ACTIVE",
        clinic: { verificationStatus: "APPROVED" },
      },
      select: { memberRole: true },
    }));
  if (!member) throw new TRPCError({ code: "FORBIDDEN" });
  return next({
    ctx: {
      clinicId,
      clinicDb: createClinicDb(clinicId),
      role: ROLE_IN_CLINIC[member.memberRole],
    },
  });
});

/** Admins. Like everyone but patients, they need two-factor sign-in (AUTH-04). */
export const adminProcedure = roleProcedure(["ADMIN"]);

/** Narrows a procedure to one action: `clinicProcedure.use(requirePermission("members:manage"))`. */
export const requirePermission = (action: Action) =>
  standaloneMiddleware<{ ctx: { role: UserRole } }>().create(
    ({ ctx, next }) => {
      if (!can(ctx.role, action)) throw new TRPCError({ code: "FORBIDDEN" });
      return next();
    },
  );
