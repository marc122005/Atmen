import "server-only";

import { SESSION_IDLE_SECONDS } from "~/lib/constants";
import type { UserRole } from "../../../generated/prisma/enums";

/** When a session used right now ends, if it is not used again (AUTH-05). */
export const getSessionExpiry = (role: UserRole) =>
  new Date(Date.now() + SESSION_IDLE_SECONDS[role] * 1_000);
