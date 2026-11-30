const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadAuthConfig } = require('../auth');
const { safeError } = require('../app');
const { startApp, signIn, makeFakeSheets, makeLogger } = require('./helpers');

const PROTECTED_APIS = [
  ['POST', '/api/checkin'],
  ['POST', '/api/checkin/pantry'],
  ['POST', '/api/checkin/both'],
  ['GET', '/api/checkin/guests'],
  ['GET', '/api/checkin/count'],
];

const GUEST = { name: 'Rosa Diaz', zipCode: '10027', ageRange: '60+', visitType: 'Dining In', children: 1, meals: 2, bags: 1, firstVisit: true };

function post(base, url, body, cookie) {
  return fetch(base + url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
}

// ─── Staff sign-in ────────────────────────────────────────────────────────────

test('check-in APIs reject unauthenticated requests with 401', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  for (const [method, url] of PROTECTED_APIS) {
    const res = await fetch(ctx.base + url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(GUEST) : undefined,
    });
    assert.equal(res.status, 401, `${method} ${url}`);
    assert.equal((await res.json()).ok, false);
  }
  assert.equal(ctx.sheets.calls.length, 0, 'nothing written to the sheet');
});

test('check-in APIs reject forged or invalid session cookies', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const res = await fetch(ctx.base + '/api/checkin/guests', { headers: { Cookie: 'refettorio_session=abc.def' } });
  assert.equal(res.status, 401);
});

test('check-in page redirects to sign-in when not signed in', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const res = await fetch(ctx.base + '/checkin', { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/login?next=%2Fcheckin');

  const login = await fetch(ctx.base + '/login');
  assert.equal(login.status, 200);
  assert.match(await login.text(), /Staff sign-in/);
});

test('wrong password is rejected and sets no session', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const { res, setCookie } = await signIn(ctx.base, 'maria', 'not the password');
  assert.equal(res.status, 303);
  assert.match(res.headers.get('location'), /^\/login\?error=invalid/);
  assert.equal(setCookie, '');

  const unknown = await signIn(ctx.base, 'nobody', 'whatever');
  assert.match(unknown.res.headers.get('location'), /^\/login\?error=invalid/);
});

test('repeated failed sign-ins are temporarily blocked', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  for (let i = 0; i < 10; i++) await signIn(ctx.base, 'maria', 'nope');
  const { res, setCookie } = await signIn(ctx.base); // correct password, but locked
  assert.match(res.headers.get('location'), /error=locked/);
  assert.equal(setCookie, '');
});

test('signed-in staff can use the check-in page and APIs', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const { res, cookie, setCookie } = await signIn(ctx.base);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), '/checkin');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Strict/i);

  const page = await fetch(ctx.base + '/checkin', { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Refettorio Guest Check-In/);

  const guests = await fetch(ctx.base + '/api/checkin/guests', { headers: { Cookie: cookie } });
  assert.equal(guests.status, 200);
  assert.equal(guests.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await guests.json(), { guests: [{ name: 'Rosa', zipCode: '10027' }] });

  const count = await fetch(ctx.base + '/api/checkin/count', { headers: { Cookie: cookie } });
  assert.deepEqual(await count.json(), { count: 7 });

  const saved = await post(ctx.base, '/api/checkin', GUEST, cookie);
  assert.equal(saved.status, 200);
  assert.equal(ctx.sheets.calls.length, 1);
});

test('logout clears the session cookie', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const res = await fetch(ctx.base + '/logout', { method: 'POST', redirect: 'manual' });
  assert.equal(res.status, 303);
  assert.match(res.headers.get('set-cookie'), /refettorio_session=;/);
});

test('everything is locked (503) when sign-in is not configured', async (t) => {
  const ctx = await startApp({ authConfig: loadAuthConfig({}) });
  t.after(ctx.close);
  const api = await post(ctx.base, '/api/checkin', GUEST);
  assert.equal(api.status, 503);
  const page = await fetch(ctx.base + '/checkin', { redirect: 'manual' });
  assert.equal(page.status, 302);
  const { res } = await signIn(ctx.base);
  assert.match(res.headers.get('location'), /error=config/);
});

test('Twilio webhook and health check stay public', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  assert.equal((await fetch(ctx.base + '/')).status, 200);
  const res = await fetch(ctx.base + '/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'Body=&From=whatsapp%3A%2B10000000000',
  });
  assert.equal(res.status, 200);
  assert.match(await res.text(), /<Response>/);
});

// ─── Optional ZIP and age ─────────────────────────────────────────────────────

for (const [mode, url, fn] of [
  ['restaurant', '/api/checkin', 'appendGuestLog'],
  ['pantry', '/api/checkin/pantry', 'appendPantryGuestLog'],
  ['both', '/api/checkin/both', 'appendBothLogs'],
]) {
  test(`${mode}: check-in succeeds without ZIP or age`, async (t) => {
    const ctx = await startApp();
    t.after(ctx.close);
    const { cookie } = await signIn(ctx.base);

    // Fields omitted entirely
    const { zipCode, ageRange, ...withoutZipAge } = GUEST;
    let res = await post(ctx.base, url, withoutZipAge, cookie);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });

    // Fields sent as null / blank
    res = await post(ctx.base, url, { ...GUEST, zipCode: null, ageRange: '  ' }, cookie);
    assert.equal(res.status, 200);

    assert.equal(ctx.sheets.calls.length, 2);
    for (const call of ctx.sheets.calls) {
      assert.equal(call.fn, fn);
      assert.equal(call.data.zipCode, '');
      assert.equal(call.data.ageRange, '');
    }
  });

  test(`${mode}: ZIP and age are still saved when given`, async (t) => {
    const ctx = await startApp();
    t.after(ctx.close);
    const { cookie } = await signIn(ctx.base);
    const res = await post(ctx.base, url, GUEST, cookie);
    assert.equal(res.status, 200);
    assert.equal(ctx.sheets.calls[0].data.zipCode, '10027');
    assert.equal(ctx.sheets.calls[0].data.ageRange, '60+');
  });
}

test('front end no longer requires ZIP or age, but still requires visit type for restaurant/both', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'checkin.html'), 'utf8');
  const isReady = html.match(/function isReady\(\) \{([\s\S]*?)\n    \}/)[1];
  // eslint-disable-next-line no-new-func
  const check = (mode, guestData) => new Function('mode', 'guestData', isReady)(mode, guestData);
  const empty = { zipCode: '', ageRange: '', visitType: '' };

  assert.equal(check('pantry', empty), true);
  assert.equal(check('restaurant', { ...empty, visitType: 'Dining In' }), true);
  assert.equal(check('both', { ...empty, visitType: 'Taking Away' }), true);
  // Unchanged: visit type still required for restaurant / both, and a mode is required
  assert.equal(check('restaurant', empty), false);
  assert.equal(check('both', empty), false);
  assert.equal(check('', empty), false);
});

// ─── No guest details in logs ─────────────────────────────────────────────────

test('logs contain no guest details on success or failure', async (t) => {
  for (const fail of [false, true]) {
    const logger = makeLogger();
    const ctx = await startApp({ sheets: makeFakeSheets({ fail }), logger });
    const { cookie } = await signIn(ctx.base);
    for (const url of ['/api/checkin', '/api/checkin/pantry', '/api/checkin/both']) {
      const res = await post(ctx.base, url, GUEST, cookie);
      assert.equal(res.status, fail ? 500 : 200);
    }
    await fetch(ctx.base + '/api/checkin/guests', { headers: { Cookie: cookie } });
    await ctx.close();

    const all = logger.lines.join('\n');
    assert.ok(logger.lines.length > 0, 'operational logging still happens');
    for (const secret of ['Rosa', 'Diaz', '10027', '60+', 'Dining In', 'maria']) {
      assert.ok(!all.includes(secret), `log should not contain "${secret}":\n${all}`);
    }
    assert.match(all, /\[http\] POST \/api\/checkin (200|500)/);
  }
});

test('safeError drops request config and bodies', () => {
  const err = new Error('boom');
  err.code = 'ECONNRESET';
  err.config = { data: 'Rosa,10027' };
  err.response = { status: 502, data: 'Rosa' };
  assert.deepEqual(safeError(err), { name: 'Error', message: 'boom', code: 'ECONNRESET', status: 502 });
});
