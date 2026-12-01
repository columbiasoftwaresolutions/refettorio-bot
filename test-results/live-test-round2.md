# Live test, round 2 (Refettorio Harlem check-in)

- Site: https://refettorio-bot.columbia-software-solutions.workers.dev, build `x-app-build: beab84f6c`
- Run: 2026-12-01 ~02:20 UTC, Playwright + pre-installed Chromium (iPhone 13, Pixel 5, 1440x900 desktop)
- Test names all started with `CSSTEST086C3221`. Credentials and the cleanup token are left out of this report on purpose.
- Raw results: `round2-raw.json`. Screenshots: `round2/`.

| # | Check | Result | Evidence |
|---|---|---|---|
| A | Old `css-test` login rejected | PASS | POST /login → 303 to `/login?error=invalid&next=%2Fcheckin`, 0 Set-Cookie headers |
| B | Real login, iPhone 13 + desktop, cookie flags | PASS | 303 → /checkin on both (plus Pixel 5). Cookie `refettorio_session`: `Max-Age=1209600` (14 days), `HttpOnly; Secure; SameSite=Strict`, Path=/ |
| C | Restaurant / Pantry / Both on iPhone 13 | PASS | Toasts: "✓ … Kids — 3 meals", "✓ … PantryKids — 1 bag", "✓ … Both — 1 meal, 1 bag". Queue emptied. Count 0 → 7 (+7) |
| D | Offline queue (desktop) | PASS | Red offline banner shown, 1 entry stayed queued, Today 7 → 8 while offline. Back online: sent, queue empty, server count 7 → 8 (+8 total) |
| E | Uncertain save (409 needsReview, faked in the browser) | PASS | Yellow "Review 1 uncertain save" button appeared. The form stayed usable (name editable, Check In enabled). "It's missing — send it again" sent it, the queue emptied, and the dialog closed by itself. Count 8 → 9 (+9 total) |
| F | Autocomplete by tap (iPhone 13) | PASS | Typing `CSSTEST086C3221 Ki` suggested `CSSTEST086C3221 Kids`. Tapping it filled the input exactly |
| G | Undo within 5 s | PASS | Toast "Check-in undone". 0 check-in POSTs in the 8 s after, queue empty, count unchanged (7 → 7) |
| H | Sign out | PASS | Landed on /login, then `/api/checkin/count` → 401 |
| I | Cleanup with wrong token | PASS | 404 |

## Cleanup
- `CSSTEST086C3221`: HTTP 200, deleted **Guest Log: 4**, **Pantry Guest Log: 2**. That matches the test data: restaurant rows Kids, Both, Offline and Review, plus pantry rows PantryKids and Both. The Undo entry was never written.
- `CSSTESTBBFF5E20`: HTTP 200, deleted Guest Log 0, Pantry Guest Log 0 (as expected).
- After signing in again: `/api/checkin/count` = 0, the same as the baseline of 0. `/api/checkin/guests` (200) has no `CSSTEST` names.

## Notes / anything odd
- Nothing failed. The baseline was 0 because there were no real check-ins yet today, so after cleanup the count matches exactly.
- E "not blocked": I checked that the form stays usable while the review button shows. I did not submit a second, separate check-in during the review.
- The Both check-in adds 1 to the Today count and writes one row to each log.
