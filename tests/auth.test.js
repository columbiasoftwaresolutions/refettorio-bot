const test = require('node:test');
const assert = require('node:assert/strict');
const {
  hashPassword,
  verifyPassword,
  parseStaffUsers,
  loadAuthConfig,
  createSessionToken,
  verifySessionToken,
  safeNextPath,
  createLoginLimiter,
} = require('../auth');
const { PASSWORD, STAFF_HASH, makeAuthConfig } = require('./helpers');

test('password hashes verify only the right password', () => {
  assert.ok(verifyPassword(PASSWORD, STAFF_HASH));
  assert.ok(!verifyPassword('wrong password', STAFF_HASH));
  assert.ok(!verifyPassword(PASSWORD, 'not-a-hash'));
  assert.ok(!verifyPassword(PASSWORD, undefined));
  assert.notEqual(hashPassword(PASSWORD), STAFF_HASH, 'hashes are salted');
});

test('STAFF_USERS parsing', () => {
  const users = parseStaffUsers(`Maria:${STAFF_HASH}, bob:${STAFF_HASH}\njunk,carl:plaintext`);
  assert.deepEqual([...users.keys()], ['maria', 'bob']);
});

test('auth config fails closed when not configured', () => {
  assert.equal(loadAuthConfig({}).enabled, false);
  assert.equal(loadAuthConfig({ SESSION_SECRET: 'short', STAFF_USERS: `maria:${STAFF_HASH}` }).enabled, false);
  assert.equal(loadAuthConfig({ SESSION_SECRET: 'x'.repeat(40) }).enabled, false);
  assert.equal(makeAuthConfig().enabled, true);
});

test('session tokens: valid, tampered, expired, revoked', () => {
  const cfg = makeAuthConfig();
  const now = Date.now();
  const token = createSessionToken('maria', cfg, now);
  assert.deepEqual(verifySessionToken(token, cfg, now), { username: 'maria' });

  // Tampered payload
  const [payload, sig] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), u: 'admin' })).toString('base64url');
  assert.equal(verifySessionToken(`${forged}.${sig}`, cfg, now), null);

  // Wrong secret
  assert.equal(verifySessionToken(token, makeAuthConfig({ SESSION_SECRET: 'y'.repeat(48) }), now), null);

  // Expired
  assert.equal(verifySessionToken(token, cfg, now + cfg.ttlMs + 1), null);

  // User removed from STAFF_USERS
  const other = makeAuthConfig({ STAFF_USERS: `bob:${STAFF_HASH}` });
  assert.equal(verifySessionToken(token, other, now), null);

  // Password changed
  const changed = makeAuthConfig({ STAFF_USERS: `maria:${hashPassword('a new password!')}` });
  assert.equal(verifySessionToken(token, changed, now), null);

  assert.equal(verifySessionToken(undefined, cfg), null);
  assert.equal(verifySessionToken('garbage', cfg), null);
});

test('safeNextPath only allows same-site paths', () => {
  assert.equal(safeNextPath('/checkin'), '/checkin');
  assert.equal(safeNextPath('//evil.example'), '/checkin');
  assert.equal(safeNextPath('https://evil.example'), '/checkin');
  assert.equal(safeNextPath('/\\evil.example'), '/checkin');
  assert.equal(safeNextPath(undefined), '/checkin');
});

test('login limiter blocks after repeated failures', () => {
  const limiter = createLoginLimiter();
  for (let i = 0; i < 10; i++) limiter.recordFailure('k', 1000);
  assert.ok(limiter.isBlocked('k', 1000));
  assert.ok(!limiter.isBlocked('k', 1000 + 16 * 60 * 1000), 'window expires');
  limiter.recordFailure('j', 1000);
  limiter.reset('j');
  assert.ok(!limiter.isBlocked('j', 1000));
});
