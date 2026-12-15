import "server-only";

import type { Transaction } from "~/server/lib/audit";
import { can, ROLE_IN_CLINIC } from "~/server/lib/permissions";
import {
  type NotificationEvent,
  notify,
} from "~/server/services/notifications";
import { ClinicMemberRole } from "../../../generated/prisma/enums";

export type VisitEvent = NotificationEvent extends infer Event
  ? Event extends `visit.${infer Name}`
    ? Name
    : never
  : never;

export type ClinicVisitEvent = NotificationEvent extends infer Event
  ? Event extends `clinicVisit.${infer Name}`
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

/** The same for everyone who plans the visits of a clinic: its owner and staff, not its doctors. */
export async function notifyClinicAboutVisit(
  tx: Transaction,
  {
    clinicId,
    event,
    appointmentId,
    startsAt,
  }: {
    clinicId: string;
    event: ClinicVisitEvent;
    appointmentId: string;
    startsAt: Date;
  },
) {
  const members = await tx.clinicMember.findMany({
    where: {
      clinicId,
      status: "ACTIVE",
      memberRole: {
        in: Object.values(ClinicMemberRole).filter((role) =>
          can(ROLE_IN_CLINIC[role], "clinic-bookings:manage"),
        ),
      },
    },
    orderBy: { id: "asc" },
    select: { userId: true },
  });
  for (const { userId } of members)
    await notify(tx, {
      userId,
      event: `clinicVisit.${event}`,
      values: { when: startsAt },
      data: { appointmentId },
    });
}
