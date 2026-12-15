import { beforeEach, expect, it, vi } from "vitest";

import { minutesAfter } from "~/lib/time";
import { db } from "~/server/db";
import { writeAudit } from "~/server/lib/audit";
import { clearAttempts, takeAttempt } from "~/server/lib/ratelimit";
import { getOverview, getSecurity } from "~/server/services/admin-overview";
import {
  assertBookingsOpen,
  getPlatformSettings,
  savePlatformSettings,
} from "~/server/services/platform-settings";
import { findSignUpProblem } from "~/server/services/sign-up";
import { setupTestDatabase } from "~/server/test/database";

vi.mock("next/server", () => ({ after: vi.fn() }));

setupTestDatabase();

let adminId: string;

const createUser = (
  name: string,
  role: "ADMIN" | "PATIENT" | "DOCTOR",
  twoFactorEnabled = false,
) =>
  db.user.create({
    data: {
      name,
      role,
      twoFactorEnabled,
      email: `${name}@example.test`,
      status: "APPROVED",
    },
  });

beforeEach(async () => {
  clearAttempts();
  adminId = (await createUser("boss", "ADMIN", true)).id;
});

const asAdmin = () =>
  ({
    actorUserId: adminId,
    actorRole: "ADMIN",
    ip: null,
    userAgent: null,
  }) as const;

const addSession = (userId: string, minutes: number) =>
  db.session.create({
    data: {
      userId,
      token: crypto.randomUUID(),
      expiresAt: minutesAfter(new Date(), minutes),
    },
  });

it("counts what is in the database", async () => {
  expect(await getOverview()).toMatchObject({
    patients: 0,
    sessions: 0,
    admins: 1,
  });
  const salma = await createUser("salma", "PATIENT");
  const old = await createUser("old", "PATIENT");
  await db.user.update({
    where: { id: old.id },
    data: { createdAt: new Date("2026-01-05") },
  });
  await createUser("sherif", "DOCTOR");
  await addSession(salma.id, 5);
  await addSession(salma.id, -5);
  expect(await getOverview()).toMatchObject({
    patients: 2,
    newPatients: 1,
    doctors: 1,
    sessions: 1,
    incidents: 0,
  });
});

it("shows how well accounts are protected", async () => {
  await createUser("sherif", "DOCTOR", true);
  await createUser("amr", "DOCTOR");
  await addSession(adminId, 5);
  await writeAudit({
    actorUserId: null,
    actorRole: null,
    ip: null,
    userAgent: null,
    action: "LOGIN_FAILED",
    resourceType: "session",
  });
  for (let count = 0; count < 7; count++)
    await takeAttempt("sign-in", ["someone@example.test"]);
  const security = await getSecurity();
  expect(security).toMatchObject({
    keyVersion: "v1",
    failedSignIns: 1,
    // Five are allowed.
    blockedAttempts: 2,
    adminSessions: [{ accountId: adminId, name: "boss" }],
  });
  expect(security.twoStep).toContainEqual({ role: "DOCTOR", on: 1, all: 2 });
});

it("saves settings that take effect at once", async () => {
  const patient = {
    accountType: "PATIENT",
    email: "new@example.test",
  } as Parameters<typeof findSignUpProblem>[0];
  expect(await getPlatformSettings()).toEqual({
    patientSignUp: true,
    bookingsPaused: false,
  });
  await assertBookingsOpen();
  expect(await findSignUpProblem(patient)).toBeNull();

  await savePlatformSettings(asAdmin(), {
    patientSignUp: false,
    bookingsPaused: true,
  });
  await expect(assertBookingsOpen()).rejects.toMatchObject({
    message: "BOOKINGS_PAUSED",
  });
  expect(await findSignUpProblem(patient)).toBe("SIGN_UP_CLOSED");
  expect(await db.auditLog.findMany()).toMatchObject([
    { action: "SETTINGS_CHANGED", actorUserId: adminId },
  ]);
  expect(
    await db.systemSetting.count({ where: { updatedById: adminId } }),
  ).toBe(2);
});
