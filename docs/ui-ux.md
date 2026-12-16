# Atmen | أطمن — Final UI/UX (source of truth)

**Decision (8 Dec 2026):** The Claude Design canvas is the approved UI/UX for the project. All frontend work follows it.

**Design canvas:** https://claude.ai/artifact/FaHRPXQwMiNaorwHhAP5fi
(Claude Design canvas "Atmen | أطمن — Platform UI")

**Screens in this repo:** `docs/screens/` holds a 1440px-wide PNG of every screen (01-landing-page.png ... 37-admin-settings.png). When a task says "follow the matching screen in the design canvas", open the matching PNG there and build to match it. Photos in the landing/auth screens are placeholders.

**Figma copy:** https://www.figma.com/design/M6srC1XcmJj89WiMCX4kaW (same screens, grouped by account, plus the color tokens as variables).

## Working rule
- Any time a feature is added or changed in the frontend, update the canvas too so the design stays in sync with the code.
- Use the tokens below; don't introduce new colors or fonts without updating this doc.

## Brand & logo
| Item | Value |
|---|---|
| Name | **Atmen** (English) · **أطمن** (Arabic). Lockup: `Atmen | أطمن` |
| Icon | White medical cross with a bright-green heartbeat line and heart, on a rounded green square. File: `public/brand/atmen-icon.svg` |
| Icon green | `#0B5D3E` (logo square), practically the same as the UI primary `#00573F` |
| Pulse green | `#04D165`: logo and illustrations only. Never text or a text background (about 2:1 on white) |
| Wordmark | Arabic "أطمن" in logo green; English "Atmen" in near-black `#131313` |
| In the app | Icon as SVG, 38–40px with 11–12px radius in sidebars and headers, next to the text `Atmen | أطمن` |
| Don'ts | No letter-mark (the old "ط" tile is retired), no recoloring, no stretching, no effects |

## Design system
| Token | Value |
|---|---|
| Emerald (primary) | `#00573F` · hover `#003E2D` |
| Sage (tint / success bg) | `#DDF1E8` · light mint `#A7D7C5` |
| Cream (page bg) | `#FAF8F4` · Sand `#F2EDE4` |
| Terracotta (alerts, emergency) | `#C86D51` · dark `#A2492D` (use for small text) · soft `#FBECE7` |
| Ink (text) | `#142620` · muted `#52675F` |
| Terracotta border (alerts, Reject button) | `#F0CFC4` |
| Amber (warning badges) | `#8A5A00` text on `#FBF1DC` |
| Borders | `#E5E0D6` · `#D8D1C5` · `#C8D9D1` |
| Admin sidebar | `#142620` (darker "control room") · raised surface `#22382F` · text mint `#A7D7C5` |
| Fonts | **Plus Jakarta Sans** (English) + **Tajawal** (Arabic), headings 800 weight, tight letter-spacing; emphasized heading word in italic emerald |
| Shape | Cards radius 18–28px, pill buttons (999px), min touch target 44px, very soft shadows |
| AI content | Light green card (`#F1F7F3`, border `#C8D9D1`) + "AI" chip + source citations + "not a diagnosis" note. The assistant is called **Atmen AI** |

## Screens (canvas rows)
1. **Landing page**: top banner, nav, hero with photo mosaic, trust bar, 4 care cards with photos, "Day or night" features, stats band (photo bg), "Built for everyone" + banner photo, testimonials (placeholders), split CTA, dark footer.
2. **Auth**: Sign in (role: Patient/Doctor/Clinic; Email-phone / MRN / SMART QR; passkey), Create account (fields change by role; doctors & clinics upload license -> review), Two-step verification.
3. **Patient (9)**: Home, Medical history timeline, AI assistant, Smart booking, Lab analyzer, Access & privacy (consent + access log), Emergency card (QR), Family, Settings.
4. **Doctor (8)**: Today, Schedule, Booking requests (AI urgency), My patients, Patient record (consent-scoped, locked sections), AI clinical assistant, Video visit, Profile & settings.
5. **Clinic (8)**: Overview (live waiting room), Calendar (column per doctor), Doctors (add/invite), Patients (register + Atmen link), Finance, AI assistant (WhatsApp only after confirm), Tasks (kanban), Clinic settings.
6. **Admin, hidden (8)**: Private sign in (no public link, 2FA), Overview, Verifications, Users & roles, Clinics & plans, AI safety & audit log, Security, Settings.

## Open items before launch
- Photos on landing/auth in the canvas are references taken from mavenclinic.com: replace with licensed photos (ideally Egyptian people/clinics). The landing page in the code has its own AI-generated photos in `src/assets/landing/`; three care cards (medical file, lab results, emergency card) still show the stand-in drawing.
- Stats (`[00]%`) and testimonials are placeholders.
- Arabic (RTL) versions of the screens are not designed yet: mirror the layout with logical properties.
- No dedicated phone artboards yet: pages must be fluid/responsive.
- Get a vector (SVG) master of the logo from the designer; the current icon is a redrawn SVG.
