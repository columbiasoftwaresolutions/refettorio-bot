# Live test: build be3fd33b (redesigned guest check-in)

- **Site:** https://refettorio-bot.columbia-software-solutions.workers.dev
- **Date:** 2026-12-01, automated with Playwright and the pre-installed Chromium (iPhone 13, Pixel 5, desktop 1440×900 @2x)
- **Test marker:** every guest name started with `CSSTEST15ED1FD0`. All test rows were deleted afterwards.
- **Result: 28 / 28 checks passed, 1 note (fonts). Cleanup succeeded.**

| # | Check | Result | Evidence |
|---|---|---|---|
| 1a | Build header | PASS | `x-app-build: be3fd33b` |
| 1b | Sign-in logo rendered | PASS | `img.logo` naturalWidth 480 × 194, alt "Refettorio Harlem" |
| 1c | Red SIGN IN button | PASS | text "SIGN IN", background rgb(187, 14, 28) |
| 1d | Tagline | PASS | "Nourishing planet and people" (shown uppercase) |
| 2a | Wrong password shows error | PASS | `/login?error=invalid&next=%2Fcheckin`, "That username and password did not match. Please try again." |
| 2b | Real login → /checkin | PASS | landed on `/checkin` |
| 3a | Header logo rendered | PASS | `.brand img` naturalWidth 480 |
| 3b | Navy TODAY count | PASS | "TODAY 0", background rgb(14, 17, 75), white text |
| 3c | Sign out | PASS | "Sign out" button visible |
| 3d | Favicon link | PASS | `<link rel="icon" type="image/png" href="data:image/png;base64,…">` |
| 3e | Fonts | NOTE | body `font-family: Montserrat, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`; `document.fonts.check('16px Montserrat')` = **true**. Google Fonts loaded in this sandbox, so Montserrat is in use (no fallback). |
| 4 | iPhone 13 layout (Restaurant) | PASS | Check In bottom 654 ≤ viewport 664, scrollY 0; scrollWidth 390 = clientWidth 390 |
| 4 | Pixel 5 layout | PASS | Check In bottom 717 ≤ 727; scrollWidth 393 = 393 |
| 4 | Desktop layout | PASS | Check In bottom 890 ≤ 900; scrollWidth 1440 = 1440 |
| 5 | Baseline count | PASS | `/api/checkin/count` = 0, header 0 (no real check-ins yet today) |
| 5a | Restaurant (60+, 2 meals, Dining In) | PASS | toast "✓ CSSTEST15ED1FD0 Rest — 2 meals" |
| 5b | Pantry (Kids +1) | PASS | toast "✓ CSSTEST15ED1FD0 Pantry — 1 bag" |
| 5c | Both | PASS | toast "✓ CSSTEST15ED1FD0 Both — 1 meal, 1 bag" |
| 5d | Queue empties | PASS | `refettorio_checkin_queue` length 0 |
| 5e | Count +5 | PASS | 0 → 5 (API and header) |
| 6 | Desktop: name, age click, Enter | PASS | toast "✓ CSSTEST15ED1FD0 Enter — 1 meal"; count 6 |
| 7 | Undo sends nothing | PASS | Undo tapped about 1 s after submit; toast "Check-in undone"; 0 POSTs carrying the Undo name over the next 8 s; count stayed 6 |
| 8 | Autocomplete | PASS | typing "CSSTEST15ED1FD0 Re" suggested "CSSTEST15ED1FD0 Rest · 60+" |
| 9a | Offline: banner and queue | PASS | red banner (rgb 187,14,28) "Offline: check-ins are saved on this device…"; queue length 1 after 7 s; header showed 7 |
| 9b | Back online: it sends | PASS | queue emptied, banner gone, API count 7 |
| 10 | Sign out → 401 | PASS | landed on `/login`; `/api/checkin/count` 401, `/api/checkin/guests` 401 |
| 11 | No browser console errors | PASS | 0 console errors and 0 page errors in any context. The only failed request was the test's own last `/login` navigation, cancelled (ERR_ABORTED) when the verifier context closed. That came from the test harness, not the app. |

## Cleanup

`POST /__css-test-cleanup` with prefix `CSSTEST15ED1FD0` returned HTTP 200 with
`{"Guest Log": 4, "Pantry Guest Log": 2}`.
That matches what was created: Rest, Both, Enter and Offline in Guest Log, plus Pantry and Both in Pantry Guest Log. The Undo entry never reached the sheet.

After signing in again, the count was back to **0**, the same as the baseline, and `/api/checkin/guests` contained **0** marker names. The verification session then signed out.

## Anything odd

Nothing failed. Minor observations:
- The count stayed exactly in step with the test. The baseline was 0, so no real check-ins happened during the run.
- Screenshots are in `test-results/be3fd33b/`. Raw results are in `results.json`, and font details are in `fonts.json`.
