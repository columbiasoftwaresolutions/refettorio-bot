import { serve } from './cloudflare/server.mjs';
import { submissionFingerprint } from './cloudflare/checkin-submission.mjs';
import auth from './auth.js';
export { CheckinSubmission } from './cloudflare/checkin-submission.mjs';

const checkinRoutes = new Set(['/api/checkin', '/api/checkin/pantry', '/api/checkin/both']);

// Cookies are only marked Secure when the app knows the request was HTTPS.
function withForwardedProto(request) {
  const proto = new URL(request.url).protocol.replace(':', '');
  const headers = new Headers(request.headers);
  headers.set('x-forwarded-proto', proto);
  return new Request(request, { headers });
}

function withBuildHeader(response, env) {
  if (!env.APP_BUILD) return response;
  const res = new Response(response.body, response);
  res.headers.set('x-app-build', env.APP_BUILD);
  return res;
}

function timingSafeEqual(a, b) {
  const x = new TextEncoder().encode(String(a));
  const y = new TextEncoder().encode(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// Removes rows created by an automated live test (names starting with a
// CSSTEST… marker). Disabled unless the CLEANUP_TOKEN secret is set.
async function testCleanup(request, env) {
  if (!env.CLEANUP_TOKEN || request.method !== 'POST' ||
      !timingSafeEqual(request.headers.get('x-cleanup-token') || '', env.CLEANUP_TOKEN)) {
    return new Response('Not found', { status: 404 });
  }
  const body = await request.json().catch(() => ({}));
  const sheets = await import('./sheets.js');
  const { deleteTestRows, deleteExactTailRows } = sheets.default || sheets;
  const serviceAccount = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  if (Array.isArray(body.exactRows)) {
    try {
      const result = await deleteExactTailRows(serviceAccount, env.GOOGLE_SHEETS_ID, body.exactRows, { dryRun: body.dryRun !== false });
      console.log('[test-cleanup] exact rows', JSON.stringify(result));
      return Response.json({ ok: true, ...result });
    } catch (error) {
      return Response.json({ ok: false, error: error.message }, { status: 409 });
    }
  }
  const { prefix } = body;
  try {
    const deleted = await deleteTestRows(serviceAccount, env.GOOGLE_SHEETS_ID, prefix);
    console.log('[test-cleanup] deleted rows', JSON.stringify(deleted));
    return Response.json({ ok: true, deleted });
  } catch (error) {
    return Response.json({ ok: false, error: error.message }, { status: 400 });
  }
}

async function handle(request, env, ctx) {
  const route = new URL(request.url).pathname.toLowerCase().replace(/\/$/, '');
  if (route === '/__css-test-cleanup') return testCleanup(request, env);
  if (request.method !== 'POST' || !checkinRoutes.has(route)) return serve(request, env, ctx);
  if (!env.GOOGLE_SHEETS_ID || !env.GOOGLE_SERVICE_ACCOUNT_JSON) return serve(request, env, ctx);

  // Check the staff sign-in before a receipt is created, so a signed-out
  // request can't leave a half-finished receipt behind.
  const authConfig = auth.loadAuthConfig(env);
  if (!authConfig.enabled) return Response.json({ ok: false, error: 'Staff sign-in is not configured' }, { status: 503 });
  const cookies = auth.parseCookies(request.headers.get('cookie'));
  if (!auth.verifySessionToken(cookies[auth.COOKIE_NAME], authConfig)) {
    return Response.json({ ok: false, error: 'Staff sign-in required' }, { status: 401 });
  }

  if (!env.CHECKIN_SUBMISSIONS) return Response.json({ ok: false, error: 'Check-in receipts are not configured' }, { status: 503 });
  let submission;
  try {
    submission = await submissionFingerprint(request);
  } catch {
    return Response.json({ ok: false, error: 'Invalid check-in' }, { status: 400 });
  }
  const receipt = env.CHECKIN_SUBMISSIONS.get(env.CHECKIN_SUBMISSIONS.idFromName(submission.requestId));
  return receipt.fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    const response = await handle(withForwardedProto(request), env, ctx);
    return withBuildHeader(response, env);
  },
};
