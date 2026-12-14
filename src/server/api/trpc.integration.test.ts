import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import superjson from "superjson";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { db } from "~/server/db";
import { needsTwoFactor } from "~/server/lib/permissions";
import { clearAttempts } from "~/server/lib/ratelimit";
import {
  catchEmails,
  createBrowser,
  getHeaders,
  signUpBody,
} from "~/server/test/auth-client";
import { createTestClinic } from "~/server/test/clinics";
import { setupTestDatabase } from "~/server/test/database";
import { BACKGROUND_HEADER } from "~/trpc/background";
import type { AccountStatus, UserRole } from "../../../generated/prisma/enums";
import {
  adminProcedure,
  clinicProcedure,
  createCallerFactory,
  createTRPCContext,
  createTRPCRouter,
  protectedProcedure,
  publicProcedure,
  requirePermission,
  roleProcedure,
} from "./trpc";

vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

const PASSWORD = "correct horse";
beforeEach(() => {
  clearAttempts();
  catchEmails();
});
afterEach(() => vi.unstubAllGlobals());

const router = createTRPCRouter({
  public: publicProcedure.query(() => "ok"),
  protected: protectedProcedure.query(({ ctx }) => ctx.userId),
  doctor: roleProcedure(["DOCTOR"]).query(({ ctx }) => ctx.role),
  admin: adminProcedure.query(() => "ok"),
  clinicRole: clinicProcedure.query(({ ctx }) => ctx.role),
  manageMembers: clinicProcedure
    .use(requirePermission("members:manage"))
    .query(() => "ok"),
  tasks: clinicProcedure.query(({ ctx }) =>
    ctx.clinicDb.clinicTask.findMany({ select: { title: true } }),
  ),
  renameTask: clinicProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(({ ctx, input }) =>
      ctx.clinicDb.clinicTask.update({
        where: input,
        data: { title: "Changed" },
        select: { id: true },
      }),
    ),
  moveTask: clinicProcedure
    .input(z.object({ id: z.uuid(), branchId: z.uuid() }))
    .mutation(({ ctx, input: { id, branchId } }) =>
      ctx.clinicDb.clinicTask.update({
        where: { id },
        data: { branchId },
        select: { id: true },
      }),
    ),
  broken: publicProcedure.query(({ ctx }) =>
    ctx.db.$queryRawUnsafe("SELECT secret_column FROM users"),
  ),
});
const createCaller = createCallerFactory(router);

type Browser = ReturnType<typeof createBrowser>;

const callAs = async (browser: Browser) =>
  createCaller(await createTRPCContext({ headers: getHeaders(browser) }));

/** Signs up with a real password, then changes the account like an admin would. */
async function signUp(
  data: { role?: UserRole; status?: AccountStatus },
  { twoFactorEnabled = needsTwoFactor(data.role ?? "PATIENT") } = {},
) {
  const email = "user@example.test";
  const browser = createBrowser();
  await browser.post(
    "/sign-up/email",
    signUpBody({ email, password: PASSWORD }),
  );
  const user = await db.user.update({
    where: { email },
    data: { emailVerified: true, ...data },
  });
  await browser.post("/sign-in/email", { email, password: PASSWORD });
  await db.user.update({ where: { email }, data: { twoFactorEnabled } });
  return { browser, userId: user.id, caller: await callAs(browser) };
}

const FORBIDDEN = { code: "FORBIDDEN" };

describe("publicProcedure and protectedProcedure", () => {
  it("needs a session only for the second", async () => {
    const guest = await callAs(createBrowser());
    expect(await guest.public()).toBe("ok");
    await expect(guest.protected()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    const { caller, userId } = await signUp({});
    expect(await caller.protected()).toBe(userId);
  });

  it.each(["SUSPENDED", "CLOSED"] as const)(
    "refuses a %s account that still has a session",
    async (status) => {
      const { browser, userId } = await signUp({});
      await db.user.update({
        where: { id: userId },
        data: { status },
      });
      await expect((await callAs(browser)).protected()).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    },
  );
});

describe("roleProcedure", () => {
  it("refuses other roles", async () => {
    const { caller } = await signUp({ role: "PATIENT" });
    await expect(caller.doctor()).rejects.toMatchObject(FORBIDDEN);
    await expect(caller.admin()).rejects.toMatchObject(FORBIDDEN);
    await expect(caller.tasks()).rejects.toMatchObject(FORBIDDEN);
  });

  it.each(["PENDING", "REJECTED"] as const)(
    "refuses a doctor who is %s (AUTH-03)",
    async (status) => {
      const { caller, userId } = await signUp({ role: "DOCTOR", status });
      await expect(caller.doctor()).rejects.toMatchObject(FORBIDDEN);
      // But they can still sign in, for example to send their license.
      expect(await caller.protected()).toBe(userId);
    },
  );

  it("lets an approved doctor in", async () => {
    const { caller } = await signUp({ role: "DOCTOR", status: "APPROVED" });
    expect(await caller.doctor()).toBe("DOCTOR");
  });

  it.each([
    ["DOCTOR", "doctor"],
    ["ADMIN", "admin"],
  ] as const)(
    "needs two-factor sign-in from a %s (AUTH-04)",
    async (role, procedure) => {
      const { browser, userId, caller } = await signUp(
        { role, status: "APPROVED" },
        { twoFactorEnabled: false },
      );
      await expect(caller[procedure]()).rejects.toMatchObject(FORBIDDEN);
      await db.user.update({
        where: { id: userId },
        data: { twoFactorEnabled: true },
      });
      await expect((await callAs(browser))[procedure]()).resolves.toBeTruthy();
    },
  );
});

describe("clinicProcedure", () => {
  let a: Awaited<ReturnType<typeof createTestClinic>>;
  let b: typeof a;
  let browser: Browser;
  let userId: string;

  beforeEach(async () => {
    a = await createTestClinic("a");
    b = await createTestClinic("b");
    ({ browser, userId } = await signUp({
      role: "DOCTOR",
      status: "APPROVED",
    }));
  });

  const join = (clinicId: string) =>
    db.clinicMember.create({
      data: { clinicId, userId, memberRole: "DOCTOR", status: "ACTIVE" },
    });
  const choose = (activeClinicId: string) =>
    db.session.updateMany({ where: { userId }, data: { activeClinicId } });

  it("never shows clinic B to clinic A (AUTHZ-05, AUTHZ-06)", async () => {
    await join(a.clinicId);
    await choose(a.clinicId);
    const caller = await callAs(browser);
    expect(await caller.tasks()).toEqual([{ title: "Task a" }]);
    expect(await caller.renameTask({ id: a.taskId })).toEqual({ id: a.taskId });

    // Looks the same as a row that doesn't exist (API-05).
    const foreign = [
      () => caller.renameTask({ id: b.taskId }),
      () => caller.moveTask({ id: a.taskId, branchId: b.branchId }),
      () => caller.renameTask({ id: crypto.randomUUID() }),
    ];
    for (const call of foreign)
      await expect(call()).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "NOT_FOUND",
      });
  });

  it("shows the chosen one of someone's clinics", async () => {
    await join(a.clinicId);
    await join(b.clinicId);
    await choose(b.clinicId);
    expect(await (await callAs(browser)).tasks()).toEqual([
      { title: "Task b" },
    ]);
  });

  it("refuses without a clinic, or one they are not in now", async () => {
    const isRefused = async () =>
      expect((await callAs(browser)).tasks()).rejects.toMatchObject(FORBIDDEN);
    const { id } = await join(a.clinicId);
    await isRefused();
    await choose(b.clinicId);
    await isRefused();

    await choose(a.clinicId);
    expect(await (await callAs(browser)).tasks()).toHaveLength(1);
    for (const status of ["INVITED", "REMOVED"] as const) {
      await db.clinicMember.update({ where: { id }, data: { status } });
      await isRefused();
    }
    await db.clinicMember.update({ where: { id }, data: { status: "ACTIVE" } });
    await db.clinic.update({
      where: { id: a.clinicId },
      data: { verificationStatus: "REVOKED" },
    });
    await isRefused();
  });

  it("goes by the person's role in the clinic, not their account", async () => {
    const { id } = await join(a.clinicId);
    await choose(a.clinicId);
    const caller = await callAs(browser);
    expect(await caller.clinicRole()).toBe("DOCTOR");
    await expect(caller.manageMembers()).rejects.toMatchObject(FORBIDDEN);

    // A doctor with a private clinic is its owner.
    await db.clinicMember.update({
      where: { id },
      data: { memberRole: "OWNER" },
    });
    expect(await caller.clinicRole()).toBe("CLINIC_OWNER");
    expect(await caller.manageMembers()).toBe("ok");
  });
});

describe("over HTTP", () => {
  const request = (path: string, browser = createBrowser()) =>
    fetchRequestHandler({
      endpoint: "/api/trpc",
      req: new Request(`http://localhost/api/trpc/${path}`, {
        headers: getHeaders(browser),
      }),
      router,
      createContext: ({ resHeaders }) =>
        createTRPCContext({ headers: getHeaders(browser), resHeaders }),
    });

  it("never tells the user what went wrong inside (API-04)", async () => {
    const response = await request("broken");
    expect(response.status).toBe(500);
    const { error } = (await response.json()) as {
      error: { json: { message: string; data: { stack?: string } } };
    };
    expect(error.json.message).toBe("INTERNAL_SERVER_ERROR");
    // tRPC adds the stack itself, but not in production.
    delete error.json.data.stack;
    expect(JSON.stringify(error)).not.toMatch(/secret_column|SELECT|users/);
  });

  it("keeps a doctor signed in while they work (AUTH-05)", async () => {
    const { browser, userId } = await signUp({ role: "DOCTOR" });
    const getExpiry = async () =>
      (await db.session.findFirstOrThrow({ where: { userId } })).expiresAt;
    await db.session.updateMany({
      data: { expiresAt: new Date(Date.now() + 60_000) },
    });
    // A page that asks by itself is no work.
    const { session } = await createTRPCContext({
      headers: new Headers([...getHeaders(browser), [BACKGROUND_HEADER, "1"]]),
    });
    expect(session?.user.id).toBe(userId);
    expect((await getExpiry()).getTime()).toBeLessThan(Date.now() + 61_000);
    const response = await request("protected", browser);
    expect(superjson.deserialize(await readResult(response))).toBe(userId);
    expect((await getExpiry()).getTime()).toBeGreaterThan(
      Date.now() + 29 * 60_000,
    );
  });

  it("renews the cookie of a patient who stays signed in", async () => {
    const { userId } = await signUp({});
    const browser = createBrowser();
    await browser.post("/sign-in/email", {
      email: "user@example.test",
      password: PASSWORD,
      rememberMe: true,
    });
    // Last used two hours ago.
    await db.session.updateMany({
      where: { userId },
      data: { expiresAt: new Date(Date.now() + (7 * 24 - 2) * 3_600_000) },
    });
    const response = await request("protected", browser);
    expect(response.headers.getSetCookie().join()).toContain("session_token=");
  });

  const readResult = async (response: Response) =>
    (
      (await response.json()) as {
        result: { data: Parameters<typeof superjson.deserialize>[0] };
      }
    ).result.data;
});
