type Sources = {
  /** Where files are uploaded to and shown from, with signed links. */
  storageUrl: string;
  /** Where the browser sends its errors, if Sentry is on. */
  sentryDsn: string | undefined;
  isDevelopment: boolean;
};

/** For every page and API answer (ENV-06). Only what the site uses today is allowed. */
export function getSecurityHeaders({
  storageUrl,
  sentryDsn,
  isDevelopment,
}: Sources) {
  const storage = new URL(storageUrl).origin;
  const policy: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js puts the data of a page in inline scripts. React needs eval for its errors in development.
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "blob:", "data:", storage],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      storage,
      ...(sentryDsn ? [new URL(sentryDsn).origin] : []),
      ...(isDevelopment ? ["ws:"] : []),
    ],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return [
    {
      key: "Content-Security-Policy",
      value: Object.entries(policy)
        .map(([name, sources]) => [name, ...sources].join(" "))
        .join("; "),
    },
    // Two years. Browsers ignore it without HTTPS, so it does nothing on our computers.
    { key: "Strict-Transport-Security", value: "max-age=63072000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // The link of an emergency card or an invitation is a key, so no other site gets to see it.
    { key: "Referrer-Policy", value: "same-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    },
  ];
}
