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

test('timestamps are written as real New York date-times, like the existing rows', () => {
  const { sheetsSerialEastern, rowToCells, guestLogRow, pantryGuestLogRow } = require('../sheets');
  // 3:03 PM in New York on Nov 24 2026 (EST) — the sheet's last real row shows exactly this
  const serial = sheetsSerialEastern('2026-11-24T20:03:00Z');
  assert.equal(serial.toFixed(6), (46350 + (15 * 60 + 3) / 1440).toFixed(6));
  // Daylight time is handled too: 5:30 PM EDT on Jul 1 2026
  assert.equal(sheetsSerialEastern('2026-07-01T21:30:00Z').toFixed(6), (46204 + (17 * 60 + 30) / 1440).toFixed(6));

  const ts = '2026-11-24T20:03:00Z';
  const cells = rowToCells(guestLogRow({ name: '=HYPERLINK("x")', ageRange: '60+', children: 1, meals: 2, firstVisit: true, timestamp: ts }), ts);
  assert.deepEqual(cells[0].userEnteredFormat, { numberFormat: { type: 'DATE_TIME', pattern: 'm/d/yyyy, h:mm am/pm' } });
  assert.equal(typeof cells[0].userEnteredValue.numberValue, 'number');
  assert.deepEqual(cells[1], { userEnteredValue: { stringValue: '=HYPERLINK("x")' } }); // text, never a formula
  assert.deepEqual(cells[2], {});                                    // ZIP left truly empty
  assert.deepEqual(cells[5], { userEnteredValue: { numberValue: 1 } }); // children as a number
  assert.deepEqual(cells[6], { userEnteredValue: { numberValue: 2 } }); // meals as a number
  assert.deepEqual(cells[7], { userEnteredValue: { stringValue: 'Yes' } });
  assert.equal(cells.length, 8);
  assert.equal(rowToCells(pantryGuestLogRow({ timestamp: ts }), ts).length, 7);
});

test('exact tail-row repair only matches exact rows at the very end of a tab', () => {
  const { matchTailRows, sheetsSerialEastern } = require('../sheets');
  const ts = (iso) => sheetsSerialEastern(iso);
  const real = [ts('2026-11-24T20:03:00Z'), 'Eduardo Diaz', 10035, 'Dining In', '18-59', 0, 1];
  const stray1 = [ts('2026-12-01T03:03:13Z'), 'Anonymous Guest', undefined, 'Dining In', '60+', 1, 3, 'Yes'];
  const stray2 = [ts('2026-12-01T03:03:26Z'), 'Anonymous Guest', undefined, undefined, undefined, 0, 1];
  const t1 = { tab: 'Guest Log', timestamp: '2026-12-01T03:03:13Z', values: ['Anonymous Guest', '', 'Dining In', '60+', 1, 3, 'Yes'] };
  const t2 = { tab: 'Guest Log', timestamp: '2026-12-01T03:03:26Z', values: ['Anonymous Guest', '', '', '', 0, 1, ''] };

  assert.deepEqual(matchTailRows([real, stray1, stray2], 100, [t1, t2]), { ok: true, rows: [101, 102] });
  // A real row after the stray ones: refuse
  assert.equal(matchTailRows([stray1, stray2, real], 100, [t1, t2]).ok, false);
  // Any cell different: refuse
  assert.equal(matchTailRows([real, stray1, stray2], 100, [{ ...t1, values: ['Anonymous Guest', '', 'Dining In', '60+', 1, 4, 'Yes'] }, t2]).ok, false);
  // Timestamp off by more than a second: refuse
  assert.equal(matchTailRows([real, stray1, stray2], 100, [{ ...t1, timestamp: '2026-12-01T03:03:20Z' }, t2]).ok, false);
  // Duplicate identical rows (ambiguous): refuse
  assert.equal(matchTailRows([stray2, stray2], 100, [t2]).ok, false);
  // Never matches a real guest
  assert.equal(matchTailRows([real], 100, [{ tab: 'Guest Log', timestamp: '2026-11-24T20:03:00Z', values: ['Eduardo Diaz', 10035, 'Dining In', '18-59', 0, 2] }]).ok, false);
});
