import "server-only";

import type {
  ClinicMemberRole,
  UserRole,
} from "../../../generated/prisma/enums";

/**
 * Everything that depends on someone's role, in one place (AUTHZ-01). Add an action together with the
 * feature that needs it. It never replaces `assertConsent` for a patient's data (AUTHZ-03).
 */
const PERMISSIONS = {
  PATIENT: [
    "profile:manage",
    "consents:manage",
    "access-log:view",
    "records:view",
    "records:upload",
    "records:correct",
    "records:export",
    "emergency-card:manage",
    "family:manage",
    "bookings:create",
  ],
  DOCTOR: [
    "records:view",
    "records:create",
    "records:correct",
    "consents:request",
    "break-glass:open",
    "doctor-profile:manage",
    "bookings:answer",
  ],
  CLINIC_OWNER: [
    "clinic:manage",
    "members:manage",
    "finances:manage",
    "clinic-patients:manage",
    "clinic-bookings:manage",
    "patients:check-in",
    "invoices:manage",
    "tasks:manage",
  ],
  CLINIC_STAFF: [
    "clinic-patients:manage",
    "clinic-bookings:manage",
    "patients:check-in",
    "invoices:manage",
    "tasks:manage",
  ],
  ADMIN: [
    "licenses:review",
    "users:manage",
    "clinics:manage",
    "audit:review",
    "platform:manage",
  ],
} as const satisfies Record<UserRole, readonly string[]>;

export type Action = (typeof PERMISSIONS)[UserRole][number];

/**
 * What someone counts as inside one clinic. It can differ from their account's role: a doctor with a
 * private clinic is its owner (docs/decisions.md #2).
 */
export const ROLE_IN_CLINIC = {
  OWNER: "CLINIC_OWNER",
  DOCTOR: "DOCTOR",
  STAFF: "CLINIC_STAFF",
} as const satisfies Record<ClinicMemberRole, UserRole>;

/** Who can't work without two-factor sign-in (AUTH-04). Patients may choose. */
export const needsTwoFactor = (role: UserRole) => role !== "PATIENT";

export const can = (role: UserRole, action: Action) =>
  (PERMISSIONS[role] as readonly Action[]).includes(action);
