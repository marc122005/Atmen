import "server-only";

import { createTranslator } from "next-intl";

import { formatDateTime } from "~/lib/format";
import type { Transaction } from "~/server/lib/audit";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };

export type VisitEvent = keyof typeof en.notifications.visit;

/**
 * Tells someone in the app what happened to a visit, unless they turned that off. No names and no reason
 * for the visit: notifications show up on locked phones (PRIV-04).
 */
export async function notifyAboutVisit(
  tx: Transaction,
  {
    userId,
    event,
    appointmentId,
    startsAt,
  }: {
    userId: string;
    event: VisitEvent;
    appointmentId: string;
    startsAt: Date;
  },
) {
  const to = { userId, type: "APPOINTMENT", channel: "IN_APP" } as const;
  const [user, preference] = await Promise.all([
    tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { locale: true },
    }),
    tx.notificationPreference.findUnique({
      where: { userId_type_channel: to },
      select: { enabled: true },
    }),
  ]);
  if (preference?.enabled === false) return;
  const t = createTranslator({
    locale: user.locale,
    messages: MESSAGES[user.locale],
    namespace: "notifications.visit",
  });
  await tx.notification.create({
    data: {
      ...to,
      status: "SENT",
      sentAt: new Date(),
      title: t(`${event}.title`),
      body: t(`${event}.body`, { when: formatDateTime(startsAt, user.locale) }),
      data: { appointmentId },
    },
    select: { id: true },
  });
}
