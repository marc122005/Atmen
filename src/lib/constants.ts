/** Limits and durations used in more than one place (CODE-09). */

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;
const MB = 1024 * 1024;

/** Times are stored in UTC, and shown and entered in Egypt's time (TIME-06). */
export const TIME_ZONE = "Africa/Cairo";

/** Says which account type was chosen on the sign-in page. The server compares it with the real one. */
export const ACCOUNT_TYPE_HEADER = "x-account-type";

/** Idle time before the server signs a user out (AUTH-05). */
export const SESSION_IDLE_SECONDS = {
  ADMIN: 15 * MINUTE,
  DOCTOR: 30 * MINUTE,
  CLINIC_OWNER: 30 * MINUTE,
  CLINIC_STAFF: 30 * MINUTE,
  PATIENT: 7 * DAY,
} as const;

/** Largest upload for each kind of file (FILE-04). The buckets use the same limits (FILE-05). */
export const MAX_FILE_BYTES = {
  medicalRecord: 10 * MB,
  avatar: 2 * MB,
  license: 10 * MB,
} as const;

/** How long a link to view or download a file works (FILE-06). */
export const SIGNED_VIEW_URL_TTL_SECONDS = 5 * MINUTE;

/** How long a doctor can see an emergency card after giving a reason (AUDIT-08). */
export const BREAK_GLASS_MINUTES = 60;

/** How long someone can join a clinic with the link in an invitation. */
export const INVITATION_DAYS = 7;

/** How long a clinic waits before it can ask someone again to link their account. */
export const LINK_RETRY_DAYS = 7;

/** How often the waiting room looks for changes (PERF-05). */
export const WAITING_ROOM_REFRESH_SECONDS = 5;

/** Attempts at something sensitive are counted over this long (AUTH-07). */
export const ATTEMPT_WINDOW_MINUTES = 15;

/** Most rows a list endpoint returns at once (API-06). */
export const MAX_PAGE_SIZE = 50;

/** How far ahead patients can book. */
export const BOOKING_DAYS_AHEAD = 60;
