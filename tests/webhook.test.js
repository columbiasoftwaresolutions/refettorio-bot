const test = require('node:test');
const assert = require('node:assert/strict');
const twilio = require('twilio');
const { createApp, maskPhone } = require('../app');
const { todayInNewYork } = require('../parser');
const { makeAuthConfig, makeFakeSheets, makeLogger } = require('./helpers');

const TOKEN = 'test-twilio-auth-token';

async function start(twilioConfig) {
  const app = createApp({
    config: { sheets: { id: 's', serviceAccount: {} }, anthropic: { apiKey: '' }, twilio: twilioConfig },
    sheets: makeFakeSheets(),
    parseMessage: async () => { throw new Error('not used'); },
    authConfig: makeAuthConfig(),
    log: makeLogger(),
  });
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}

test('Twilio signature check (when turned on) rejects unsigned requests and accepts signed ones', async (t) => {
  const ctx = await start({ authToken: TOKEN, enabled: true });
  t.after(ctx.close);
  const params = { Body: '', From: 'whatsapp:+10000000000' };
  const body = new URLSearchParams(params).toString();

  const unsigned = await fetch(ctx.base + '/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body,
  });
  assert.equal(unsigned.status, 403);

  const signature = twilio.getExpectedTwilioSignature(TOKEN, ctx.base + '/webhook', params);
  const signed = await fetch(ctx.base + '/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': signature },
    body,
  });
  assert.equal(signed.status, 200);
});

test('Twilio signature check is off unless turned on', async (t) => {
  const ctx = await start({ authToken: TOKEN, enabled: false });
  t.after(ctx.close);
  const res = await fetch(ctx.base + '/webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'Body=',
  });
  assert.equal(res.status, 200);
});

test('phone numbers are masked for logs', () => {
  assert.equal(maskPhone('whatsapp:+12125551234'), 'whatsapp:+•••••••1234');
  assert.equal(maskPhone(undefined), 'unknown');
});

test('parser date is New York’s date, worked out per message', () => {
  assert.equal(todayInNewYork(new Date('2026-12-01T03:30:00Z')), '2026-11-30');
  assert.equal(todayInNewYork(new Date('2026-12-01T15:00:00Z')), '2026-12-01');
});
