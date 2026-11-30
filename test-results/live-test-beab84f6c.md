# Live test — build beab84f6c

- Site: https://refettorio-bot.columbia-software-solutions.workers.dev
- Build confirmed via `x-app-build: beab84f6c` header (2026-11-30 ~23:50 UTC)
- Tool: Playwright (pre-installed Chromium) + fetch. Marker prefix `CSSTESTBBFF5E20`.
- Raw results: `beab84f6c/results.json`, cleanup output: `beab84f6c/cleanup.json`

**Result: 19/19 checks passed. No browser console errors. Cleanup done; sheet back to baseline.**

| # | Check | Result | Evidence |
|---|---|---|---|
| a1 | Signed out `/checkin` → app `/login` (not Cloudflare Access) | PASS | 302 → `/login?next=%2Fcheckin`, page has the app's username/password form |
| a2 | `GET /api/checkin/count` signed out | PASS | 401 |
| a3 | `POST /api/checkin {}` signed out | PASS | 401 |
| b1 | Wrong password | PASS | Redirect to `/login?error=invalid`, message "That username and password did not match. Please try again.", no cookies set |
| b2 | Correct login | PASS | Lands on `/checkin`; cookie `refettorio_session` (HttpOnly, Secure, SameSite=Strict) |
| c | Baseline count | PASS | `{"count":0}` |
| d | Layout iPhone 13 (390x664) | PASS | Check In button y 594–654, no horizontal overflow — `beab84f6c/layout-iphone13.png` |
| d | Layout Pixel 5 (393x727) | PASS | Button y 657–717, no overflow — `beab84f6c/layout-pixel5.png` |
| d | Layout 1440x900 | PASS | Button y 830–890, no overflow — `beab84f6c/layout-desktop1440.png` |
| e | Restaurant, age 60+, 2 meals | PASS | Toast "✓ CSSTESTBBFF5E20 Restaurant — 2 meals"; queue empty after ~6.5 s — `beab84f6c/restaurant-toast.png` |
| f | Pantry, then Both | PASS | Toasts "… Pantry — 1 bag", "… Both — 1 meal, 1 bag"; queue empty after ~7.5 s |
| g | Undo within 5 s | PASS | Toast "Check-in undone"; 0 POSTs carried the Undo name; count 4 → 4 |
| g2 | Undo never reached sheet | PASS | Name absent from `/api/checkin/guests` |
| h | Laptop: click name, type, click age, Enter | PASS | Toast "✓ CSSTESTBBFF5E20 Enter — 1 meal"; queue emptied |
| i | Autocomplete returning guest | PASS | Typing "CSSTESTBBFF5E20 Res" suggests "CSSTESTBBFF5E20 Restaurant · 60+" — `beab84f6c/autocomplete.png` |
| j | Duplicate id POSTed twice | PASS | 200 / 200 (`{"ok":true}` both); count 5 → 6 (+1 only) |
| k | Count = baseline + 6 | PASS | 0 → 6 (no concurrent real check-ins observed) |
| l | `/api/checkin/guests` contains markers | PASS | Restaurant, Pantry, Both, Enter, Dup all present |
| m | Sign out | PASS | Button → `/login`; `/checkin` then redirects to `/login`; count API 401 |

## Cleanup

`POST /__css-test-cleanup` with prefix `CSSTESTBBFF5E20` → 200
`{"ok":true,"deleted":{"Guest Log":4,"Pantry Guest Log":2}}`

That matches what was written: Guest Log = Restaurant, Both, Enter, Dup (4); Pantry Guest Log = Pantry, Both (2).
After cleanup (signed in again): count `{"count":0}` = baseline; `/api/checkin/guests` contains no marker names.

## Notes / anything odd

- Nothing failing. Baseline was 0, so no real check-ins happened during the run (it was late evening in NYC).
- The pantry-only toast says "1 bag" (no meals), as expected for Pantry mode.
- A send takes ~6.5 s end to end (5 s Undo window plus sending).
