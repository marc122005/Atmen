import "server-only";

import type { Transaction } from "~/server/lib/audit";
import {
  type NotificationEvent,
  notify,
} from "~/server/services/notifications";

export type VisitEvent = NotificationEvent extends infer Event
  ? Event extends `visit.${infer Name}`
    ? Name
    : never
  : never;

/**
 * Tells someone in the app what happened to a visit. No names and no reason for the visit: notifications
 * show up on locked phones (PRIV-04).
 */
export const notifyAboutVisit = (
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
) =>
  notify(tx, {
    userId,
    event: `visit.${event}`,
    values: { when: startsAt },
    data: { appointmentId },
  });
