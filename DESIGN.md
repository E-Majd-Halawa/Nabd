# Design — Nabd backend API

## Settings
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | /api/settings/brand | authenticated (any role) | Returns `{ name, logo, open, close }` |
| PUT | /api/settings/brand | `@Perm('manage')` | Full replace of brand settings; returns saved object + `outsideHours` |
| GET | /api/public/settings | `@Public` | Returns `{ name, open, close }` (no logo) |

## Notes
- `open`/`close` are integers 0–24 with `open < close`; otherwise 400 `invalid_hours`.
- `logo` is an empty string or a data URL `data:image/(png|jpeg|webp);base64,...` with decoded size ≤ 512 KB (SVG rejected).
- On PUT, `outsideHours` counts future active appointments now outside the new hours (informational).
- Broadcasts `doc:upsert { tbl: 'settings', doc: { key: 'brand', ... } }` to all roles after commit.

## Appointments pagination
- `GET /api/appointments` without `limit`/`cursor` returns a plain array (legacy, cap 1000, `Deprecation: true` header).
- With `limit` or `cursor`: returns `{ items, nextCursor }`. Stable order `date ASC, time ASC, id ASC`.
- `limit` default 100, max 500 (clamped). Cursor = base64url JSON `{ d, t, i }` of the last item; predicate `(date, time, id) > (:d, :t, :i)`.
- Malformed/tampered cursor -> 400 `bad_cursor`. Invalid status -> 400 `bad_status`. Doctor scoping forced.
- Index: `idx_appt_date_time_id` (date, time, id) + `idx_appt_patient_id`; EXPLAIN shows Index Scan (see report).
