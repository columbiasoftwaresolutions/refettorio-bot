const { validate } = require('./config');
const { parseMessage } = require('./parser');
const sheets = require('./sheets');
const { loadAuthConfig } = require('./auth');
const { createApp } = require('./app');

const config = validate();
const authConfig = loadAuthConfig();

if (!authConfig.enabled) {
  // Fail closed: the check-in page and APIs reject every request until this is fixed.
  console.error('❌ Staff sign-in is not configured, so the guest check-in app is locked:');
  authConfig.problems.forEach((p) => console.error(`   - ${p}`));
}

const app = createApp({ config, sheets, parseMessage, authConfig });

// Start server (Node / Vercel). On a Cloudflare Worker, cloudflare/server.mjs
// starts the app itself, and the Sheet's tabs must already exist (Workers can't
// make outbound calls before the first request).
const PORT = process.env.PORT || 3000;

if (process.env.CLOUDFLARE_WORKER !== '1') {
  sheets.ensureAllTabs(config.sheets.serviceAccount, config.sheets.id)
    .then(() => {
      console.log('✅ Sheets tabs verified');
      app.listen(PORT, () => {
        console.log(`✅ Refettorio bot listening on port ${PORT}`);
      });
    })
    .catch((err) => {
      console.error('❌ Failed to initialize Google Sheets tabs:', err.message);
      console.error('Check your GOOGLE_SERVICE_ACCOUNT_JSON and GOOGLE_SHEETS_ID.');
      if (!process.env.VERCEL) process.exit(1);
    });
}

// Export for Vercel serverless
module.exports = app;
