import "server-only";

import { createTranslator } from "next-intl";

import type { Locale } from "~/i18n/config";
import { formatDateTime } from "~/lib/format";
import { PORTALS } from "~/lib/portals";
import { ROUTES } from "~/lib/routes";
import type { PageInput } from "~/schemas/api";
import { type MarkRead, OPTIONAL_NOTIFICATIONS } from "~/schemas/notification";
import { db } from "~/server/db";
import type { Transaction } from "~/server/lib/audit";
import { pageArgs, toPage } from "~/server/lib/pagination";
import type { NotificationType } from "../../../generated/prisma/enums";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

const MESSAGES = { ar, en };
const { patient, doctor, clinic, admin } = PORTALS;

/** Everything people are told about, and the page where they can do something with it. */
const EVENTS = {
  "visit.requested": { type: "APPOINTMENT", link: doctor.requests },
  "visit.booked": { type: "APPOINTMENT", link: doctor.schedule },
  "visit.moved": { type: "APPOINTMENT", link: doctor.schedule },
  "visit.cancelled": { type: "APPOINTMENT", link: doctor.schedule },
  "visit.confirmed": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.declined": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.proposed": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.movedUp": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.clinicBooked": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.clinicMoved": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.clinicCancelled": { type: "APPOINTMENT", link: ROUTES.visits },
  "visit.reminder": { type: "APPOINTMENT", link: ROUTES.visits },
  "clinicVisit.requested": {
    type: "APPOINTMENT",
    link: ROUTES.clinicRequests,
  },
  "clinicVisit.booked": { type: "APPOINTMENT", link: clinic.calendar },
  "clinicVisit.moved": { type: "APPOINTMENT", link: clinic.calendar },
  "clinicVisit.cancelled": { type: "APPOINTMENT", link: clinic.calendar },
  "access.requested": { type: "CONSENT", link: patient.access },
  "access.approved": { type: "CONSENT", link: doctor.patients },
  "access.revoked": { type: "CONSENT", link: doctor.patients },
  "access.ending": { type: "CONSENT", link: doctor.patients },
  "access.expired": { type: "CONSENT", link: doctor.patients },
  "breakGlass.patient": { type: "BREAK_GLASS", link: patient.access },
  "breakGlass.admin": { type: "BREAK_GLASS", link: admin.security },
  "license.approved": { type: "SYSTEM", link: ROUTES.start },
  "license.rejected": { type: "SYSTEM", link: ROUTES.start },
  "license.revoked": { type: "SYSTEM", link: ROUTES.start },
  clinicLink: { type: "SYSTEM", link: patient.access },
  familyInvitation: { type: "SYSTEM", link: patient.family },
  "invitation.received": { type: "SYSTEM", link: doctor.home },
  "invitation.doctorAccepted": { type: "SYSTEM", link: clinic.doctors },
  "invitation.doctorRejected": { type: "SYSTEM", link: clinic.doctors },
  "invitation.staffAccepted": { type: "SYSTEM", link: clinic.doctors },
  "invitation.staffRejected": { type: "SYSTEM", link: clinic.doctors },
} as const satisfies Record<string, { type: NotificationType; link: string }>;
export type NotificationEvent = keyof typeof EVENTS;

type Values = Record<string, string | number | Date>;

/** Times are written out in the language of whoever reads them. */
export function getNotificationText(
  locale: Locale,
  event: NotificationEvent,
  values: Values = {},
) {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "notifications",
  });
  const written = Object.fromEntries(
    Object.entries(values).map(([name, value]) => [
      name,
      value instanceof Date ? formatDateTime(value, locale) : value,
    ]),
  );
  return { title: t(`${event}.title`), body: t(`${event}.body`, written) };
}

/**
 * Tells someone in the app, unless they turned that kind off. Alerts about security and emergency access
 * always arrive (JOB-06). Only what may show up on a locked phone: nothing medical, and no name of a
 * patient for a doctor (PRIV-04). `data` is for ids only.
 */
export async function notify(
  tx: Transaction,
  {
    userId,
    event,
    values,
    data,
  }: {
    userId: string;
    event: NotificationEvent;
    values?: Values;
    data?: Record<string, string>;
  },
) {
  const { type } = EVENTS[event];
  const to = { userId, type, channel: "IN_APP" } as const;
  const canBeOff = OPTIONAL_NOTIFICATIONS.some((one) => one === type);
  const user = await tx.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      locale: true,
      notificationPreferences: {
        where: { type, channel: "IN_APP", enabled: false },
        select: { enabled: true },
      },
    },
  });
  if (canBeOff && user.notificationPreferences.length) return;
  await tx.notification.create({
    data: {
      ...to,
      ...getNotificationText(user.locale, event, values),
      status: "SENT",
      sentAt: new Date(),
      data: { ...data, event },
    },
    select: { id: true },
  });
}

const inApp = (userId: string) => ({ userId, channel: "IN_APP" }) as const;

export const countUnread = (userId: string) =>
  db.notification.count({ where: { ...inApp(userId), readAt: null } });

/** The newest first. */
export async function listNotifications(userId: string, page: PageInput) {
  const rows = await db.notification.findMany({
    where: inApp(userId),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...pageArgs(page),
    select: {
      id: true,
      title: true,
      body: true,
      data: true,
      readAt: true,
      createdAt: true,
    },
  });
  const { items, nextCursor } = toPage(rows, page);
  return {
    items: items.map(({ data, readAt, ...notification }) => ({
      ...notification,
      isRead: readAt !== null,
      link: getLink(data),
    })),
    nextCursor,
  };
}

/** Null for one from before they had an event. */
function getLink(data: unknown) {
  const event =
    typeof data === "object" && data && "event" in data ? data.event : null;
  return typeof event === "string" && Object.hasOwn(EVENTS, event)
    ? EVENTS[event as NotificationEvent].link
    : null;
}

/** One of them, or all. */
export async function markRead(userId: string, { notificationId }: MarkRead) {
  await db.notification.updateMany({
    where: { ...inApp(userId), id: notificationId, readAt: null },
    data: { readAt: new Date(), status: "READ" },
  });
}
