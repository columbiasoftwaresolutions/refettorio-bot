// @googleapis/sheets is the Sheets-only client: much smaller than the full
// googleapis package, so it also fits in a Cloudflare Worker.
const { sheets: sheetsApi, auth: googleAuth } = require('@googleapis/sheets');

// Tab names
const TABS = {
  DAILY_LOG: 'Daily Log',
  FOOD_RESCUE: 'Food Rescue',
  MONTHLY_SUMMARY: 'Monthly Summary',
  RAW_LOG: 'Raw Log',
  GUEST_LOG: 'Guest Log',
  PANTRY_GUEST_LOG: 'Pantry Guest Log',
};

// Headers for each tab
const HEADERS = {
  [TABS.DAILY_LOG]: [
    'Date', 'Meal Type', 'Sit-Down', 'Takeaway', 'Total Meals',
    'Adults', 'Children', 'Seniors',
    'Pantry Bags', 'Avg Bag Weight (lbs)', 'Pantry Guests',
    'Meal Requests', 'Avg Plate Weight (lbs)',
    'Ingredient Budget ($)', 'Logged By', 'Timestamp',
  ],
  [TABS.FOOD_RESCUE]: [
    'Date', 'Source', 'Weight (lbs)', 'Est. Value ($)', 'Logged By', 'Timestamp',
  ],
  [TABS.MONTHLY_SUMMARY]: [
    'Month', 'Total Meals', 'Total Food Rescued (lbs)', 'Total Est. Rescue Value ($)',
    'Total Pantry Bags', 'Total Pantry Guests',
  ],
  [TABS.RAW_LOG]: [
    'Timestamp', 'Phone Number', 'Raw Message', 'Parsed Successfully (Y/N)', 'Notes',
  ],
  [TABS.GUEST_LOG]: [
    'Timestamp', 'Name', 'Zip Code', 'Visit Type', 'Age Range', 'Children', 'Meals', 'First Visit',
  ],
  [TABS.PANTRY_GUEST_LOG]: [
    'Timestamp', 'Name', 'Zip Code', 'Age Range', 'Children', 'Bags', 'First Visit',
  ],
};

// Format a date/ISO string to readable "4/23/2026 2:30 PM" (Eastern Time)
function formatTimestamp(isoOrDate) {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return d.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'numeric',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function getAuth(serviceAccount) {
  return new googleAuth.GoogleAuth({
    credentials: serviceAccount,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

// Reuse one authenticated client per service account instead of re-authenticating
// on every request (warm serverless instances and long-running servers both benefit).
const clientCache = new Map();

async function getSheetsClient(serviceAccount) {
  const key = (serviceAccount && serviceAccount.client_email) || 'default';
  if (!clientCache.has(key)) {
    const promise = getAuth(serviceAccount).getClient()
      .then((authClient) => sheetsApi({ version: 'v4', auth: authClient }));
    // Don't cache a failed sign-in; try again next time.
    promise.catch(() => clientCache.delete(key));
    clientCache.set(key, promise);
  }
  return clientCache.get(key);
}

// WhatsApp-bot tabs are written with USER_ENTERED so numbers and dates are
// typed correctly, which also means text starting with = + - @ would run as a
// spreadsheet formula. Free text there is prefixed with ' so it stays text.
// (Guest check-in rows are written RAW, which never evaluates formulas.)
function safeText(value) {
  const str = value === undefined || value === null ? '' : String(value);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

// Get existing sheet tab titles
async function getExistingTabs(sheetsClient, spreadsheetId) {
  const meta = await sheetsClient.spreadsheets.get({ spreadsheetId });
  return meta.data.sheets.map((s) => s.properties.title);
}

// Create a tab with headers if it doesn't exist
async function ensureTab(sheetsClient, spreadsheetId, tabName, existingTabs) {
  if (existingTabs.includes(tabName)) return;

  // Add the sheet
  await sheetsClient.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [{ addSheet: { properties: { title: tabName } } }],
    },
  });

  // Write headers
  await sheetsClient.spreadsheets.values.update({
    spreadsheetId,
    range: `'${tabName}'!A1`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [HEADERS[tabName]] },
  });

  // For Monthly Summary, add 12 rows of formula stubs
  if (tabName === TABS.MONTHLY_SUMMARY) {
    const rows = Array.from({ length: 12 }, (_, i) => {
      const monthIndex = i + 1;
      return [
        `=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"MMMM YYYY")`,
        `=SUMPRODUCT((TEXT(DATEVALUE('Daily Log'!A$2:A$1000),"YYYY-MM")=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"YYYY-MM"))*IF(ISNUMBER('Daily Log'!E$2:E$1000),'Daily Log'!E$2:E$1000,0))`,
        `=SUMPRODUCT((TEXT(DATEVALUE('Food Rescue'!A$2:A$1000),"YYYY-MM")=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"YYYY-MM"))*IF(ISNUMBER('Food Rescue'!C$2:C$1000),'Food Rescue'!C$2:C$1000,0))`,
        `=SUMPRODUCT((TEXT(DATEVALUE('Food Rescue'!A$2:A$1000),"YYYY-MM")=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"YYYY-MM"))*IF(ISNUMBER('Food Rescue'!D$2:D$1000),'Food Rescue'!D$2:D$1000,0))`,
        `=SUMPRODUCT((TEXT(DATEVALUE('Daily Log'!A$2:A$1000),"YYYY-MM")=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"YYYY-MM"))*IF(ISNUMBER('Daily Log'!I$2:I$1000),'Daily Log'!I$2:I$1000,0))`,
        `=SUMPRODUCT((TEXT(DATEVALUE('Daily Log'!A$2:A$1000),"YYYY-MM")=TEXT(DATE(YEAR(TODAY()),${monthIndex},1),"YYYY-MM"))*IF(ISNUMBER('Daily Log'!K$2:K$1000),'Daily Log'!K$2:K$1000,0))`,
      ];
    });

    await sheetsClient.spreadsheets.values.update({
      spreadsheetId,
      range: `'${TABS.MONTHLY_SUMMARY}'!A2`,
      valueInputOption: 'USER_ENTERED',
      requestBody: { values: rows },
    });
  }
}

// Ensure all four tabs exist (called on startup and by setup.js)
async function ensureAllTabs(serviceAccount, spreadsheetId) {
  const sheetsClient = await getSheetsClient(serviceAccount);
  const existing = await getExistingTabs(sheetsClient, spreadsheetId);

  for (const tabName of Object.values(TABS)) {
    await ensureTab(sheetsClient, spreadsheetId, tabName, existing);
  }
}

// Append a row to the Daily Log tab
async function appendDailyLog(sheetsClient, spreadsheetId, parsed, loggedBy) {
  const ms = parsed.meals_served || {};
  const p = parsed.pantry || {};
  const k = parsed.kitchen || {};
  const fr = parsed.food_rescue || {};
  const timestamp = new Date().toISOString();

  const row = [
    parsed.date,
    parsed.meal_type || '',
    ms.sitdown ?? '',
    ms.takeaway ?? '',
    ms.total ?? '',
    ms.adults ?? '',
    ms.children ?? '',
    ms.seniors ?? '',
    p.bags_distributed ?? '',
    p.avg_bag_weight_lbs ?? '',
    p.pantry_guests ?? '',
    k.meal_requests ?? '',
    k.avg_plate_weight_lbs ?? '',
    fr.ingredient_budget_usd ?? '',
    loggedBy,
    timestamp,
  ];

  await sheetsClient.spreadsheets.values.append({
    spreadsheetId,
    range: `'${TABS.DAILY_LOG}'!A:P`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

// Append rows to the Food Rescue tab (one per source)
async function appendFoodRescue(sheetsClient, spreadsheetId, parsed, loggedBy) {
  const fr = parsed.food_rescue || {};
  const timestamp = new Date().toISOString();
  const rows = [];

  if (fr.baldor_lbs != null || fr.baldor_value_usd != null) {
    rows.push([
      parsed.date,
      'Baldor',
      fr.baldor_lbs ?? '',
      fr.baldor_value_usd ?? '',
      loggedBy,
      timestamp,
    ]);
  }

  for (const source of fr.other_sources || []) {
    rows.push([
      parsed.date,
      safeText(source.name || 'Unknown'),
      source.lbs ?? '',
      source.value_usd ?? '',
      loggedBy,
      timestamp,
    ]);
  }

  if (rows.length === 0) return;

  await sheetsClient.spreadsheets.values.append({
    spreadsheetId,
    range: `'${TABS.FOOD_RESCUE}'!A:F`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: rows },
  });
}

// Append to the Raw Log tab
async function appendRawLog(sheetsClient, spreadsheetId, { phoneNumber, rawMessage, parsedOk, notes }) {
  const timestamp = new Date().toISOString();
  const row = [timestamp, safeText(phoneNumber), safeText(rawMessage), parsedOk ? 'Y' : 'N', safeText(notes || '')];

  await sheetsClient.spreadsheets.values.append({
    spreadsheetId,
    range: `'${TABS.RAW_LOG}'!A:E`,
    valueInputOption: 'USER_ENTERED',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

// Main entry point: log a fully parsed message
async function logService(serviceAccount, spreadsheetId, parsed, loggedBy) {
  const sheetsClient = await getSheetsClient(serviceAccount);

  await appendDailyLog(sheetsClient, spreadsheetId, parsed, loggedBy);
  await appendFoodRescue(sheetsClient, spreadsheetId, parsed, loggedBy);
  await appendRawLog(sheetsClient, spreadsheetId, {
    phoneNumber: loggedBy,
    rawMessage: '[parsed message]',
    parsedOk: true,
    notes: '',
  });
}

// Log a raw message that failed parsing or needed clarification
async function logRaw(serviceAccount, spreadsheetId, { phoneNumber, rawMessage, parsedOk, notes }) {
  const sheetsClient = await getSheetsClient(serviceAccount);
  await appendRawLog(sheetsClient, spreadsheetId, { phoneNumber, rawMessage, parsedOk, notes });
}

// Guest Log row. Every field except the timestamp is optional; missing values
// become an empty cell. The app no longer collects ZIP codes, but the column is
// kept so existing sheets and reports line up. Cells are written by
// rowToCells(), so text is stored exactly as typed and never runs as a formula.
function guestLogRow({ name, zipCode, visitType, ageRange, children, meals, firstVisit, timestamp }) {
  const ts = formatTimestamp(timestamp || new Date());
  return [ts, name || '', zipCode || '', visitType || '', ageRange || '', children || 0, meals ?? 1, firstVisit ? 'Yes' : ''];
}

// Pantry Guest Log row (same rules as the Guest Log).
function pantryGuestLogRow({ name, zipCode, ageRange, children, bags, firstVisit, timestamp }) {
  const ts = formatTimestamp(timestamp || new Date());
  return [ts, name || '', zipCode || '', ageRange || '', children || 0, bags ?? 1, firstVisit ? 'Yes' : ''];
}

// The guest logs' Timestamp column holds real date-times formatted like this,
// so new rows must match (a text timestamp would break sorting, filters and
// monthly totals in Refettorio's own reports).
const TIMESTAMP_FORMAT = { type: 'DATE_TIME', pattern: 'm/d/yyyy, h:mm am/pm' };

// Google Sheets date serial (days since 1899-12-30) for a moment, as wall-clock
// time in New York, which is what the existing rows show.
function sheetsSerialEastern(timestamp) {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp || Date.now());
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d).map((p) => [p.type, p.value]));
  const wallClockUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return (wallClockUtc - Date.UTC(1899, 11, 30)) / 86400000;
}

// Row values → Sheets cells. Text is stored as text (never evaluated as a
// formula), numbers as numbers, blanks as truly empty cells, and column A as a
// real date-time in the same format as the rest of the column.
function rowToCells(row, timestamp) {
  return row.map((value, i) => {
    if (i === 0) {
      return { userEnteredValue: { numberValue: sheetsSerialEastern(timestamp) }, userEnteredFormat: { numberFormat: TIMESTAMP_FORMAT } };
    }
    if (typeof value === 'number' && Number.isFinite(value)) return { userEnteredValue: { numberValue: value } };
    if (value === undefined || value === null || value === '') return {};
    return { userEnteredValue: { stringValue: String(value) } };
  });
}

async function appendRows(serviceAccount, spreadsheetId, rows) {
  const sheetsClient = await getSheetsClient(serviceAccount);
  const sheetIds = await getSheetIds(sheetsClient, spreadsheetId);
  const requests = rows.map(({ tab, row, timestamp }) => {
    const sheetId = sheetIds.get(tab);
    if (sheetId === undefined) throw new Error(`Missing Sheet tab: ${tab}`);
    return {
      appendCells: {
        sheetId,
        rows: [{ values: rowToCells(row, timestamp) }],
        fields: 'userEnteredValue,userEnteredFormat.numberFormat',
      },
    };
  });
  // One batchUpdate is applied atomically, so "Both" can't leave the two logs out of step.
  await sheetsClient.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
}

// Append a restaurant guest check-in row
async function appendGuestLog(serviceAccount, spreadsheetId, entry) {
  await appendRows(serviceAccount, spreadsheetId, [
    { tab: TABS.GUEST_LOG, row: guestLogRow(entry), timestamp: entry.timestamp },
  ]);
}

// Append a pantry guest check-in row
async function appendPantryGuestLog(serviceAccount, spreadsheetId, entry) {
  await appendRows(serviceAccount, spreadsheetId, [
    { tab: TABS.PANTRY_GUEST_LOG, row: pantryGuestLogRow(entry), timestamp: entry.timestamp },
  ]);
}

// Append to both Guest Log and Pantry Guest Log (for "Both" mode), atomically.
async function appendBothLogs(serviceAccount, spreadsheetId, entry) {
  await appendRows(serviceAccount, spreadsheetId, [
    { tab: TABS.GUEST_LOG, row: guestLogRow(entry), timestamp: entry.timestamp },
    { tab: TABS.PANTRY_GUEST_LOG, row: pantryGuestLogRow(entry), timestamp: entry.timestamp },
  ]);
}

async function getSheetIds(sheetsClient, spreadsheetId) {
  const metadata = await sheetsClient.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties' });
  return new Map(metadata.data.sheets.map((sheet) => [sheet.properties.title, sheet.properties.sheetId]));
}

// Test support: delete guest-log rows whose Name starts with a test marker.
// Only reachable through the token-protected test cleanup route on the
// Cloudflare Worker (off unless CLEANUP_TOKEN is set). The marker must look like
// CSSTEST + at least 6 more characters so it can never match a real guest.
const TEST_MARKER = /^CSSTEST[A-Z0-9]{6,}$/;

async function deleteTestRows(serviceAccount, spreadsheetId, prefix) {
  if (typeof prefix !== 'string' || !TEST_MARKER.test(prefix)) throw new Error('Invalid test marker');
  const sheetsClient = await getSheetsClient(serviceAccount);
  const sheetIds = await getSheetIds(sheetsClient, spreadsheetId);
  const response = await sheetsClient.spreadsheets.values.batchGet({
    spreadsheetId,
    ranges: [`'${TABS.GUEST_LOG}'!B:B`, `'${TABS.PANTRY_GUEST_LOG}'!B:B`],
  });
  const deleted = {};
  const requests = [];
  [TABS.GUEST_LOG, TABS.PANTRY_GUEST_LOG].forEach((title, i) => {
    const values = (response.data.valueRanges[i] && response.data.valueRanges[i].values) || [];
    const rowIndexes = [];
    values.forEach((row, index) => {
      if (index > 0 && typeof row[0] === 'string' && row[0].startsWith(prefix)) rowIndexes.push(index);
    });
    deleted[title] = rowIndexes.length;
    // Delete bottom-up so earlier deletions don't shift later ones.
    for (const index of rowIndexes.reverse()) {
      requests.push({ deleteDimension: { range: { sheetId: sheetIds.get(title), dimension: 'ROWS', startIndex: index, endIndex: index + 1 } } });
    }
  });
  if (requests.length) await sheetsClient.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return deleted;
}

function toCount(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

// Today's guest count (Eastern Time), counted the same way as the check-in page:
//   Restaurant / Both check-ins → the Meals column (meals already include kids)
//   Pantry-only check-ins       → 1 + Children
// A "Both" check-in writes one row to each tab with the same timestamp and name,
// so pantry rows that match a Guest Log row are not counted twice.
function countGuestsToday(guestRows, pantryRows, todayStr) {
  // Sheets may re-display the timestamp (e.g. "11/30/2026 18:30:00"), so match the
  // date at the start followed by anything that isn't another digit.
  const isToday = (r) => r && typeof r[0] === 'string' && r[0].startsWith(todayStr) && !/\d/.test(r[0].charAt(todayStr.length));
  let total = 0;
  const restaurantKeys = new Set();
  for (const r of (guestRows || []).slice(1).filter(isToday)) {
    total += toCount(r[6], 1); // Meals
    restaurantKeys.add(`${r[0]}|${r[1] || ''}`);
  }
  for (const r of (pantryRows || []).slice(1).filter(isToday)) {
    if (restaurantKeys.has(`${r[0]}|${r[1] || ''}`)) continue;
    total += 1 + toCount(r[4], 0); // 1 + Children
  }
  return total;
}

function todayEastern(now = new Date()) {
  // "M/D/YYYY", matching the date part of formatTimestamp()
  return now.toLocaleDateString('en-US', { timeZone: 'America/New_York' });
}

async function getGuestCountToday(serviceAccount, spreadsheetId) {
  const sheetsClient = await getSheetsClient(serviceAccount);
  try {
    const response = await sheetsClient.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: [`'${TABS.GUEST_LOG}'!A:G`, `'${TABS.PANTRY_GUEST_LOG}'!A:E`],
    });
    const [guest, pantry] = response.data.valueRanges || [];
    return countGuestsToday(guest && guest.values, pantry && pantry.values, todayEastern());
  } catch {
    return 0;
  }
}

const AGE_RANGES = ['Under 18', '18-59', '60+'];

// Unique guest names with their most recent age range, for autocomplete.
// Takes [Name, Age Range] rows (no header). A visit where age was skipped keeps
// the last age we did have for that guest.
function buildGuestHistory(rows) {
  const guests = new Map();
  for (const row of rows || []) {
    const name = String((row && row[0]) || '').trim();
    if (!name || name === 'Anonymous Guest') continue;
    const age = String((row && row[1]) || '').trim();
    const key = name.toLowerCase();
    const previous = guests.get(key);
    guests.delete(key); // re-insert so the most recent visitors come last
    guests.set(key, { name, ageRange: AGE_RANGES.includes(age) ? age : (previous ? previous.ageRange : '') });
  }
  return [...guests.values()];
}

// Names from both the Guest Log and the Pantry Guest Log (for autocomplete).
async function getGuestHistory(serviceAccount, spreadsheetId) {
  const sheetsClient = await getSheetsClient(serviceAccount);

  try {
    const response = await sheetsClient.spreadsheets.values.batchGet({
      spreadsheetId,
      ranges: [`'${TABS.PANTRY_GUEST_LOG}'!B:D`, `'${TABS.GUEST_LOG}'!B:E`],
    });
    const [pantry, guest] = response.data.valueRanges || [];
    const rows = [
      ...((pantry && pantry.values) || []).slice(1).map((r) => [r[0], r[2]]), // Name, Age Range
      ...((guest && guest.values) || []).slice(1).map((r) => [r[0], r[3]]),   // Name, Age Range
    ];
    return buildGuestHistory(rows);
  } catch {
    return [];
  }
}

// One-off repair tool: delete specific rows that were added by mistake, only
// when they are the very last rows of their tab and every cell matches exactly.
// Reached only through the token-protected cleanup route (off unless the
// CLEANUP_TOKEN secret is set). `targets`: [{ tab, timestamp (ISO), values }]
// where `values` are the expected cells after the timestamp ('' = empty).
function matchTailRows(tailRows, firstRowNumber, targets) {
  const sameCell = (actual, expected) => {
    if (expected === '' || expected === null || expected === undefined) return actual === undefined || actual === null || actual === '';
    if (typeof expected === 'number') return Number(actual) === expected;
    return actual === expected;
  };
  const matched = [];
  for (const target of targets) {
    const wantSerial = sheetsSerialEastern(target.timestamp);
    const hits = [];
    tailRows.forEach((row, i) => {
      const serialOk = typeof row[0] === 'number' && Math.abs(row[0] - wantSerial) < 1.5 / 86400;
      const cellsOk = target.values.every((v, k) => sameCell(row[k + 1], v)) &&
        row.slice(target.values.length + 1).every((v) => v === undefined || v === null || v === '');
      if (serialOk && cellsOk) hits.push(firstRowNumber + i);
    });
    if (hits.length !== 1) return { ok: false, reason: `expected exactly 1 match for ${JSON.stringify(target)}, found ${hits.length}` };
    matched.push(hits[0]);
  }
  // The matched rows must be exactly the last rows of the tab: nothing real after them.
  const lastRow = firstRowNumber + tailRows.length - 1;
  const sorted = [...matched].sort((a, b) => a - b);
  if (new Set(sorted).size !== sorted.length) return { ok: false, reason: 'two targets matched the same row' };
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[sorted.length - 1 - i] !== lastRow - i) return { ok: false, reason: 'matched rows are not the last rows of the tab' };
  }
  return { ok: true, rows: sorted };
}

async function deleteExactTailRows(serviceAccount, spreadsheetId, targets, { dryRun = true } = {}) {
  if (!Array.isArray(targets) || targets.length === 0 || targets.length > 10) throw new Error('Invalid targets');
  const tabs = [...new Set(targets.map((t) => t.tab))];
  if (!tabs.every((t) => t === TABS.GUEST_LOG || t === TABS.PANTRY_GUEST_LOG)) throw new Error('Invalid tab');
  const sheetsClient = await getSheetsClient(serviceAccount);
  const sheetIds = await getSheetIds(sheetsClient, spreadsheetId);
  const plan = {};
  const requests = [];
  for (const tab of tabs) {
    const colA = await sheetsClient.spreadsheets.values.get({ spreadsheetId, range: `'${tab}'!A:A` });
    const lastRow = (colA.data.values || []).length; // 1-based number of the last row with data
    const firstRow = Math.max(2, lastRow - 9);
    const tail = await sheetsClient.spreadsheets.values.get({
      spreadsheetId,
      range: `'${tab}'!A${firstRow}:H${lastRow}`,
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'SERIAL_NUMBER',
    });
    const rows = tail.data.values || [];
    while (rows.length < lastRow - firstRow + 1) rows.push([]);
    const result = matchTailRows(rows, firstRow, targets.filter((t) => t.tab === tab));
    if (!result.ok) throw new Error(`${tab}: ${result.reason}`);
    plan[tab] = result.rows;
    for (const rowNumber of [...result.rows].sort((a, b) => b - a)) {
      requests.push({ deleteDimension: { range: { sheetId: sheetIds.get(tab), dimension: 'ROWS', startIndex: rowNumber - 1, endIndex: rowNumber } } });
    }
  }
  if (!dryRun) await sheetsClient.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  return { dryRun, rows: plan };
}

module.exports = { ensureAllTabs, logService, logRaw, getSheetsClient, appendDailyLog, appendFoodRescue, appendRawLog, appendGuestLog, appendPantryGuestLog, appendBothLogs, getGuestCountToday, getGuestHistory, buildGuestHistory, countGuestsToday, deleteTestRows, deleteExactTailRows, matchTailRows, todayEastern, rowToCells, sheetsSerialEastern, guestLogRow, pantryGuestLogRow, safeText, formatTimestamp, TABS };
