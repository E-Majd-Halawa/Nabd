# home-public-link (MODIFICATIONS-HOME items 1–5)

Scope: public home page ↔ admin home settings, remove fake bridge booking, booking note, unified hours/logo, document doctor/service gaps.
Branch: fix/home-public-link (from check-8e1bcd4 @ 84f3270). No demo account changes; keep bridge.html.

Order & commits:
1. Baseline: frontend build, backend typecheck/build/unit, lint 18 errors, format 25 files.
2. Item 2: remove bridge booking from site; explicit AR/EN unavailable error/no ref/no localStorage; preserve form; disable+notice when server down at load.
3. Item 4: ClinicSetting = single source for public hours/slots/logo; BrandSetting internal only; publish logo; fill booking site phone/hours; hide/annotate brand hours/logo edit if needed.
4. Item 1: fetch /api/public/settings once into state; apply fields/safe text/safe links; hide empty sections; reapply on language switch; safe fallback.
5. Item 3: Appointment.booking_note nullable + reversible migration; trim/save max 500 both booking paths; online bookings display safely; tests.
6. Item 5: document absence and hide empty doctor/service fields cleanly; no schema/admin additions.
7. Verify: A admin reflection/empty hide/one settings request; B offline error vs real booking visible online; C note present/absent; six-role login/logout; clean tree.

