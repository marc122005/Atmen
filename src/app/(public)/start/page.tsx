import { redirect } from "next/navigation";

import { getStartPath } from "~/server/lib/portal-access";
import { getSession } from "~/server/lib/session";

/** Where people land after signing in. */
export default async function StartPage() {
  redirect(getStartPath((await getSession())?.user));
}
