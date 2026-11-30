const path = require('path');
const express = require('express');
const {
  COOKIE_NAME,
  getDummyHash,
  verifyPassword,
  createSessionToken,
  sessionCookieOptions,
  createLoginLimiter,
  safeNextPath,
  getSession,
  requireStaffApi,
  requireStaffPage,
} = require('./auth');

// In-memory store for pending confirmations, keyed by phone number
// Each entry: { parsed, rawMessage, timestamp }
const PENDING_TIMEOUT_MS = 10 * 60 * 1000;

// Error details that are safe to log: never the request config/body, which for
// Google Sheets calls contains the guest row (name, ZIP, age).
function safeError(err) {
  if (!err || typeof err !== 'object') return String(err);
  const out = { name: err.name, message: err.message };
  if (err.code !== undefined) out.code = err.code;
  const status = err.status ?? err.response?.status;
  if (status !== undefined) out.status = status;
  return out;
}

const AGE_RANGES = ['Under 18', '18-59', '60+'];
const VISIT_TYPES = ['Dining In', 'Taking Away'];
const MAX_NAME_LENGTH = 80;
const MAX_BACKDATE_MS = 30 * 24 * 60 * 60 * 1000; // offline queue can hold entries for a while
const MAX_FUTURE_MS = 10 * 60 * 1000;             // allow for a tablet clock that's a bit fast

function optionalString(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function oneOf(value, allowed) {
  const str = optionalString(value);
  return allowed.includes(str) ? str : '';
}

function clampInt(value, { min, max, fallback }) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

// Use the tablet's timestamp (so check-ins queued offline keep their real time),
// but only if it is a real date within a sensible window; otherwise use now.
function checkinTimestamp(value, now = Date.now()) {
  const t = typeof value === 'string' || typeof value === 'number' ? new Date(value).getTime() : NaN;
  if (!Number.isFinite(t) || t > now + MAX_FUTURE_MS || t < now - MAX_BACKDATE_MS) {
    return new Date(now).toISOString();
  }
  return new Date(t).toISOString();
}

// Every check-in field is optional. Unknown or out-of-range values are dropped
// or clamped rather than rejected, so a tablet's offline queue never gets stuck
// on one bad entry. ZIP codes are no longer collected.
function normalizeCheckin(body) {
  const b = body && typeof body === 'object' ? body : {};
  return {
    name: optionalString(b.name).slice(0, MAX_NAME_LENGTH),
    zipCode: '',
    visitType: oneOf(b.visitType, VISIT_TYPES),
    ageRange: oneOf(b.ageRange, AGE_RANGES),
    children: clampInt(b.children, { min: 0, max: 30, fallback: 0 }),
    meals: clampInt(b.meals, { min: 0, max: 200, fallback: 1 }),
    bags: clampInt(b.bags, { min: 0, max: 30, fallback: 1 }),
    firstVisit: b.firstVisit === true || b.firstVisit === 'true',
    timestamp: checkinTimestamp(b.timestamp),
  };
}

// Remembers check-in IDs the tablet sent so a retry (e.g. the response was lost
// on bad wifi) doesn't write a second row. Best-effort: per server instance.
function createDedupe(limit = 5000) {
  const done = new Set();
  const inFlight = new Map();
  return async function once(id, work) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return work();
    if (done.has(id)) return 'duplicate';
    if (inFlight.has(id)) return inFlight.get(id);
    const p = (async () => {
      const result = await work();
      done.add(id);
      if (done.size > limit) done.delete(done.values().next().value);
      return result;
    })();
    inFlight.set(id, p);
    try {
      return await p;
    } finally {
      inFlight.delete(id);
    }
  };
}

function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "frame-ancestors 'none'",
  });
  next();
}

// "whatsapp:+12125551234" → "whatsapp:+1•••••1234" for logs
function maskPhone(from) {
  return String(from || 'unknown').replace(/\d(?=\d{4})/g, '•');
}

// Optional: verify the webhook request really came from Twilio.
function createTwilioCheck({ authToken, enabled, webhookUrl }, log) {
  if (!enabled) return (req, res, next) => next();
  if (!authToken) {
    log.error('❌ TWILIO_VALIDATE_SIGNATURE is on but TWILIO_AUTH_TOKEN is missing; rejecting webhook calls.');
  }
  const twilio = require('twilio');
  return (req, res, next) => {
    const url = webhookUrl || `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}${req.originalUrl}`;
    const ok = authToken && twilio.validateRequest(authToken, req.get('x-twilio-signature') || '', url, req.body || {});
    if (!ok) {
      log.warn('[webhook] rejected request with an invalid Twilio signature');
      return res.status(403).type('text/plain').send('Forbidden');
    }
    next();
  };
}

// On a Cloudflare Worker there's no filesystem: the Worker hands the pages'
// HTML to the app as app.locals.pages. On Node/Vercel they're read from disk.
function sendPage(app, res, name) {
  const html = app.locals.pages && app.locals.pages[name];
  if (html) return res.type('html').send(html);
  res.sendFile(path.join(__dirname, `${name}.html`));
}

function createApp({ config, sheets, parseMessage, authConfig, log = console }) {
  const app = express();
  const pending = new Map();
  const loginLimiter = createLoginLimiter();
  const once = createDedupe();
  const twilioCheck = createTwilioCheck(config.twilio || {}, log);

  app.disable('x-powered-by');
  app.use(securityHeaders);

  const staffApi = requireStaffApi(authConfig);
  const staffPage = requireStaffPage(authConfig);

  // Twilio sends URL-encoded form data; the login form does too.
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());

  // Operational logging for check-in routes: method, route, status, timing.
  // Deliberately no bodies or query strings — they carry guest details.
  app.use(['/api/checkin', '/checkin', '/login', '/logout'], (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      log.log(`[http] ${req.method} ${req.baseUrl}${req.path === '/' ? '' : req.path} ${res.statusCode} ${Date.now() - start}ms`);
    });
    next();
  });

  // Health check
  app.get('/', (req, res) => {
    res.send('Refettorio bot is running.');
  });

  // ─── Staff sign-in ──────────────────────────────────────────────────────────

  app.get('/login', (req, res) => {
    if (authConfig.enabled && getSession(req, authConfig)) {
      return res.redirect(302, safeNextPath(req.query.next));
    }
    res.set('Cache-Control', 'no-store');
    sendPage(app, res, 'login');
  });

  app.post('/login', (req, res) => {
    const body = req.body || {};
    const next = safeNextPath(body.next);
    const back = (error) => res.redirect(303, `/login?error=${error}&next=${encodeURIComponent(next)}`);

    if (!authConfig.enabled) return back('config');

    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const limiterKey = `${req.ip}|${username}`;

    if (loginLimiter.isBlocked(limiterKey)) {
      log.warn('[auth] sign-in temporarily blocked after repeated failures');
      return back('locked');
    }

    const stored = authConfig.users.get(username);
    // Always run scrypt so unknown usernames are not distinguishable by timing.
    const ok = verifyPassword(password, stored || getDummyHash()) && Boolean(stored);
    if (!ok) {
      loginLimiter.recordFailure(limiterKey);
      log.warn('[auth] failed sign-in attempt');
      return back('invalid');
    }

    loginLimiter.reset(limiterKey);
    res.cookie(COOKIE_NAME, createSessionToken(username, authConfig), sessionCookieOptions(req, authConfig));
    res.redirect(303, next);
  });

  app.post('/logout', (req, res) => {
    const { maxAge, ...opts } = sessionCookieOptions(req, authConfig);
    res.clearCookie(COOKIE_NAME, opts);
    res.redirect(303, '/login');
  });

  // ─── Guest Check-In (Phase 2) — staff only ─────────────────────────────────

  app.get('/checkin', staffPage, (req, res) => {
    res.set('Cache-Control', 'no-store');
    sendPage(app, res, 'checkin');
  });

  // Every /api/checkin* route requires a signed-in staff member.
  app.use('/api/checkin', staffApi, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Check-in submit endpoints. Restaurant, Pantry and Both share the same
  // fields; every field is optional.
  const submitRoutes = [
    ['/api/checkin', 'restaurant', 'appendGuestLog', 'Guest check-in error:'],
    ['/api/checkin/pantry', 'pantry', 'appendPantryGuestLog', 'Pantry check-in error:'],
    ['/api/checkin/both', 'restaurant+pantry', 'appendBothLogs', 'Both check-in error:'],
  ];

  for (const [route, label, writer, errorLabel] of submitRoutes) {
    app.post(route, async (req, res) => {
      const entry = normalizeCheckin(req.body);
      const id = req.body && req.body.id;
      try {
        const result = await once(id, () => sheets[writer](config.sheets.serviceAccount, config.sheets.id, entry));
        log.log(result === 'duplicate'
          ? `[checkin] ${label} check-in already saved (retry ignored)`
          : `[checkin] ${label} check-in saved`);
        res.json({ ok: true });
      } catch (err) {
        log.error(errorLabel, safeError(err));
        res.status(500).json({ ok: false, error: 'Failed to write to sheet' });
      }
    });
  }

  // API: get guest history for autocomplete
  app.get('/api/checkin/guests', async (req, res) => {
    try {
      const guests = await sheets.getGuestHistory(config.sheets.serviceAccount, config.sheets.id);
      log.log(`[checkin] guest history returned ${guests.length} entries`);
      res.json({ guests });
    } catch (err) {
      log.error('Guest history error:', safeError(err));
      res.json({ guests: [] });
    }
  });

  // API: get today's guest count
  app.get('/api/checkin/count', async (req, res) => {
    try {
      const count = await sheets.getGuestCountToday(config.sheets.serviceAccount, config.sheets.id);
      res.json({ count });
    } catch (err) {
      log.error('Guest count error:', safeError(err));
      res.status(500).json({ count: 0 });
    }
  });

  // ─── Twilio webhook (WhatsApp meal-logging bot) ────────────────────────────

  app.post('/webhook', (req, res, next) => {
    // The WhatsApp bot isn't served from the Cloudflare Worker (it stays on its
    // existing host), so the webhook doesn't exist there.
    if (process.env.CLOUDFLARE_WORKER === '1') return res.sendStatus(404);
    next();
  }, twilioCheck, async (req, res) => {
    const body = req.body || {};
    const rawMessage = String(body.Body || '').trim();
    const from = String(body.From || 'unknown');

    log.log(`[webhook] message from ${maskPhone(from)} (${rawMessage.length} chars)`);

    // Always respond with TwiML
    const twiml = (msg) =>
      res.type('text/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<Response><Message>${escapeXml(msg)}</Message></Response>`);

    if (!rawMessage) {
      return twiml(
        "Hmm, I didn't catch that. You can log meals served, food rescue, pantry, or kitchen data — just text it naturally."
      );
    }

    // Check if user is responding to a pending confirmation
    const pendingEntry = pending.get(from);

    if (pendingEntry) {
      // Check if it's expired
      if (Date.now() - pendingEntry.timestamp > PENDING_TIMEOUT_MS) {
        pending.delete(from);
        // Fall through to parse as a new message
      } else if (rawMessage === '0') {
        // Confirm — log to sheets
        pending.delete(from);
        try {
          await sheets.logService(config.sheets.serviceAccount, config.sheets.id, pendingEntry.parsed, from);
        } catch (err) {
          log.error('Sheets error:', safeError(err));
          return twiml(
            "I understood your message, but had trouble saving it to the spreadsheet. Please try again in a moment."
          );
        }
        const summary = buildSummary(pendingEntry.parsed);
        return twiml(`✅ Logged for ${pendingEntry.parsed.date}! ${summary}`);
      } else if (rawMessage === '1') {
        // Cancel
        pending.delete(from);
        await sheets.logRaw(config.sheets.serviceAccount, config.sheets.id, {
          phoneNumber: from,
          rawMessage: pendingEntry.rawMessage,
          parsedOk: false,
          notes: 'Cancelled by user',
        }).catch((e) => log.error('Failed to write raw log:', safeError(e)));
        return twiml('❌ Cancelled. Send a new message whenever you\'re ready.');
      } else {
        // Neither 0 nor 1 — treat as a new message, discard old pending
        pending.delete(from);
      }
    }

    // Parse the new message
    let parsed = null;

    try {
      parsed = await parseMessage(rawMessage, config.anthropic.apiKey);
      parsed.logged_by = from;
    } catch (err) {
      log.error('Parser error:', safeError(err));
      await sheets.logRaw(config.sheets.serviceAccount, config.sheets.id, {
        phoneNumber: from,
        rawMessage,
        parsedOk: false,
        notes: `Parser error: ${err.message}`,
      }).catch((e) => log.error('Failed to write raw log:', safeError(e)));

      return twiml(
        "Sorry, I had trouble reading that message. Please try again, or contact your admin if this keeps happening."
      );
    }

    // Log raw message regardless of outcome
    try {
      await sheets.logRaw(config.sheets.serviceAccount, config.sheets.id, {
        phoneNumber: from,
        rawMessage,
        parsedOk: parsed.confidence !== 'low' && !parsed.clarification_needed,
        notes: parsed.clarification_needed || '',
      });
    } catch (err) {
      log.error('Raw log error:', safeError(err));
    }

    // Ask for clarification if needed
    if (parsed.clarification_needed) {
      return twiml(`Got it — just need one thing: ${parsed.clarification_needed}`);
    }

    if (parsed.confidence === 'low') {
      return twiml(
        "I parsed your message but wasn't fully confident about some numbers. Could you double-check and resend with a bit more detail?"
      );
    }

    // Store as pending and ask for confirmation
    pending.set(from, { parsed, rawMessage, timestamp: Date.now() });

    const summary = buildSummary(parsed);
    return twiml(`📋 Ready to log for ${parsed.date}: ${summary}\n\nReply 0 to confirm, 1 to cancel.`);
  });

  return app;
}

function buildSummary(parsed) {
  const parts = [];

  const ms = parsed.meals_served || {};
  if (ms.sitdown) parts.push(`${ms.sitdown} sit-down`);
  if (ms.takeaway) parts.push(`${ms.takeaway} takeaway`);
  const derived = (ms.sitdown ?? 0) + (ms.takeaway ?? 0);
  const totalMeals = ms.total ?? (derived > 0 ? derived : null);
  if (totalMeals) parts.push(`${totalMeals} total meals`);
  if (ms.adults) parts.push(`${ms.adults} adults`);
  if (ms.children) parts.push(`${ms.children} children`);
  if (ms.seniors) parts.push(`${ms.seniors} seniors`);

  const fr = parsed.food_rescue || {};
  if (fr.baldor_lbs) parts.push(`Baldor ${fr.baldor_lbs} lbs`);
  for (const src of fr.other_sources || []) {
    if (src.lbs) parts.push(`${src.name} ${src.lbs} lbs`);
  }

  const p = parsed.pantry || {};
  if (p.pantry_guests) parts.push(`${p.pantry_guests} pantry guests`);
  if (p.bags_distributed) parts.push(`${p.bags_distributed} bags`);
  if (p.avg_bag_weight_lbs) parts.push(`avg ${p.avg_bag_weight_lbs} lbs/bag`);

  const k = parsed.kitchen || {};
  if (k.meal_requests) parts.push(`${k.meal_requests} meal requests`);
  if (k.avg_plate_weight_lbs) parts.push(`avg plate ${k.avg_plate_weight_lbs} lbs`);

  if (fr.ingredient_budget_usd) parts.push(`$${fr.ingredient_budget_usd} budget`);

  return parts.length > 0 ? parts.join(', ') + '.' : 'Data recorded.';
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

module.exports = { createApp, buildSummary, escapeXml, safeError, optionalString, normalizeCheckin, checkinTimestamp, maskPhone };
