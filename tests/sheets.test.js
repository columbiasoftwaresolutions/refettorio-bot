const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGuestHistory, guestLogRow, pantryGuestLogRow } = require('../sheets');

test('Guest Log rows leave ZIP and age blank when missing', () => {
  const row = guestLogRow({ name: 'Ana', visitType: 'Taking Away', meals: 2, timestamp: '2026-11-30T17:00:00Z' });
  assert.deepEqual(row.slice(1), ['Ana', '', 'Taking Away', '', 0, 2, '']);
});

test('Pantry Guest Log rows leave ZIP and age blank when missing', () => {
  const row = pantryGuestLogRow({ name: 'Ana', zipCode: '', ageRange: '', bags: 3, firstVisit: true, timestamp: '2026-11-30T17:00:00Z' });
  assert.deepEqual(row.slice(1), ['Ana', '', '', 0, 3, 'Yes']);
});

test('guest history handles blank ZIPs and keeps the last known ZIP', () => {
  const rows = [
    ['Name', 'Zip Code'],
    ['Ana', '10027'],
    ['Ana', ''],            // later visit, ZIP skipped
    ['Ben'],                // ZIP cell missing entirely
    ['Anonymous Guest', ''],
    ['', '10031'],
  ];
  assert.deepEqual(buildGuestHistory(rows), [
    { name: 'Ana', zipCode: '10027' },
    { name: 'Ben', zipCode: '' },
  ]);
  assert.deepEqual(buildGuestHistory(undefined), []);
});
