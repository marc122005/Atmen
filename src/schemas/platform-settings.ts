import { z } from "zod";

/** What the whole platform does. A setting that was never saved has the default. */
export const platformSettingsSchema = z.object({
  /** Whether patients can make an account. Doctors and clinics are always reviewed instead. */
  patientSignUp: z.boolean(),
  /** Shows a notice everywhere and refuses new bookings. */
  bookingsPaused: z.boolean(),
});
export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  patientSignUp: true,
  bookingsPaused: false,
};
