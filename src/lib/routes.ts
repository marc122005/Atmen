/** Pages that code links or redirects to. */
export const ROUTES = {
  home: "/",
  /** Finding a doctor. Each doctor's page is below it. */
  doctors: "/doctors",
  /** Sends everyone to the right place for their account. */
  start: "/start",
  underReview: "/under-review",
  signIn: "/sign-in",
  /** Sign-in, saying why someone is back there. */
  sessionExpired: "/sign-in?session=expired",
  signUp: "/sign-up",
  twoStep: "/two-step",
  twoStepSetup: "/two-step/setup",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
} as const;
