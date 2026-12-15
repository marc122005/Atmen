/** Pages that code links or redirects to. */
export const ROUTES = {
  home: "/",
  /** Finding a doctor. Each doctor's page is below it. */
  doctors: "/doctors",
  /** A patient's own visits. Not in the sidebar: Home and the booking page lead to it. */
  visits: "/patient/visits",
  /** What a clinic still has to answer. Not in the sidebar: the overview and the calendar lead to it. */
  clinicRequests: "/clinic/requests",
  /** Sends everyone to the right place for their account. */
  start: "/start",
  underReview: "/under-review",
  signIn: "/sign-in",
  /** Sign-in, saying why someone is back there. */
  sessionExpired: "/sign-in?session=expired",
  /** Sign-in, saying that the account is closed. */
  accountClosed: "/sign-in?account=closed",
  signUp: "/sign-up",
  twoStep: "/two-step",
  twoStepSetup: "/two-step/setup",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  /** Joining a clinic, with the token from the email below it. */
  invitation: "/invitation",
  privacy: "/privacy",
  terms: "/terms",
} as const;
