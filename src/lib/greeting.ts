import { toCairo } from "./time";

/** "12:00" and "17:00" compare as text, because every time has five characters. */
export function getGreeting(now: Date) {
  const { time } = toCairo(now);
  return time < "12:00" ? "morning" : time < "17:00" ? "afternoon" : "evening";
}
