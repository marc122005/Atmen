import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { requirePortal } from "~/server/lib/portal-access";
import { getActiveClinic } from "~/server/services/active-clinic";

/** Which branch to show. Only a view: what someone may see depends on the clinic in their session. */
export const BRANCH_COOKIE = "atmen-branch";

/** requirePortal for the clinic portal, with the clinic and branch that are chosen. Read once per request. */
export const requireClinicPortal = cache(async () => {
  const session = await requirePortal("clinic");
  const active = await getActiveClinic(
    session.session,
    (await cookies()).get(BRANCH_COOKIE)?.value,
  );
  return {
    active,
    session: {
      ...session,
      session: { ...session.session, activeClinicId: active?.clinicId ?? null },
    },
  };
});
