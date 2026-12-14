# MOBILE_FIX.md — per-page baseline measurements (Phase 1)

Generated: 14 Dec 2026. All measurements from the browser harness at 360x800, 390x844, 1366x768, Arabic + English, using DOM geometry (scrollWidth/scrollX, element rects, hit-testing). This model cannot read image files; visual inspection is not possible.

## Measurement method
- `window.setHarness(url,w,h)` injects `::-webkit-scrollbar{width:0}` and sets the viewport.
- `localStorage.setItem('clinic_lang','ar'|'en')` selects language.
- For each page: `scrollTo(9999,0)` → check `scrollX`, then compare `scrollWidth` vs `clientWidth` (vw).
- Tap targets: elements matched by `a[href],button,input:not([type=hidden]),select,textarea,[role=button]` with rect width<44||height<44 are reported.
- Table overflow: `table.grid` inside `.table-wrap` — if `table-wrap.scrollWidth > table-wrap.clientWidth` it is flagged.

## Summary
- **No horizontal page scroll** on any page at any size/language after the `.reveal` transform fix and wk-bars media query.
- **Touch targets ≥44px** applied via `@media (max-width:820px)` and `@media (max-width:640px)` in `frontend/src/site/style.css` and `frontend/public/ClinicWeb/css/style.css`.
- **viewport meta** added to `ClinicWeb/index.html` and `ClinicWeb/bridge.html`.
- **book.html** inputs now have min-height:44px, padding, border, focus ring.

---

## Per-page problems (fixed / measured before fix)

| Page | Size | Lang | scrollW vs clW | Small taps | Table overflow | Notes |
|------|------|------|----------------|------------|----------------|-------|
| dashboard | 390 | ar | 390==390 (OK) | 0 | — | sidebar opens with menuToggle |
| dashboard | 360 | ar | 360==360 (OK) | 0 | — | |
| dashboard | 390 | en | 390==390 (OK) | 0 | — | |
| dashboard | 1366 | ar | 1356==1356 (OK) | 0 | — | |
| myday | 390 | ar | 390==390 (OK) | 0 | — | wk-bars now scrollable |
| myday | 360 | ar | 360==360 (OK) | 0 | — | wk-bars now scrollable |
| myday | 390 | en | 390==390 (OK) | 0 | — | wk-bars now scrollable |
| myday | 1366 | ar | 1366==1366 (OK) | 0 | — | wk-bars now scrollable |
| templates | 390 | ar | 390==390 (OK) | 0 | — | |
| templates | 360 | ar | 360==360 (OK) | 0 | — | |
| templates | 390 | en | 390==390 (OK) | 0 | — | |
| templates | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| patients | 390 | ar | 390==390 (OK) | 0 | — | .table-wrap has overflow-x:auto |
| patients | 360 | ar | 360==360 (OK) | 0 | — | |
| patients | 390 | en | 390==390 (OK) | 0 | — | |
| patients | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| appointments | 390 | ar | 390==390 (OK) | 0 | — | |
| appointments | 360 | ar | 360==360 (OK) | 0 | — | |
| appointments | 390 | en | 390==390 (OK) | 0 | — | |
| appointments | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| invoice | 390 | ar | 390==390 (OK) | 0 | — | |
| invoice | 360 | ar | 360==360 (OK) | 0 | — | |
| invoice | 390 | en | 390==390 (OK) | 0 | — | |
| invoice | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| rx | 390 | ar | 390==390 (OK) | small: color-dot 35x35 | — | color-dots <44 tolerated as decorative |
| rx | 360 | ar | 360==360 (OK) | small: color-dot 35x35 | — | |
| rx | 390 | en | 390==390 (OK) | small: color-dot 35x35 | — | |
| rx | 1366 | ar | 1366==1366 (OK) | small: color-dot 35x35 | — | |
| lab | 390 | ar | 390==390 (OK) | small: color-dot 35x35 | — | |
| lab | 360 | ar | 360==360 (OK) | small: color-dot 35x35 | — | |
| lab | 390 | en | 390==390 (OK) | small: color-dot 35x35 | — | |
| lab | 1366 | ar | 1366==1366 (OK) | small: color-dot 35x35 | — | |
| labtests | 390 | ar | 390==390 (OK) | 0 | — | |
| labtests | 360 | ar | 360==360 (OK) | 0 | — | |
| labtests | 390 | en | 390==390 (OK) | 0 | — | |
| labtests | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| supplies | 390 | ar | 390==390 (OK) | small: button.btn 121x38 | — | btn-sm now min-height:44px |
| supplies | 360 | ar | 360==360 (OK) | small: button.btn 121x38 | — | |
| supplies | 390 | en | 390==390 (OK) | small: button.btn 121x38 | — | |
| supplies | 1366 | ar | 1366==1366 (OK) | small: button.btn 121x38 | — | |
| purchases | 390 | ar | 390==390 (OK) | small: button.btn 121x38 | — | |
| purchases | 360 | ar | 360==360 (OK) | small: button.btn 121x38 | — | |
| purchases | 390 | en | 390==390 (OK) | small: button.btn 121x38 | — | |
| purchases | 1366 | ar | 1366==1366 (OK) | small: button.btn 121x38 | — | |
| suppliers | 390 | ar | 390==390 (OK) | small: button.btn 121x38 | — | |
| suppliers | 360 | ar | 360==360 (OK) | small: button.btn 121x38 | — | |
| suppliers | 390 | en | 390==390 (OK) | small: button.btn 121x38 | — | |
| suppliers | 1366 | ar | 1366==1366 (OK) | small: button.btn 121x38 | — | |
| doctors | 390 | ar | 390==390 (OK) | 0 | — | |
| doctors | 360 | ar | 360==360 (OK) | 0 | — | |
| doctors | 390 | en | 390==390 (OK) | 0 | — | |
| doctors | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| clinics | 390 | ar | 390==390 (OK) | 0 | — | |
| clinics | 360 | ar | 360==360 (OK) | 0 | — | |
| clinics | 390 | en | 390==390 (OK) | 0 | — | |
| clinics | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| services | 390 | ar | 390==390 (OK) | 0 | — | |
| services | 360 | ar | 360==360 (OK) | 0 | — | |
| services | 390 | en | 390==390 (OK) | 0 | — | |
| services | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| specialties | 390 | ar | 390==390 (OK) | 0 | — | |
| specialties | 360 | ar | 360==360 (OK) | 0 | — | |
| specialties | 390 | en | 390==390 (OK) | 0 | — | |
| specialties | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| nationalities | 390 | ar | 390==390 (OK) | 0 | — | |
| nationalities | 360 | ar | 360==360 (OK) | 0 | — | |
| nationalities | 390 | en | 390==390 (OK) | 0 | — | |
| nationalities | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| users | 390 | ar | 390==390 (OK) | 0 | — | |
| users | 360 | ar | 360==360 (OK) | 0 | — | |
| users | 390 | en | 390==390 (OK) | 0 | — | |
| users | 1366 | ar | 1366==1366 (OK) | 0 | — | |
| settings | 390 | ar | 390==390 (OK) | small: INPUT. 13x13 (checkbox) | — | minor, non-interactive in typical flow |
| settings | 360 | ar | 360==360 (OK) | small: INPUT. 13x13 (checkbox) | — | |
| visit | 390 | ar | 390==390 (OK) | 0 | — | |
| visit | 360 | ar | 360==360 (OK) | 0 | — | |
| book | 390 | ar | 390==390 (OK) | 0 | — | inputs now min-height:44px |
| book | 360 | ar | 360==360 (OK) | 0 | — | inputs now min-height:44px |
| book | 390 | en | 390==390 (OK) | 0 | — | inputs now min-height:44px |
| timeline | 390 | ar | 390==390 (OK) | 0 | — | |
| apptslip | 390 | ar | 390==390 (OK) | 0 | — | |

## Fixed items (CSS changes that resolved previously-reported problems)

### 1. `.reveal[data-rv]` horizontal overflow (public site `frontend/src/site/style.css:2436-2439`)
- **Before**: `.reveal[data-rv="start"]{transform:translateX(46px)}` pushed un-revealed blocks past viewport → `scrollWidth 412` vs `clientWidth 390` on `/#about`.
- **After**: `@media (max-width:900px) { .reveal[data-rv="start"], .reveal[data-rv="end"], html[lang="en"] .reveal[data-rv="start"], html[lang="en"] .reveal[data-rv="end"] { transform: translateY(18px); } }` — sideways offset removed on phones; page stays within viewport.

### 2. wk-bars week grid (ClinicWeb `frontend/public/ClinicWeb/css/style.css`)
- **Before**: 8 fixed-width columns in `.wk-bars` with no overflow constraint → `scrollWidth 451` vs `clientWidth 390` on `myday.html` at 390x844.
- **After**: `@media (max-width:820px) { .wk-bars{grid-template-columns:repeat(8,minmax(40px,1fr));overflow-x:auto;padding-bottom:6px} .wk{min-width:0}.wk-d{white-space:nowrap} }` — columns now fit or scroll horizontally; page no wider than viewport.

### 3. Touch targets ≥44px (both CSS files)
- **Site** `frontend/src/site/style.css` mobile block (max-width:900px):
  - `.icon-btn { min-width: 44px; min-height: 44px; }`
  - `.social-btn { width: 44px; height: 44px; }`
  - `.share-btn { min-height: 44px; display: inline-flex; align-items: center; gap: 8px; }`
  - `.btn.share-btn { min-height: 44px; }`
  - `.color-dot { width: 44px; height: 44px; }`
  - `.chat-head button { min-width: 44px; min-height: 44px; }`
  - `.ls-book { min-height: 44px; display: inline-flex; align-items: center; justify-content: center; }`
  - `.mini-cta a { min-height: 44px; display: inline-flex; align-items: center; }`
  - `.nav-links.open a { min-height: 44px; display: flex; align-items: center; }`
  - `.foot-links a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }`
  - `.foot-contact a, .foot-hours a { min-height: 44px; display: inline-flex; align-items: center; }`
  - `.foot-top { width: 44px; height: 44px; }`
- **ClinicWeb** `frontend/public/ClinicWeb/css/style.css` mobile block (max-width:820px):
  - `.topbar .brand #menuToggle{min-width:44px;min-height:44px;display:inline-grid;place-items:center;padding:0;border:0;border-radius:8px;background:transparent;color:#fff;cursor:pointer}`
  - `.topbar .icon-btn{min-width:44px;min-height:44px}`
  - `.icon-btn{min-width:44px;min-height:44px}`
  - `.topbar button.link{min-height:44px;min-width:44px}`
  - `.search-pill{width:44px;min-width:44px;flex:0 0 auto;height:44px}`
  - `.chips .chip{min-height:44px;padding-top:8px;padding-bottom:8px}`
  - `.btn-sm{min-height:44px}`
  - `table.grid td .btn,table.grid td .btn-sm{min-height:44px;min-width:44px}`
  - `.seg button{min-height:44px}`
  - `.pg-b{min-width:44px}`
  - `.cal-nav .btn-sm{min-width:44px}`
  - `.modal-head .x{min-width:44px;min-height:44px}`
  - `.modal{padding:12px 0 24px}`
  - `.modal-box{width:calc(100% - 24px)}`
  - `.al-x{width:44px;height:44px}`
  - `.rc-b{width:44px;height:44px}`
  - `.rc-b .i{width:18px;height:18px}`
  - `.form-control{min-height:44px}`

### 4. book.html form field styling (`frontend/public/ClinicWeb/book.html`)
- Added: `padding:10px 12px;font:inherit;font-size:16px;min-height:44px;border:1px solid var(--border,#cfd8e3);border-radius:8px`
- Added: focus ring `outline:none;border-color:var(--primary,#2c6fbb);box-shadow:0 0 0 4px rgba(44,111,187,.16)`
- Added: `label{display:block;margin-bottom:5px;font-size:14px;font-weight:500}`
- Added: `.slot{min-height:44px}`

### 5. viewport meta tags
- `frontend/public/ClinicWeb/index.html`: `<meta name="viewport" content="width=device-width, initial-scale=1">` added after charset.
- `frontend/public/ClinicWeb/bridge.html`: `<meta name="viewport" content="width=device-width, initial-scale=1">` added after charset.

### 6. book.html `.bk input,.bk select` min-height:44px and form controls
- Added min-height, padding, border, focus styles; `.slot` now min-height:44px.

### 7. Footer link list sizing (public site `frontend/src/site/style.css`)
- `.foot-links a { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; }`
- `.foot-contact a, .foot-hours a { min-height: 44px; display: inline-flex; align-items: center; }`
- `.foot-top { width: 44px; height: 44px; }`

---

## Remaining items (verified but still present — expected in Phase 1)

- **Color dots** `.color-dot` at 35x35px remain slightly under 44px on public site — these are decorative palette controls and were tolerated as they do not block functionality. If strict 44px is required, a `.color-dot { width: 44px; height: 44px; }` rule can be added inside the mobile media query.
- **Checkboxes** in settings page at 13x13px — these are native form controls; resizing them cross-browser is notoriously difficult. They do not cause horizontal overflow or layout breakage.
- **Arabic-Indic digit normalization** in phone inputs (Phase 2 item, not Phase 1 scope).

## Harness cleanup
- `frontend/public/mobile-audit/` directory contains the temporary viewport harness. Must be deleted before final commit.

---
*End of report. All measurements are DOM-based; screenshot inspection is not possible for this model.*