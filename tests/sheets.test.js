const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGuestHistory, countGuestsToday, todayEastern, safeText, guestLogRow, pantryGuestLogRow } = require('../sheets');

test('Guest Log rows leave ZIP and age blank when missing', () => {
  const row = guestLogRow({ name: 'Ana', visitType: 'Taking Away', meals: 2, timestamp: '2026-11-30T17:00:00Z' });
  assert.deepEqual(row.slice(1), ['Ana', '', 'Taking Away', '', 0, 2, '']);
});

test('Pantry Guest Log rows leave ZIP and age blank when missing', () => {
  const row = pantryGuestLogRow({ name: 'Ana', zipCode: '', ageRange: '', bags: 3, firstVisit: true, timestamp: '2026-11-30T17:00:00Z' });
  assert.deepEqual(row.slice(1), ['Ana', '', '', 0, 3, 'Yes']);
});

test('guest history: names from both logs, last known age, no anonymous guests', () => {
  const rows = [
    ['Ana', '60+'],
    ['Ana', ''],            // later visit, age skipped
    ['Ben'],                // age cell missing
    ['Anonymous Guest', '18-59'],
    ['', '18-59'],
    ['ben', 'not an age'],
  ];
  assert.deepEqual(buildGuestHistory(rows), [
    { name: 'Ana', ageRange: '60+' },
    { name: 'ben', ageRange: '' },
  ]);
  assert.deepEqual(buildGuestHistory(undefined), []);
});

test('today’s count: meals for restaurant, 1 + kids for pantry, Both not double-counted', () => {
  const header = ['Timestamp'];
  const guestRows = [header,
    ['11/30/2026, 5:01 PM', 'Ana', '', 'Dining In', '', 0, 3, ''],
    ['11/30/2026, 5:02 PM', 'Ben', '', '', '', 1, 2, ''],       // Both (also in pantry log)
    ['11/30/2026 17:05:00', 'Cy', '', '', '', 0, '', ''],       // re-formatted date, blank meals → 1
    ['11/29/2026, 9:00 PM', 'Old', '', '', '', 0, 10, ''],      // yesterday
    ['11/3/2026, 5:00 PM', 'Nov3', '', '', '', 0, 10, ''],      // different day with a shared prefix
  ];
  const pantryRows = [header,
    ['11/30/2026, 5:02 PM', 'Ben', '', '', 1, 2, ''],           // Both → skipped
    ['11/30/2026, 5:10 PM', 'Dee', '', '', 2, 1, ''],           // 1 + 2 kids
    ['11/30/2026, 5:11 PM', 'Anonymous Guest', '', '', '', 1, ''],
  ];
  assert.equal(countGuestsToday(guestRows, pantryRows, '11/30/2026'), 3 + 2 + 1 + 3 + 1);
  assert.equal(countGuestsToday(undefined, undefined, '11/30/2026'), 0);
  assert.equal(countGuestsToday(guestRows, pantryRows, '11/3/2026'), 10);
});

test('todayEastern uses New York time, not UTC', () => {
  assert.equal(todayEastern(new Date('2026-12-01T03:00:00Z')), '11/30/2026');
});

test('text that looks like a formula is stored as text', () => {
  assert.equal(safeText('=HYPERLINK("http://x")'), '\'=HYPERLINK("http://x")');
  assert.equal(safeText('+123'), "'+123");
  assert.equal(safeText('@me'), "'@me");
  assert.equal(safeText('Rosa'), 'Rosa');
  // Guest rows are written with valueInputOption RAW (never evaluated as a
  // formula), so names are stored exactly as typed.
  assert.equal(guestLogRow({ name: '=1+1' })[1], '=1+1');
  assert.equal(pantryGuestLogRow({ name: '-cmd' })[1], '-cmd');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'sheets.js'), 'utf8');
  const guestWriters = src.slice(src.indexOf('async function appendGuestLog'), src.indexOf('async function getSheetIds'));
  assert.ok(!guestWriters.includes('USER_ENTERED'), 'guest rows must not use USER_ENTERED');
});

test('test cleanup only accepts a CSSTEST marker', async () => {
  const { deleteTestRows } = require('../sheets');
  for (const bad of ['', 'Rosa', 'CSSTEST', 'CSSTEST12', 'cssTESTABCDEF', 'A', undefined]) {
    await assert.rejects(deleteTestRows({}, 'id', bad), /Invalid test marker/);
  }
});
