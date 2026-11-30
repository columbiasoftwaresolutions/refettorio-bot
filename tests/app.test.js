const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadAuthConfig } = require('../auth');
const { safeError, normalizeCheckin, checkinTimestamp } = require('../app');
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

  // No body at all doesn't crash the webhook
  const empty = await fetch(ctx.base + '/webhook', { method: 'POST' });
  assert.equal(empty.status, 200);
  assert.ok(!ctx.logger.lines.join('\n').includes('10000000000'), 'phone number is masked in logs');
});

// ─── Every field optional, ZIP removed ────────────────────────────────────────

for (const [mode, url, fn] of [
  ['restaurant', '/api/checkin', 'appendGuestLog'],
  ['pantry', '/api/checkin/pantry', 'appendPantryGuestLog'],
  ['both', '/api/checkin/both', 'appendBothLogs'],
]) {
  test(`${mode}: check-in succeeds with every field skipped`, async (t) => {
    const ctx = await startApp();
    t.after(ctx.close);
    const { cookie } = await signIn(ctx.base);

    let res = await post(ctx.base, url, {}, cookie);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });

    res = await post(ctx.base, url, { name: null, zipCode: null, ageRange: '  ', visitType: '' }, cookie);
    assert.equal(res.status, 200);

    assert.equal(ctx.sheets.calls.length, 2);
    for (const call of ctx.sheets.calls) {
      assert.equal(call.fn, fn);
      assert.equal(call.data.name, '');
      assert.equal(call.data.zipCode, '');
      assert.equal(call.data.ageRange, '');
      assert.equal(call.data.visitType, '');
      assert.equal(call.data.meals, 1);
      assert.equal(call.data.bags, 1);
      assert.equal(call.data.children, 0);
    }
  });

  test(`${mode}: name, age and counts are saved; ZIP is no longer stored`, async (t) => {
    const ctx = await startApp();
    t.after(ctx.close);
    const { cookie } = await signIn(ctx.base);
    const res = await post(ctx.base, url, GUEST, cookie);
    assert.equal(res.status, 200);
    const d = ctx.sheets.calls[0].data;
    assert.equal(d.name, 'Rosa Diaz');
    assert.equal(d.ageRange, '60+');
    assert.equal(d.visitType, 'Dining In');
    assert.equal(d.meals, 2);
    assert.equal(d.children, 1);
    assert.equal(d.firstVisit, true);
    assert.equal(d.zipCode, '');
  });
}

test('the same check-in sent twice (retry) is written once', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const { cookie } = await signIn(ctx.base);
  const entry = { ...GUEST, id: 'abc123def456' };
  const [r1, r2] = await Promise.all([post(ctx.base, '/api/checkin', entry, cookie), post(ctx.base, '/api/checkin', entry, cookie)]);
  const r3 = await post(ctx.base, '/api/checkin', entry, cookie);
  assert.deepEqual([r1.status, r2.status, r3.status], [200, 200, 200]);
  assert.equal(ctx.sheets.calls.length, 1);
  // A different id is a different check-in
  await post(ctx.base, '/api/checkin', { ...GUEST, id: 'zzz999yyy888' }, cookie);
  assert.equal(ctx.sheets.calls.length, 2);
});

test('a failed write can be retried with the same id', async (t) => {
  const sheets = makeFakeSheets({ fail: true });
  const ctx = await startApp({ sheets });
  t.after(ctx.close);
  const { cookie } = await signIn(ctx.base);
  const entry = { ...GUEST, id: 'retry-me-123' };
  assert.equal((await post(ctx.base, '/api/checkin', entry, cookie)).status, 500);
  assert.equal((await post(ctx.base, '/api/checkin', entry, cookie)).status, 500);
  assert.equal(sheets.calls.length, 2, 'not marked as done after a failure');
});

test('normalizeCheckin cleans up bad input instead of rejecting it', () => {
  const now = Date.now();
  const n = normalizeCheckin({
    name: '  ' + 'x'.repeat(200), ageRange: 'old', visitType: 'Drive-thru',
    children: -3, meals: 'lots', bags: 999, firstVisit: 'yes', zipCode: '10027',
    timestamp: 'not a date',
  });
  assert.equal(n.name.length, 80);
  assert.equal(n.ageRange, '');
  assert.equal(n.visitType, '');
  assert.equal(n.children, 0);
  assert.equal(n.meals, 1);
  assert.equal(n.bags, 30);
  assert.equal(n.firstVisit, false);
  assert.equal(n.zipCode, '');
  assert.ok(Math.abs(Date.parse(n.timestamp) - now) < 5000);
  assert.deepEqual(normalizeCheckin(undefined).meals, 1);
});

test('checkinTimestamp keeps real offline times but not nonsense', () => {
  const now = Date.parse('2026-11-30T23:00:00Z');
  const twoHoursAgo = '2026-11-30T21:00:00.000Z';
  assert.equal(checkinTimestamp(twoHoursAgo, now), twoHoursAgo);
  assert.equal(checkinTimestamp('2027-06-01T00:00:00Z', now), new Date(now).toISOString());
  assert.equal(checkinTimestamp('2020-01-01T00:00:00Z', now), new Date(now).toISOString());
  assert.equal(checkinTimestamp({}, now), new Date(now).toISOString());
});

test('front end: only a service type is required now', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'checkin.html'), 'utf8');
  const isReady = html.match(/function isReady\(\) \{([\s\S]*?)\n    \}/)[1];
  // eslint-disable-next-line no-new-func
  const check = (mode) => new Function('mode', 'guestData', isReady)(mode, {});
  assert.equal(check('pantry'), true);
  assert.equal(check('restaurant'), true);
  assert.equal(check('both'), true);
  assert.equal(check(''), false);
  assert.ok(!/data-zip/.test(html), 'ZIP buttons are gone');
});

test('pages and APIs send security headers', async (t) => {
  const ctx = await startApp();
  t.after(ctx.close);
  const res = await fetch(ctx.base + '/login');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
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
