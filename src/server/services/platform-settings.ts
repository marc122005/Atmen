import "server-only";

import { TRPCError } from "@trpc/server";

import {
  DEFAULT_SETTINGS,
  type PlatformSettings,
  platformSettingsSchema,
} from "~/schemas/platform-settings";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";

const KEYS = platformSettingsSchema.keyof().options;

/** One row for each setting (system_settings). */
export async function getPlatformSettings(): Promise<PlatformSettings> {
  const rows = await db.systemSetting.findMany({
    where: { key: { in: KEYS } },
    select: { key: true, value: true },
  });
  return platformSettingsSchema.parse({
    ...DEFAULT_SETTINGS,
    ...Object.fromEntries(rows.map(({ key, value }) => [key, value])),
  });
}

export async function savePlatformSettings(
  actor: Actor,
  settings: PlatformSettings,
) {
  await db.$transaction(async (tx) => {
    for (const key of KEYS) {
      const data = { value: settings[key], updatedById: actor.actorUserId };
      await tx.systemSetting.upsert({
        where: { key },
        create: { key, ...data },
        update: data,
        select: { key: true },
      });
    }
    await writeAudit(
      {
        ...actor,
        action: "SETTINGS_CHANGED",
        resourceType: "system_settings",
      },
      tx,
    );
  });
}

/** Throws while bookings are paused. */
export async function assertBookingsOpen() {
  const { bookingsPaused } = await getPlatformSettings();
  if (bookingsPaused)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "BOOKINGS_PAUSED",
    });
}
