# Refettorio Harlem — Guest Check-In App

A check-in screen for the front door, for pantry days and dinner nights. It works on a laptop (e.g. MacBook Air), iPhone and Android phones or tablets, and several devices can be used at once.

A signed-in staff member or volunteer checks in each guest. **Every field is optional**, so in a rush it's just: name → age → meal count → **Check In** (or press **Enter**). The data goes to the same Google Sheet used by the WhatsApp bot.

---

## Setup

### Step 1 — Where it runs

The check-in app runs on a **Cloudflare Worker**:

```
https://refettorio-bot.columbia-software-solutions.workers.dev/checkin
```

The WhatsApp bot (`/webhook`) is not served from the Worker; it stays on its existing host. The old Vercel check-in link keeps its last version (Vercel Git deploys are turned off) until staff have switched over. See **Cloudflare deployment** below.

### Step 2 — Guest Log tabs

The server creates the "Guest Log" and "Pantry Guest Log" tabs automatically on startup.

### Step 3 — Set up staff sign-in

The check-in page needs a staff sign-in (see **Staff sign-in** below). Set `SESSION_SECRET` and `STAFF_USERS` before opening the app, or the page will say "Staff sign-in has not been set up".

### Step 4 — Open the app on each device

Go to `https://YOUR-APP-URL/checkin`, sign in, and bookmark it.

- **iPhone (Safari):** Share button → **Add to Home Screen**. It opens full-screen like an app.
- **Android (Chrome):** ⋮ menu → **Add to Home screen**. For a shared tablet, you can also turn on **Screen pinning** (Settings → Security) so guests can't leave the app.
- **Mac:** bookmark it in Safari or Chrome. Keyboard shortcuts below.

### Step 5 — Test it

1. Pick **Restaurant**, **Pantry** or **Both** (each device remembers its choice)
2. Tap **Check In** without filling anything in. You'll see "✓ Anonymous Guest — 1 meal"
3. After about 5 seconds, a row appears in the Google Sheet

---

## How it works

**Restaurant (dinner nights):** Name (optional) → Age (optional) → **Meals** (starts at 1; tap + for each extra meal) → Check In. Dining In / Taking Away is optional.

**Pantry:** Name (optional) → Age (optional) → **Bags** (starts at 1) → Check In.

**Both:** shows Meals and Bags.

**Kids and First visit** are optional extras at the bottom. In Restaurant/Both mode, kids' meals are added to the meal count (2 meals + 1 kid = 3 meals in the sheet), same as before.

- **Returning guests:** start typing a name and pick it from the list (tap it, or press Tab/↓ then Enter on a laptop). Their last age range fills in automatically.
- **Undo:** after each check-in, a message at the bottom shows what was saved, with an **Undo** button for 5 seconds. The check-in isn't sent until that time is up.
- **Today's count** (top right) is everyone checked in today across all devices: meals for restaurant guests, and 1 + kids for pantry guests. It refreshes every 30 seconds.
- **Clear** (or Esc on a laptop) empties the form without checking anyone in.

### Laptop keyboard shortcuts

| Key | What it does |
|---|---|
| **Enter** | Check in, from anywhere on the form (even right after clicking an age or meal button) |
| **Tab** in the name box | Pick the first matching returning guest |
| **↑ / ↓** in the name box | Move through matching guests; Enter picks one |
| **Esc** | Clear the form |

After each check-in the cursor goes straight back to the name box, ready for the next guest.

---

## If wifi goes out

Keep checking guests in. Check-ins are saved on the device and sent automatically when wifi comes back. You'll see a red **Offline** banner. If check-ins can't reach the sheet for a while (for example, a Google problem), a yellow banner shows how many are waiting. They keep retrying on their own.

Signing out with check-ins still waiting asks you to confirm first. They stay on the device and send after the next sign-in.

---

## Google Sheet columns

**Guest Log** (Restaurant and Both)

| Column | What it shows |
|---|---|
| Timestamp | When the check-in happened (New York time) |
| Name | First name, or "Anonymous Guest" |
| Zip Code | No longer collected. Blank for new check-ins; kept so older rows still line up |
| Visit Type | "Dining In", "Taking Away", or blank |
| Age Range | "Under 18", "18-59", "60+", or blank |
| Children | Number of kids |
| Meals | Total meals, including kids' meals |
| First Visit | "Yes" or blank |

**Pantry Guest Log** (Pantry and Both) has the same columns, minus Visit Type and Meals, plus **Bags**.

A "Both" check-in adds one row to each tab.

---

## Staff sign-in

The check-in page (`/checkin`) and every check-in API (`/api/checkin`, `/api/checkin/pantry`, `/api/checkin/both`, `/api/checkin/guests`, `/api/checkin/count`) require a staff sign-in. Signed-out visitors to the page are sent to `/login`; API calls without a valid sign-in get `401`. The WhatsApp webhook (`/webhook`) and the health check (`/`) are unchanged.

Staff accounts live in a secret as password **hashes** (never plain passwords), and sign-ins are kept in a signed, HttpOnly cookie. The Worker's Cloudflare Access application has a **bypass** policy, so Cloudflare doesn't ask staff for an email code; the app's own sign-in is the gate.

### Environment variables

| Variable | Required | What it is |
|---|---|---|
| `SESSION_SECRET` | Yes | Random string, at least 32 characters, used to sign sign-in cookies. Generate with `npm run gen-session-secret`. Changing it signs everyone out. |
| `STAFF_USERS` | Yes | Comma-separated staff accounts, each `username:hash`. Create entries with `npm run hash-password`. |
| `SESSION_TTL_HOURS` | No | How long a sign-in lasts (default `12`; the Cloudflare Worker sets `336` = 14 days in `wrangler.production.jsonc`). |

If `SESSION_SECRET` or `STAFF_USERS` is missing, the check-in page and APIs stay **locked** (fail closed) and the server logs what's missing. The WhatsApp bot keeps working.

### Adding a staff account

1. On your laptop, in this repo: `npm install`, then `npm run hash-password`
2. Enter a username and a password (10+ characters). The password isn't shown or saved.
3. Copy the printed line (e.g. `maria:scrypt.AbC…`) and append it to the existing `STAFF_USERS` value, separated by a comma
4. Save it on the Worker: `npx wrangler secret put STAFF_USERS -c wrangler.production.jsonc` and paste the whole comma-separated value. This takes effect immediately; no redeploy needed

A shared front-desk account (e.g. `frontdesk`) works fine for the tablet; individual accounts make it easy to remove one person's access.

### Removing access / changing a password

- **Remove someone:** delete their entry from `STAFF_USERS` and redeploy. Their existing sign-in stops working immediately.
- **Change a password:** run `npm run hash-password` again for the same username and replace their entry. Old sign-ins for that user stop working.
- **Sign everyone out:** change `SESSION_SECRET`.

### On the tablet

Sign in once; the sign-in lasts `SESSION_TTL_HOURS` (14 days on the Worker). When it expires, the tablet goes back to the sign-in page. Any check-ins queued offline stay saved on the tablet and sync after signing in again. There's a small **Sign out** button in the top-right corner.

After 10 wrong passwords for the same username, sign-in is paused for 15 minutes.

---

## Cloudflare deployment

The Worker is `refettorio-bot` in the Columbia Software Solutions Cloudflare account.

- **Deploy:** `npx wrangler deploy -c wrangler.production.jsonc --var APP_BUILD:<short id>` (needs a Cloudflare API token with *Workers Scripts: Edit* in `CLOUDFLARE_API_TOKEN`). Every response carries an `x-app-build` header, so you can confirm which version is live.
- **Secrets on the Worker:** `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `SESSION_SECRET`, `STAFF_USERS`. Set or change one with `npx wrangler secret put <NAME> -c wrangler.production.jsonc`.
- **Plain settings** (`CLOUDFLARE_WORKER`, `SESSION_TTL_HOURS`) are in `wrangler.production.jsonc`.
- **Duplicate protection:** each check-in carries an id. A Durable Object (`CheckinSubmission`) keeps a receipt per id, so a retried check-in is never written twice. If the connection drops mid-save and the server can't tell whether the row reached the Sheet, the device shows **Review uncertain saves**: staff check the Sheet and tap *It's in the Sheet* or *It's missing, send it again*.
- **"Both" check-ins** are written to the Guest Log and Pantry Guest Log in one atomic Sheets update.
- **Local run in the Workers runtime:** put test values in `.dev.vars` (git-ignored), then `npx wrangler dev -c wrangler.jsonc`.
- **Test cleanup route** (`POST /__css-test-cleanup`) is off unless a `CLEANUP_TOKEN` secret is set. When on, it only deletes rows whose name starts with a `CSSTEST…` marker. Delete the secret after an automated test (`npx wrangler secret delete CLEANUP_TOKEN -c wrangler.production.jsonc`).
- **Switching devices from the old Vercel link:** check-ins waiting offline are stored per website, so before switching a device, open the old link once with wifi and make sure nothing is waiting to send.
