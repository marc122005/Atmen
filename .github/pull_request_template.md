## What & why

## How to test

## Checklist

- [ ] Typecheck, lint, and tests pass in CI
- [ ] Every new procedure uses the right base procedure + Zod input (API-01, API-02)
- [ ] Patient data access goes through assertConsent + audit log (AUTHZ-03, AUDIT-01)
- [ ] Clinic data goes through ctx.clinicDb (AUTHZ-06)
- [ ] No PII in logs, Sentry, or URLs (PRIV-04, PRIV-05)
- [ ] Authorization tests added for new endpoints (TEST-02)
- [ ] Migrations reviewed; raw SQL explained (DATA-11, DATA-12)
- [ ] UI: 4 states, Arabic + English, keyboard, contrast (UI-03 to UI-10)
- [ ] Design canvas updated if screens changed
- [ ] Screenshots attached for UI changes
