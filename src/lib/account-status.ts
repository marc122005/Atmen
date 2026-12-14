import type { AccountStatus } from "../../generated/prisma/enums";

/** Nobody gets in with these: an admin stopped the account, or its patient closed it (PRIV-07). */
export const BLOCKED_STATUSES = [
  "SUSPENDED",
  "CLOSED",
] as const satisfies AccountStatus[];

export const isBlocked = (status: string) =>
  BLOCKED_STATUSES.some((blocked) => blocked === status);
