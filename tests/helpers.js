const { hashPassword, loadAuthConfig } = require('../auth');
const { createApp } = require('../app');

const PASSWORD = 'correct horse battery';
const SECRET = 'test-secret-'.padEnd(48, 'x');

// Hashing is deliberately slow, so do it once for the whole suite.
const STAFF_HASH = hashPassword(PASSWORD);

function makeAuthConfig(overrides = {}) {
  return loadAuthConfig({
    SESSION_SECRET: SECRET,
    STAFF_USERS: `maria:${STAFF_HASH}`,
    ...overrides,
  });
}

// Fake Sheets module that records calls instead of talking to Google.
function makeFakeSheets({ fail = false } = {}) {
  const calls = [];
  const record = (fn) => async (serviceAccount, spreadsheetId, data) => {
    calls.push({ fn, data });
    if (fail) {
      const err = new Error('Sheets unavailable');
      err.code = 503;
      // Mimic a googleapis error carrying the request (and so the guest row).
      err.config = { data: { values: [[data && data.name, data && data.zipCode]] } };
      throw err;
    }
  };
  return {
    calls,
    appendGuestLog: record('appendGuestLog'),
    appendPantryGuestLog: record('appendPantryGuestLog'),
    appendBothLogs: record('appendBothLogs'),
    getGuestHistory: async () => [{ name: 'Rosa', zipCode: '10027' }],
    getGuestCountToday: async () => 7,
    logService: async () => {},
    logRaw: async () => {},
  };
}

function makeLogger() {
  const lines = [];
  const capture = (...args) => lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  return { lines, log: capture, warn: capture, error: capture };
}

async function startApp({ authConfig = makeAuthConfig(), sheets = makeFakeSheets(), logger = makeLogger() } = {}) {
  const app = createApp({
    config: { sheets: { id: 'sheet-id', serviceAccount: {} }, anthropic: { apiKey: '' } },
    sheets,
    parseMessage: async () => { throw new Error('not used'); },
    authConfig,
    log: logger,
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, server, sheets, logger, close: () => new Promise((r) => server.close(r)) };
}

async function signIn(base, username = 'maria', password = PASSWORD) {
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username, password, next: '/checkin' }).toString(),
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const cookie = setCookie.split(';')[0];
  return { res, cookie, setCookie };
}

module.exports = { PASSWORD, SECRET, STAFF_HASH, makeAuthConfig, makeFakeSheets, makeLogger, startApp, signIn };
