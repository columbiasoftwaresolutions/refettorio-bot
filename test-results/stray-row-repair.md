# Stray test-row repair: Refettorio Harlem sheet

Endpoint: `POST /__css-test-cleanup` on https://refettorio-bot.columbia-software-solutions.workers.dev
Build header on every response: `x-app-build: bb9afdeb` (matches the expected build)
Target: 4 "Anonymous Guest" test rows (2 in "Guest Log", 2 in "Pantry Guest Log").

## 1. Dry run: 2026-12-01T03:06:41Z
HTTP 200
```json
{"ok":true,"dryRun":true,"rows":{"Guest Log":[12193,12194],"Pantry Guest Log":[3005,3006]}}
```
Exactly the 4 expected rows. The owner approved the real removal before it was sent.

## 2. Real removal (dryRun: false): 2026-12-01T21:12:40Z
HTTP 409
```json
{"ok":false,"error":"Guest Log: expected exactly 1 match for {\"tab\":\"Guest Log\",\"timestamp\":\"2026-12-01T03:03:13Z\",\"values\":[\"Anonymous Guest\",\"\",\"Dining In\",\"60+\",1,3,\"Yes\"]}, found 0"}
```
**Nothing was deleted by this request.** `deleteExactTailRows` (sheets.js) throws during matching, before any `batchUpdate`.

## 3. Verification dry run: 2026-12-01T21:12:44Z
HTTP 409, same error as step 2.

## Status: unresolved, needs a manual check
About 18 hours passed between steps 1 and 2. The tool only searches the last 10 rows of each tab, so a no-match result means one of two things:
- the test rows were already removed some other way, or
- real guest check-ins since 03:06Z pushed them out of the 10-row window.

This run can't tell which. No further removal attempts were made. Next step: look in the sheet for "Anonymous Guest" rows timestamped 2026-12-01 03:03Z (formerly Guest Log rows 12193–12194 and Pantry Guest Log rows 3005–3006). If they are still there, delete them by hand. Real guest rows must not be removed.
