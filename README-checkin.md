# Refettorio Harlem — Guest Check-In App (Phase 2)

A tablet app for the front door. A signed-in staff member or volunteer checks in each guest as they walk in — name, zip code, dining in or takeaway, and age range. Name, zip code and age range are optional in every service mode. Each check-in takes under 15 seconds.

The data goes to the same Google Sheet used by the WhatsApp bot, in a new "Guest Log" tab.

---

## Setup (5 steps)

### Step 1 — Make sure Phase 1 is working

The check-in app runs on the same server as the WhatsApp bot. If the bot is already deployed on Railway, you're good — skip to Step 3.

If not, follow the main README to get the bot running first.

### Step 2 — Create the Guest Log tab

The server creates the "Guest Log" tab automatically on startup. Just restart the server (or redeploy on Railway) and the tab will appear in your Google Sheet.

### Step 2b — Set up staff sign-in

The check-in page and its APIs require a staff sign-in (see **Staff sign-in** below). Set `SESSION_SECRET` and `STAFF_USERS` before opening the app on the tablet, or the page will show "Staff sign-in has not been set up".

### Step 3 — Open the app on the tablet

On the tablet's Chrome browser, go to:

```
https://YOUR-RAILWAY-URL.railway.app/checkin
```

Replace `YOUR-RAILWAY-URL` with your actual Railway URL.

You'll be sent to the sign-in page first. Sign in with a staff account and you'll land on the check-in screen. Bookmark this page for easy access.

### Step 4 — Set up kiosk mode (Android tablet)

This locks the tablet to just the check-in screen so guests can't accidentally navigate away.

1. Open Chrome on the tablet
2. Go to your check-in URL
3. Tap the three dots menu (top right) → **Add to Home screen** → **Add**
4. Open the app from the home screen — it will run in full-screen mode

**For extra lockdown (optional):**
- Go to **Settings** → **Security** → **Screen pinning** → turn it on
- Open the check-in app from Recent Apps, tap the pin icon
- The tablet is now locked to this app until you enter your PIN

### Step 5 — Test it

1. Pick a service type, then (for Restaurant or Both) Dining In or Taking Away. Name, zip and age are optional — fill them in if the guest shares them
2. After the last tap, the screen flashes green and resets instantly
3. Check the Google Sheet — a new row should appear in the "Guest Log" tab

---

## How It Works

1. Volunteer taps through the questions for each guest. Only the service type and, for Restaurant/Both, Dining In / Taking Away are required
2. After the last selection, it auto-submits and resets — no confirm button needed
3. The guest count at the top updates with each check-in
4. If wifi drops, submissions queue automatically and sync when wifi returns
5. A "queued" indicator appears at the bottom if submissions are waiting to sync

---

## If Wifi Goes Out

Don't worry — the app keeps working. Submissions are saved on the tablet and sent to the Google Sheet automatically when wifi comes back. You'll see a red "Offline" banner at the top and a "queued" count at the bottom right.

Just keep checking in guests as normal.

---

## Changing the Zip Code Options

The zip codes are set directly in `checkin.html`. Look for the buttons that say `data-zip="10027"` etc. To change them:

1. Open `checkin.html` in a text editor
2. Find the zip code buttons (search for `data-zip`)
3. Change the numbers to whatever zip codes you need
4. Save the file and redeploy

---

## Google Sheet: Guest Log Tab

| Column | What it shows |
|---|---|
| Timestamp | When the check-in happened |
| Name | First name (or blank if skipped) |
| Zip Code | Selected zip code (blank if skipped) |
| Visit Type | "Dining In" or "Taking Away" |
| Age Range | "Under 18", "18-59", or "60+" (blank if skipped) |

---

## Staff sign-in

The check-in page (`/checkin`) and every check-in API (`/api/checkin`, `/api/checkin/pantry`, `/api/checkin/both`, `/api/checkin/guests`, `/api/checkin/count`) require a staff sign-in. Signed-out visitors to the page are sent to `/login`; API calls without a valid sign-in get `401`. The WhatsApp webhook (`/webhook`) and the health check (`/`) are unchanged.

There's no database: staff accounts live in an environment variable as password **hashes** (never plain passwords), and sign-ins are kept in a signed, HttpOnly cookie. This works the same on Vercel and Railway.

### Environment variables

| Variable | Required | What it is |
|---|---|---|
| `SESSION_SECRET` | Yes | Random string, at least 32 characters, used to sign sign-in cookies. Generate with `npm run gen-session-secret`. Changing it signs everyone out. |
| `STAFF_USERS` | Yes | Comma-separated staff accounts, each `username:hash`. Create entries with `npm run hash-password`. |
| `SESSION_TTL_HOURS` | No | How long a sign-in lasts (default `12`). |

If `SESSION_SECRET` or `STAFF_USERS` is missing, the check-in page and APIs stay **locked** (fail closed) and the server logs what's missing. The WhatsApp bot keeps working.

### Adding a staff account

1. On your laptop, in this repo: `npm install`, then `npm run hash-password`
2. Enter a username and a password (10+ characters). The password isn't shown or saved.
3. Copy the printed line (e.g. `maria:scrypt.AbC…`) and append it to `STAFF_USERS` in Vercel/Railway, separated from existing entries by a comma
4. Redeploy (Vercel) or let Railway restart

A shared front-desk account (e.g. `frontdesk`) works fine for the tablet; individual accounts make it easy to remove one person's access.

### Removing access / changing a password

- **Remove someone:** delete their entry from `STAFF_USERS` and redeploy. Their existing sign-in stops working immediately.
- **Change a password:** run `npm run hash-password` again for the same username and replace their entry. Old sign-ins for that user stop working.
- **Sign everyone out:** change `SESSION_SECRET`.

### On the tablet

Sign in once; the sign-in lasts `SESSION_TTL_HOURS` (12 by default). When it expires, the tablet goes back to the sign-in page. Any check-ins queued offline stay saved on the tablet and sync after signing in again. There's a small **Sign out** button in the top-right corner.

After 10 wrong passwords for the same username, sign-in is paused for 15 minutes.
