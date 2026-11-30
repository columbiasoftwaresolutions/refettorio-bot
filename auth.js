// Staff sign-in for the guest check-in page and its APIs.
//
// Stateless by design so it works on Vercel serverless as well as a long-running
// server: staff accounts come from the STAFF_USERS env var (scrypt password
// hashes, never plaintext) and sessions are HMAC-signed cookies keyed by
// SESSION_SECRET. See README-checkin.md → "Staff sign-in" for setup.

const crypto = require('crypto');

const COOKIE_NAME = 'refettorio_session';
const DEFAULT_TTL_HOURS = 12;
const MIN_SECRET_LENGTH = 32;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 };
const SCRYPT_KEYLEN = 64;

// ─── Password hashing ─────────────────────────────────────────────────────────
// Stored format: scrypt.<salt base64url>.<hash base64url> — no characters that
// need quoting in shells, .env files, or hosting dashboards.

function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string');
  }
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return `scrypt.${salt.toString('base64url')}.${hash.toString('base64url')}`;
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split('.');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'base64url');
  const expected = Buffer.from(parts[2], 'base64url');
  if (salt.length === 0 || expected.length !== SCRYPT_KEYLEN) return false;
  const actual = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return crypto.timingSafeEqual(actual, expected);
}

// A hash we can verify against when the username is unknown, so a wrong
// username takes as long as a wrong password. Built on first use: Cloudflare
// Workers don't allow generating random values while a module first loads.
let dummyHash = null;
function getDummyHash() {
  if (!dummyHash) dummyHash = hashPassword(crypto.randomBytes(16).toString('hex'));
  return dummyHash;
}

// ─── Configuration ────────────────────────────────────────────────────────────

// STAFF_USERS="alice:scrypt.xxx.yyy,bob:scrypt.xxx.yyy" (commas or newlines)
function parseStaffUsers(raw) {
  const users = new Map();
  for (const entry of String(raw || '').split(/[,\n]/)) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(':');
    if (idx <= 0) continue;
    const username = trimmed.slice(0, idx).trim().toLowerCase();
    const hash = trimmed.slice(idx + 1).trim();
    if (username && hash.startsWith('scrypt.')) users.set(username, hash);
  }
  return users;
}

function loadAuthConfig(env = process.env) {
  const secret = env.SESSION_SECRET || '';
  const users = parseStaffUsers(env.STAFF_USERS);
  const ttlHours = Number(env.SESSION_TTL_HOURS) > 0 ? Number(env.SESSION_TTL_HOURS) : DEFAULT_TTL_HOURS;

  const problems = [];
  if (secret.length < MIN_SECRET_LENGTH) problems.push(`SESSION_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters`);
  if (users.size === 0) problems.push('STAFF_USERS must list at least one staff account (see README-checkin.md)');

  return {
    enabled: problems.length === 0,
    problems,
    secret,
    users,
    ttlMs: ttlHours * 60 * 60 * 1000,
  };
}

// ─── Session tokens ───────────────────────────────────────────────────────────
// token = base64url(JSON payload) + "." + base64url(HMAC-SHA256(payload))
// The payload carries a fingerprint of the user's password hash, so changing a
// password (or removing the user from STAFF_USERS) invalidates their sessions.

function sign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function passwordFingerprint(hash) {
  return crypto.createHash('sha256').update(hash).digest('base64url').slice(0, 16);
}

function createSessionToken(username, authConfig, now = Date.now()) {
  const hash = authConfig.users.get(username);
  const payload = Buffer.from(JSON.stringify({
    u: username,
    pv: passwordFingerprint(hash),
    exp: now + authConfig.ttlMs,
  })).toString('base64url');
  return `${payload}.${sign(payload, authConfig.secret)}`;
}

function verifySessionToken(token, authConfig, now = Date.now()) {
  if (!authConfig.enabled || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(payload, authConfig.secret));
  if (sig.length !== expected.length || !crypto.timingSafeEqual(sig, expected)) return null;

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!data || typeof data.u !== 'string' || typeof data.exp !== 'number') return null;
  if (data.exp <= now) return null;
  const hash = authConfig.users.get(data.u);
  if (!hash || data.pv !== passwordFingerprint(hash)) return null;
  return { username: data.u };
}

// ─── Cookies ──────────────────────────────────────────────────────────────────

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      // ignore malformed cookie values
    }
  }
  return out;
}

function isHttps(req) {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

function sessionCookieOptions(req, authConfig) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: isHttps(req),
    path: '/',
    maxAge: authConfig.ttlMs,
  };
}

// ─── Login rate limiting ──────────────────────────────────────────────────────
// Best-effort, in-memory, per instance: slows down password guessing.

const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

function createLoginLimiter() {
  const failures = new Map();
  return {
    isBlocked(key, now = Date.now()) {
      const entry = failures.get(key);
      if (!entry) return false;
      if (now - entry.first > FAILURE_WINDOW_MS) {
        failures.delete(key);
        return false;
      }
      return entry.count >= MAX_FAILURES;
    },
    recordFailure(key, now = Date.now()) {
      const entry = failures.get(key);
      if (!entry || now - entry.first > FAILURE_WINDOW_MS) {
        failures.set(key, { count: 1, first: now });
      } else {
        entry.count++;
      }
      if (failures.size > 10000) failures.clear(); // bound memory
    },
    reset(key) {
      failures.delete(key);
    },
  };
}

// Only allow redirects back into this app (no "//evil.com" or absolute URLs).
function safeNextPath(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return '/checkin';
  }
  return next;
}

// ─── Express middleware ───────────────────────────────────────────────────────

function getSession(req, authConfig) {
  const cookies = parseCookies(req.headers.cookie);
  return verifySessionToken(cookies[COOKIE_NAME], authConfig);
}

// For JSON APIs: 401 when not signed in, 503 when sign-in is not configured.
function requireStaffApi(authConfig) {
  return (req, res, next) => {
    if (!authConfig.enabled) {
      return res.status(503).json({ ok: false, error: 'Staff sign-in is not configured' });
    }
    const session = getSession(req, authConfig);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Staff sign-in required' });
    }
    req.staff = session;
    next();
  };
}

// For HTML pages: redirect to the sign-in page when not signed in.
function requireStaffPage(authConfig) {
  return (req, res, next) => {
    const session = getSession(req, authConfig);
    if (!session) {
      return res.redirect(302, `/login?next=${encodeURIComponent(req.path)}`);
    }
    req.staff = session;
    next();
  };
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  getDummyHash,
  parseStaffUsers,
  loadAuthConfig,
  createSessionToken,
  verifySessionToken,
  parseCookies,
  sessionCookieOptions,
  createLoginLimiter,
  safeNextPath,
  getSession,
  requireStaffApi,
  requireStaffPage,
};
