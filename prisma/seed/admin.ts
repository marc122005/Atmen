import type { PrismaClient } from "../../generated/prisma/client";

/**
 * The first admin. Others are made by an admin (AUTH-02). There is no password here: the owner of the
 * email chooses one with "Forgot password", and has to turn on two-step sign-in before seeing anything.
 * Does nothing once there is an admin. Returns whether it added one.
 */
export async function seedFirstAdmin(db: PrismaClient, address: string) {
  const email = address.trim().toLowerCase();
  if (await db.user.findFirst({ where: { role: "ADMIN" } })) return false;
  await db.user.create({
    data: {
      name: "Admin",
      email,
      emailVerified: true,
      role: "ADMIN",
      status: "APPROVED",
    },
  });
  return true;
}
