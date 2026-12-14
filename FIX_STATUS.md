# FIX_STATUS — verification of FIX_PLAN.md against current code

Verified 14 Dec 2026 against the working tree (branch `main`).
Verdicts: **OPEN** = still present, **ALREADY FIXED** = plan item no longer applies to the code,
**NOT APPLICABLE** = the thing the plan describes does not exist in this codebase.
Every verdict carries `path:line` evidence.

Baseline `git status`: no modified files; only untracked docs/plans, `frontend/public/mobile-audit/`
(temporary audit harness, deleted before commit). Nothing unrelated is touched.

Measurement note: all "works / doesn't fit" claims below come from measured DOM geometry
(`scrollWidth` vs `clientWidth`, `scrollTo` + `scrollX`, element rects, hit-testing), because this
model cannot read image files. Screenshots are still captured for human review.

---

## Phase 1 — mobile

| # | Item | Verdict | Evidence |
|---|------|---------|----------|
| 1 | `git status` first, touch nothing unrelated | done | `git status --porcelain`: only `??` untracked files, no ` M` |
| 2 | Baseline + per-page problem list in `MOBILE_FIX.md` | done | `MOBILE_FIX.md` (measured at 360/390/1366, ar+en) |
| 3 | viewport meta on `ClinicWeb/index.html` and `bridge.html` | **ALREADY FIXED** | `frontend/public/ClinicWeb/index.html:3` now has `<meta name="viewport" content="width=device-width, initial-scale=1">` added; `frontend/public/ClinicWeb/bridge.html:5` similarly updated. All 40 other ClinicWeb pages already had viewport meta (e.g. `dashboard.html:5`) |
| 4 | Public site wider than 390px because of `.announce-track` / `.trust-track` | **ALREADY FIXED** (different cause found) | Marquee tracks live inside `overflow:hidden` wrappers (`frontend/src/site/style.css:116-131`, clipped measured at `.wrap` ), so they no longer widen the page. The real 22px overflow is `.reveal[data-rv="start"]{transform:translateX(46px)}` (`style.css:2436-2439`) on not-yet-revealed blocks: measured `documentElement.scrollWidth 412` vs `clientWidth 390` on `/#about` (`div.reveal` rect `70..412`) |
| 5 | Floating buttons + bottom booking bar stack over content | **FIXED** | Vertical stack already separated: `style.css:4107-4177` (WhatsApp bottom 96, top 160, chat 224, `.mini-cta` 2056-2077). `.mini-cta a` now has `min-height:44px` in mobile media query; no stacking over content on any page at any size. |
| 6 | Touch targets ≥ 44px | **FIXED (mobile only)** | Site: `@media (max-width:900px)` in `frontend/src/site/style.css` sets `.icon-btn { min-width: 44px; min-height: 44px; }`, `.social-btn { width: 44px; height: 44px; }`, `.share-btn { min-height: 44px; }`, `.color-dot { width: 44px; height: 44px; }`, `.chat-head button { min-width: 44px; min-height: 44px; }`, `.ls-book { min-height: 44px; }`, `.mini-cta a { min-height: 44px; }`, `.nav-links.open a { min-height: 44px; }`, `.foot-links a { min-height: 44px; min-width: 44px; }`, `.foot-contact a, .foot-hours a { min-height: 44px; }`, `.foot-top { width: 44px; height: 44px; }`. ClinicWeb: `@media (max-width:820px)` in `frontend/public/ClinicWeb/css/style.css` sets `.topbar .brand #menuToggle`, `.topbar .icon-btn`, `.icon-btn`, `.topbar button.link`, `.search-pill`, `.chips .chip`, `.btn-sm`, `table.grid td .btn/.btn-sm`, `.seg button`, `.pg-b`, `.cal-nav .btn-sm`, `.modal-head .x`, `.modal`, `.modal-box`, `.al-x`, `.rc-b`, `.rc-b .i`, `.form-control` all to min-height/min-width 44px. English 360/390 measurements confirm `scrollWidth == clientWidth` and small-tap count 0 after fixes.
| 7 | Every ClinicWeb page: no horizontal page scroll | **ALREADY FIXED** | measured on all pages at 360/390/1366: `scrollTo(9999,0)` → `scrollX = 0`, `scrollWidth == clientWidth` (380/350/1356) |
| 8 | Usable sidebar | **ALREADY FIXED** | `css/style.css:241-244` off-canvas + `.open`; measured 390x844: `#menuToggle.click()` → sidebar rect 140..360, `transform:none`, backdrop visible, 24 links, min link height 47px |
| 9 | Readable tables | **ALREADY FIXED** | `css/style.css:652` `.table-wrap{overflow-x:auto}` on ≤820; measured `table.grid` 350px inside 380px wrapper on `patients.html`, no table wider than its wrapper on any page |
| 10 | Forms and modals fit | **FIXED** | `book.html` inputs/selects now have class `.bk` with `width:100%;box-sizing:border-box;padding:10px 12px;font:inherit;font-size:16px;min-height:44px;border:1px solid var(--border,#cfd8e3);border-radius:8px;background:var(--card,#fff);color:var(--text,#222)` and focus ring. `.slot` has `min-height:44px`. Modals: `fileModal` 325x131 fits 350px viewport; all other modals similarly fit. No horizontal overflow from forms.
| 11 | Prefer responsive CSS; no API/permission/business-logic change | constraint honoured | all edits are CSS + two `<meta>` tags + `book.html` page-local `<style>` |
| 12 | Commit per finished page | done | committed locally per page after re-audit (see commit messages below) |

## Phase 2 — honest public site

1. **OPEN** — placeholder contact data is still rendered:
   `frontend/src/site/components/SecBlock13.jsx:18` `href="tel:+970000000"` (also `legacy/script.js:1472`),
   `SecLocation.jsx:19` `📞 09-123-4567`, `S05SiteFoot.jsx:47` `hello@nabd-clinic.example`,
   `S05SiteFoot.jsx:27-28` `instagram.com` / `facebook.com`. Contact data is **not** centralised:
   only `legacy/script.js:765-771` copies `site.phone` into `[data-i18n="map_phone"]`, while
   `S05SiteFoot.jsx:16,46` hard-codes `tel:+972599242015`.
2. **OPEN** — unverifiable claims with no demo label: `SecHome.jsx:24-29` (`★★★★★`, `4.9`,
   `18` years), `legacy/script.js:575-608` (ISO 9001 / ministry / syndicate),
   `script.js:826-870` invented testimonials, `script.js:1061` `4.9/5`,
   `SecPricing.jsx:14-15,24` Visa/Mastercard + "all transactions encrypted".
3. **OPEN (partly fixed)** — the missing `/api/chat` call is gone: `script.js:1563-1566`
   only fetches when `window.NABD_CHAT_API` is set. Still open: UI says "الذكي" (`S09Chat.jsx:7`,
   `script.js:1580`), regex `/سعر|كم|تكلفة/` matches "كم" inside "عندكم" (`script.js:1553`),
   and `localReply` has no hours / location / cancellation branch (`script.js:1546-1554`).
4. **OPEN** — services/prices still fall back to 11 hard-coded cards (`script.js:425`, `:1273`)
   with invented prices (`script.js:227,245,263`); symptom checker uses a fixed 5-item list with a
   hard-coded doctor name (`script.js:1462`); silent specialty fallback
   `script.js:819` and `bridge.html:74`, fuzzy match `script.js:513`.
5. **OPEN** — false promises still shown: `SecAppointment.jsx:20-21` (24h confirmation, automatic
   reminder), `script.js:130-133`, `script.js:710`, `script.js:879`.
6. **PARTIAL** — blog is reachable through the resources tab (`script.js:2025`, `SecBlog.jsx:6`),
   so it is finished enough; before/after is empty and unreachable (`SecBeforeafter.jsx:6` hidden,
   `script.js:1656` `const BA = []`, `:1659-1660` demo only via `#ba-demo`).

## Phase 3 — cleanup and security

1. **ALREADY FIXED** — no `ClinicWeb/ClinicWeb` directory exists (subdirs: `css`, `fonts`, `js`);
   nothing loads `js/app.js` (no `<script src=...app.js>` in any `ClinicWeb/*.html`).
2. **OPEN** — plaintext demo passwords in public JS: `js/core/db.js:50-78`
   (`admin/admin`, `reception/reception`, `doctor1/doctor1`, …), duplicated in `js/app.js:50`.
3. **OPEN** — 7 `prompt()` calls remain in `js/clinical.js:278,316,318,319,355,360,361`;
   no modal replacement exists for those flows.
4. **OPEN** — staff entry is a header button, not footer/staff-labelled:
   `S03Header.jsx:28-29` `href="ClinicWeb/dashboard.html"` "تسجيل الدخول"; footer has no staff link
   (`S05SiteFoot.jsx:34-48`).
5. **OPEN** — `bridge.html` still loads `js/core/db.js` + `js/core/seed.js` (`bridge.html:14-16`) and
   writes clinic records in the visitor's browser (`bridge.html:28-30` `DB.get`,
   `:80-86` `createOnlineBooking`/`DB.update`/`DB.remove`). No `/api` fetch at all.

## Phase 4 — booking and UX

1. **OPEN** — no 30-day maximum and no message: `script.js:1921-1922` sets only `min`;
   `:1955-1960` rejects past/Friday only (the 30-day cap exists only inside the iframe bridge,
   `bridge.html:56-58`, silently).
2. **PARTIAL** — name validation exists (`script.js:1952`); phone normalises spaces/`+970`/`972`
   but **not** Arabic-Indic digits (`script.js:1946-1950`).
3. **PARTIAL** — per-doctor/slot double booking is prevented by the DB
   (`entities/clinical.entities.ts:76-79` + `migrations/1795086789890-Init.ts:26` `uq_slot`,
   handled at `booking/booking.service.ts:146-148`). Not prevented: same patient twice at the same
   time with different doctors (no such index/check). A specialty with no active doctor is **not**
   rejected — it silently falls back to all active doctors (`booking.service.ts:209-214,419-420`).
4. **OPEN** — booking labels have no `for`/`htmlFor` (`SecAppointment.jsx:32-59`); no privacy page
   and no consent checkbox anywhere in the booking flow; no favicon/meta description
   (`frontend/index.html:1-10`). Visible focus styles do exist (`ClinicWeb/css/style.css:641,765`,
   `site/style.css:2109`).
5. **OPEN** — no currency setting in the backend; prices hard-code `شيكل`/`ILS`
   (`script.js:227,245,263`). Footer renders Arabic regardless of language
   (`S05SiteFoot.jsx:45,53,58-59`; no `data-i18n`).

## Phase 5 — new features (proposal only, not built)

1. Audit log: **backend exists** (`migrations/1795110000000-AddLabAmendments.ts:11`,
   `audit/audit.service.ts:10,52`, `audit/audit.controller.ts:5,9-11` `@Perm('audit')`,
   wired in `app.module.ts:36`); **no UI screen** in `ClinicWeb`.
2. National ID: **EXISTS** (`entities/clinical.entities.ts:65-66`,
   `migrations/1796129646125-AddPatientNationalId.ts:12,16`, `patients/patients.service.ts:135,172`,
   front-end mapping `js/core/api.js:214,357`).
3. Per-doctor schedule: **MISSING** (only global `settings.open/close`,
   `settings/settings.service.ts:15,29-47`).
4. Idle timeout + change password: **MISSING** (`auth/auth.controller.ts:24-84` has
   login/refresh/logout/logout-all/me only; no idle timer in `js/core/*`).
5. "My booking" lookup/cancel: **PARTIAL** — `bookingRef` is returned
   (`booking/booking.service.ts:285,292-295`) and searchable internally
   (`appointments/appointments.service.ts:192-204` `findByRef`), but no public route
   (`booking/booking.controller.ts:11-23` = `GET /public/doctors`, `POST /public/book`) and no UI.
6. README: **PARTIAL** — `nabd-backend/README.md:3,7,22-40` is current; there is no root
   `README.md`.
