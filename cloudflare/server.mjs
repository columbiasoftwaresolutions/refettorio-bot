import { httpServerHandler } from 'cloudflare:node';
import checkinHtml from '../checkin.html';
import loginHtml from '../login.html';

let serverReady;

// Credential-free uploads must start successfully. Initialize the Express app
// only inside a configured request, after Workers provides its secret bindings.
export async function serve(request, env, ctx) {
  if (!env.GOOGLE_SHEETS_ID || !env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return Response.json({ ok: false, error: 'Google Sheets is not configured' }, { status: 503 });
  }
  if (!serverReady) {
    serverReady = import('../index.js').then(({ default: app }) => {
      app.locals.pages = { checkin: checkinHtml, login: loginHtml };
      app.listen(3000);
      return httpServerHandler({ port: 3000 });
    });
    // If startup fails (e.g. a bad secret), let the next request try again
    // instead of failing forever on the cached error.
    serverReady.catch(() => { serverReady = null; });
  }
  let server;
  try {
    server = await serverReady;
  } catch (error) {
    serverReady = null;
    console.error('App failed to start:', error && error.message);
    return Response.json({ ok: false, error: 'The app could not start. Check the Worker settings.' }, { status: 503 });
  }
  return server.fetch(request, env, ctx);
}
