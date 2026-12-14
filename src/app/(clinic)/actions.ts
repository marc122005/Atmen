"use server";

import { cookies } from "next/headers";
import { z } from "zod";

import { BRANCH_COOKIE } from "~/server/lib/clinic-access";
import { requirePortal } from "~/server/lib/portal-access";
import { chooseBranch } from "~/server/services/active-clinic";

/** Setting the cookie makes Next.js render the page again, for the new branch. */
export async function switchBranch(branchId: string) {
  // A server action is a public endpoint, so the type alone guarantees nothing.
  const { data } = z.uuid().safeParse(branchId);
  const { session } = await requirePortal("clinic");
  if (!data) return;
  await chooseBranch(session, data);
  (await cookies()).set(BRANCH_COOKIE, data, {
    path: "/",
    sameSite: "lax",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  });
}
