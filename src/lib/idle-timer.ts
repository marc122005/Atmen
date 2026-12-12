const SECOND = 1_000;
const WARNING_MS = 60 * SECOND;
/** How often someone who is busy tells the server so. */
const RENEW_EVERY_MS = 60 * SECOND;

type Options = {
  idleSeconds: number;
  /** Extends the session on the server. "unknown" is for a failed connection. */
  renew: () => Promise<"active" | "ended" | "unknown">;
  /** When the session was last extended, shared by every open tab. */
  shared: { get: () => number; set: (time: number) => void };
  onWarning: (isWarning: boolean) => void;
  onEnd: () => void;
};

/**
 * Follows how long someone has been idle and warns them a minute before they are signed out (AUTH-06).
 * The server decides on its own when a session ends (AUTH-05): this only keeps the page in step.
 */
export function createIdleTimer({
  idleSeconds,
  renew,
  shared,
  onWarning,
  onEnd,
}: Options) {
  let renewedAt = Date.now();
  let usedAt = 0;
  let triedAt = 0;
  let isWarning = false;
  let isStopped = false;

  const setWarning = (value: boolean) => {
    if (value === isWarning) return;
    isWarning = value;
    onWarning(value);
  };

  const stop = () => {
    isStopped = true;
    clearInterval(interval);
  };
  const end = () => {
    if (isStopped) return;
    stop();
    onEnd();
  };

  const extend = async () => {
    const startedAt = Date.now();
    triedAt = startedAt;
    const result = await renew();
    if (isStopped || result === "unknown") return;
    if (result === "ended") return end();
    renewedAt = startedAt;
    shared.set(startedAt);
    setWarning(false);
  };

  const check = () => {
    const now = Date.now();
    renewedAt = Math.max(renewedAt, Math.min(shared.get(), now));
    const left = renewedAt + idleSeconds * SECOND - now;
    if (left <= 0) return end();
    setWarning(left <= WARNING_MS);
    // During the warning only its button counts, so a bumped mouse doesn't keep someone signed in.
    if (!isWarning && usedAt > renewedAt && now - triedAt >= RENEW_EVERY_MS)
      void extend();
  };

  // The clock is compared every time, because a sleeping computer also stops its timers.
  const interval = setInterval(check, SECOND);
  // Opening a page is also using it.
  void extend();

  return {
    touch: () => {
      usedAt = Date.now();
    },
    extend,
    stop,
  };
}
