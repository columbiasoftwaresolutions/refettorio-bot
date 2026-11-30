const path = require('path');
const express = require('express');
const {
  COOKIE_NAME,
  DUMMY_HASH,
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

// ZIP code and age range are optional in every service mode: missing, null or
// blank values are stored as an empty cell.
function optionalString(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

function createApp({ config, sheets, parseMessage, authConfig, log = console }) {
  const app = express();
  const pending = new Map();
  const loginLimiter = createLoginLimiter();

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
    res.sendFile(path.join(__dirname, 'login.html'));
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
    const ok = verifyPassword(password, stored || DUMMY_HASH) && Boolean(stored);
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
    res.sendFile(path.join(__dirname, 'checkin.html'));
  });

  // Every /api/checkin* route requires a signed-in staff member.
  app.use('/api/checkin', staffApi, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // API: submit a restaurant guest check-in
  app.post('/api/checkin', async (req, res) => {
    const { name, zipCode, visitType, ageRange, children, meals, firstVisit, timestamp } = req.body || {};

    try {
      await sheets.appendGuestLog(config.sheets.serviceAccount, config.sheets.id, {
        name: name || '',
        zipCode: optionalString(zipCode),
        visitType: visitType || '',
        ageRange: optionalString(ageRange),
        children: children || 0,
        meals: meals ?? 1,
        firstVisit: firstVisit || false,
        timestamp: timestamp || new Date().toISOString(),
      });
      log.log('[checkin] restaurant check-in saved');
      res.json({ ok: true });
    } catch (err) {
      log.error('Guest check-in error:', safeError(err));
      res.status(500).json({ ok: false, error: 'Failed to write to sheet' });
    }
  });

  // API: submit a pantry guest check-in
  app.post('/api/checkin/pantry', async (req, res) => {
    const { name, zipCode, ageRange, children, bags, firstVisit, timestamp } = req.body || {};

    try {
      await sheets.appendPantryGuestLog(config.sheets.serviceAccount, config.sheets.id, {
        name: name || '',
        zipCode: optionalString(zipCode),
        ageRange: optionalString(ageRange),
        children: children || 0,
        bags: bags ?? 1,
        firstVisit: firstVisit || false,
        timestamp: timestamp || new Date().toISOString(),
      });
      log.log('[checkin] pantry check-in saved');
      res.json({ ok: true });
    } catch (err) {
      log.error('Pantry check-in error:', safeError(err));
      res.status(500).json({ ok: false, error: 'Failed to write to sheet' });
    }
  });

  // API: submit a both (restaurant + pantry) guest check-in
  app.post('/api/checkin/both', async (req, res) => {
    const { name, zipCode, visitType, ageRange, children, meals, bags, firstVisit, timestamp } = req.body || {};

    try {
      await sheets.appendBothLogs(config.sheets.serviceAccount, config.sheets.id, {
        name: name || '',
        zipCode: optionalString(zipCode),
        visitType: visitType || '',
        ageRange: optionalString(ageRange),
        children: children || 0,
        meals: meals ?? 1,
        bags: bags ?? 1,
        firstVisit: firstVisit || false,
        timestamp: timestamp || new Date().toISOString(),
      });
      log.log('[checkin] restaurant+pantry check-in saved');
      res.json({ ok: true });
    } catch (err) {
      log.error('Both check-in error:', safeError(err));
      res.status(500).json({ ok: false, error: 'Failed to write to sheet' });
    }
  });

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

  app.post('/webhook', async (req, res) => {
    const rawMessage = (req.body.Body || '').trim();
    const from = req.body.From || 'unknown';

    log.log(`[${new Date().toISOString()}] Message from ${from}: ${rawMessage}`);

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
          log.error('Sheets error:', err);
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
        }).catch((e) => log.error('Failed to write raw log:', e));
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
      log.error('Parser error:', err);
      await sheets.logRaw(config.sheets.serviceAccount, config.sheets.id, {
        phoneNumber: from,
        rawMessage,
        parsedOk: false,
        notes: `Parser error: ${err.message}`,
      }).catch((e) => log.error('Failed to write raw log:', e));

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
      log.error('Raw log error:', err);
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

module.exports = { createApp, buildSummary, escapeXml, safeError, optionalString };
