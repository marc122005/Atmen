import "server-only";

import {
  type NotificationPreference,
  OPTIONAL_NOTIFICATIONS,
  type OptionalNotification,
} from "~/schemas/notification";
import { db } from "~/server/db";
import { NotificationChannel } from "../../../generated/prisma/enums";

const CHANNELS = Object.values(NotificationChannel);

/** Which notifications someone wants. One counts as off when it is off on every channel. */
export async function getNotificationPreferences(userId: string) {
  const off = await db.notificationPreference.groupBy({
    by: ["type"],
    where: { userId, enabled: false },
    _count: true,
  });
  return Object.fromEntries(
    OPTIONAL_NOTIFICATIONS.map((type) => [
      type,
      off.find((row) => row.type === type)?._count !== CHANNELS.length,
    ]),
  ) as Record<OptionalNotification, boolean>;
}

/** Turns one kind of notification on or off, on every channel. */
export async function setNotificationPreference(
  userId: string,
  { type, enabled }: NotificationPreference,
) {
  await db.$transaction(
    CHANNELS.map((channel) =>
      db.notificationPreference.upsert({
        where: { userId_type_channel: { userId, type, channel } },
        create: { userId, type, channel, enabled },
        update: { enabled },
        select: { userId: true },
      }),
    ),
  );
}
