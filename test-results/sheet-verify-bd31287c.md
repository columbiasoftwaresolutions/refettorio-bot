# Sheet verify run for bd31287c: STOPPED, 3 unmarked rows need manual removal

Build header confirmed: `x-app-build: bd31287c`.

## What happened
The three check-ins were submitted through the real UI (Playwright, 1440x900). Each POST returned 200 and the queue emptied. **But the guest names were lost.** After typing each name, the test script pressed Escape to close the suggestion list. No list was open, so the page treated Escape as its "Esc clears the form" shortcut (checkin.html:771) and wiped the name. The rows were saved as **"Anonymous Guest"** with no CSSTEST marker. **This was a bug in the test script, not in the app.**

## Unmarked test rows now in the real sheet (remove by hand)
| Tab | Time (New York, 30 Nov 2026) | Name | Values |
|---|---|---|---|
| Guest Log | 22:03:13 (UTC 2026-12-01T03:03:13.571Z) | Anonymous Guest | Age 60+, Meals 3, Children 1, Dining In, First visit yes |
| Pantry Guest Log | 22:03:20 (UTC 03:03:20.035Z) | Anonymous Guest | Age 18-59, Bags 2, Children 2 |
| Both (Guest Log + Pantry Guest Log) | 22:03:26 (UTC 03:03:26.403Z) | Anonymous Guest | Meals 1, Bags 1, no age/visit type |

So we expect 2 rows in Guest Log and 2 in Pantry Guest Log, at those times.

## Cleanup
- POST /__css-test-cleanup with prefix CSSTEST40B26F09 at 22:03:48 NY time: deleted Guest Log 0, Pantry Guest Log 0. That's expected because no marker rows exist. The prefix cleanup can't remove the Anonymous rows.
- Signed in again: /api/checkin/guests returned 2977 guests, 0 with the marker.

## Not done
- I didn't push `css-rows-written-bd31287c`, so the deploy session isn't checking for marker rows that don't exist.
- I didn't wait for `css-sheet-checked-bd31287c`.
- I didn't write more rows or try to delete the Anonymous rows another way, so no real guest row can be removed by mistake.
