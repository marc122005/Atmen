import "server-only";

import type { Prisma } from "../../../generated/prisma/client";
import type { AccountStatus, UserRole } from "../../../generated/prisma/enums";
import { db } from "~/server/db";
import { type Actor, writeAudit } from "~/server/lib/audit";

/**
 * The only way to change someone's role or suspend them: it also signs them out everywhere (AUTH-10).
 * Nothing here checks who is asking: whoever calls this must do that first (AUTHZ-02).
 */
export async function changeUserRole(
  userId: string,
  newRole: UserRole,
  actor: Actor,
  /** When the new role needs another one, such as a license that isn't checked yet. */
  status?: AccountStatus,
) {
  await changeAccess(userId, { role: newRole, status }, (previousRole) => ({
    ...actor,
    action: "ROLE_CHANGED",
    metadata: { previousRole, newRole },
  }));
}

export async function suspendUser(userId: string, actor: Actor) {
  await changeAccess(userId, { status: "SUSPENDED" }, () => ({
    ...actor,
    action: "ACCOUNT_SUSPENDED",
  }));
}

type AuditEntry = Omit<
  Parameters<typeof writeAudit>[0],
  "resourceType" | "resourceId"
>;

async function changeAccess(
  userId: string,
  data: Pick<Prisma.UserUpdateInput, "role" | "status">,
  describe: (previousRole: UserRole) => AuditEntry,
) {
  await db.$transaction(async (tx) => {
    const { role } = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { role: true },
    });
    await tx.user.update({ where: { id: userId }, data, select: { id: true } });
    await tx.session.deleteMany({ where: { userId } });
    await writeAudit(
      { ...describe(role), resourceType: "user", resourceId: userId },
      tx,
    );
  });
}
