import { z } from "zod";

import { pageSchema } from "~/schemas/api";
import { AuditAction } from "../../generated/prisma/enums";

/** Which entries belong together on the page. */
export const AUDIT_GROUPS = {
  ALL: undefined,
  BREAK_GLASS: ["BREAK_GLASS_OPENED", "BREAK_GLASS_REVIEWED"],
  CONSENT: [
    "CONSENT_REQUESTED",
    "CONSENT_GRANTED",
    "CONSENT_REJECTED",
    "CONSENT_REVOKED",
  ],
  RECORDS: [
    "RECORD_VIEWED",
    "RECORD_CREATED",
    "RECORD_AMENDED",
    "RECORD_EXPORTED",
    "FILE_URL_ISSUED",
  ],
  SIGN_IN: ["LOGIN_SUCCEEDED", "LOGIN_FAILED"],
  ADMIN: [
    "ROLE_CHANGED",
    "ACCOUNT_SUSPENDED",
    "ACCOUNT_REACTIVATED",
    "SESSIONS_REVOKED",
    "ADMIN_CREATED",
    "LICENSE_APPROVED",
    "LICENSE_REJECTED",
    "LICENSE_REVOKED",
    "SETTINGS_CHANGED",
  ],
} as const satisfies Record<string, readonly AuditAction[] | undefined>;
export type AuditGroup = keyof typeof AUDIT_GROUPS;
export const AUDIT_GROUP_NAMES = Object.keys(AUDIT_GROUPS) as [
  AuditGroup,
  ...AuditGroup[],
];

export const auditLogSchema = z
  .object({
    group: z.enum(AUDIT_GROUP_NAMES),
    action: z.enum(AuditAction).optional(),
    /** A whole email, account id or MRN: of the person who did it, or of the patient. */
    search: z.string().trim().max(200).optional(),
    /** Days in Egypt, both included. */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    /** The time of the last entry: no two entries have the same one. */
    cursor: z.iso.datetime().nullish(),
    limit: z.int().min(1).max(50).default(25),
  })
  .refine(({ from, to }) => !from || !to || from <= to);
export type AuditLogInput = z.infer<typeof auditLogSchema>;

export const incidentsSchema = pageSchema.extend({ isOpen: z.boolean() });
export type IncidentsInput = z.infer<typeof incidentsSchema>;

export const incidentNoteSchema = z.object({
  note: z.string().trim().min(5).max(1_000),
});
export const reviewIncidentSchema = incidentNoteSchema.extend({
  incidentId: z.uuid(),
  verdict: z.enum(["JUSTIFIED", "UNJUSTIFIED"]),
});
export type IncidentReview = z.infer<typeof reviewIncidentSchema>;
