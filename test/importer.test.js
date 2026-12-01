const { test } = require('node:test');
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const { parseWorkbook, parseLifts, parseDistance, parseWeekLabel } = require('../src/main/importer');
const { openDatabase } = require('../src/main/db');

// A small made-up workbook in the same layout as a Year Calendar sheet.
function sampleWorkbook() {
  const wb = new ExcelJS.Workbook();
  const a = wb.addWorksheet('2026');
  a.addRow(['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Week Total', 'Monday weigh in/ picture', '1000 lb club progress\nB/S/D', 'Sum', 'Life events', 'Milestones ig?', 'Weight goal is', 200]);
  a.addRow(['Jan.1 - Jan.4', null, null, null, 1, null, null, 2, { formula: 'SUM(B2:H2)' }, 250]);
  a.addRow(['Jan.5', 0.5, null, 'Beach', null, null, null, null, { formula: 'SUM(B3:H3)' }, 249, '185/0/295', 480, 'Trip', 'First 5k']);
  const b = wb.addWorksheet('2023');
  b.addRow([' ', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Week Total', 'Mix monday', '', 'Thursday weigh in/ picture', 'Practice singing', 'Cover']);
  b.addRow(['Jan.1 - Jan.7', '1.75 miles, 50/50/10', null, '3 miles', null, null, null, null, null, 'X', null, 255.8, 'X', 'oof']);
  wb.addWorksheet('Notes').addRow(['ignore me']);
  return wb;
}

test('cell parsers', () => {
  assert.deepEqual(parseLifts('185/225/0'), { bench: 185, squat: 225 });
  assert.deepEqual(parseLifts('185 - Bench\n275 - Dead\n205 - Squat (5x5 tho)'), { bench: 185, deadlift: 275 });
  assert.deepEqual(parseLifts('195 - Bench\n325 - Dead\n275 - Squat (1rm)'), { bench: 195, deadlift: 325, squat: 275 });
  assert.equal(parseDistance('1.75 miles, 50/50/10'), 1.75);
  assert.equal(parseDistance('Hawaii'), null);
  assert.equal(parseDistance(0), null);
  assert.equal(parseWeekLabel('Sept.7', 2025).getMonth(), 8);
  assert.equal(parseWeekLabel('Totals', 2025), null);
});

test('parses a workbook into metrics, entries and journal', () => {
  const d = parseWorkbook(sampleWorkbook());
  assert.ok(d.years.includes('2023') && d.years.includes('2026'));
  assert.ok(!d.years.includes('Notes'));
  const run = d.entries.filter((e) => e.metric === 'Running');
  // 2026 starts on a Thursday, so the Sunday of that first week is Jan 4
  assert.deepEqual(run.filter((e) => e.day.startsWith('2026')).map((e) => [e.day, e.value]), [['2026-01-01', 1], ['2026-01-04', 2], ['2026-01-05', 0.5]]);
  // 2023 sheet starts on Sunday: Jan 1 2023 is a Sunday
  assert.deepEqual(run.filter((e) => e.day.startsWith('2023')).map((e) => [e.day, e.value]), [['2023-01-01', 1.75], ['2023-01-03', 3]]);
  const weight = d.metrics.find((m) => m.name === 'Weight');
  assert.equal(weight.goal, 200);
  assert.ok(d.entries.some((e) => e.metric === 'Weight' && e.day === '2023-01-05' && e.value === 255.8), 'Thursday weigh-in');
  assert.ok(d.entries.some((e) => e.metric === 'Bench' && e.value === 185));
  assert.ok(!d.entries.some((e) => e.metric === 'Squat'), 'zero lifts skipped');
  assert.ok(d.entries.some((e) => e.metric === 'Mix Monday'));
  assert.ok(d.entries.some((e) => e.metric === 'Singing practice'));
  const j = d.journal.find((x) => x.week === '2026-01-05');
  assert.deepEqual([j.events, j.milestone], ['Trip', 'First 5k']);
  assert.ok(d.journal.some((x) => x.events === 'Cover: oof'));
});

test('importing twice replaces the import and keeps what was typed in the app', async () => {
  const db = await openDatabase(null);
  const parsed = parseWorkbook(sampleWorkbook());
  db.importData(parsed);
  const first = db.lifeSnapshot();
  const run = first.metrics.find((m) => m.name === 'Running');
  db.logEntry(run.id, 4, '2026-01-06');
  db.setJournal('2026-01-12', { events: 'typed by hand' });
  db.setJournal('2026-01-05', { milestone: 'edited in app' });
  db.importData(parsed);
  const second = db.lifeSnapshot();
  assert.equal(second.metrics.length, first.metrics.length);
  assert.equal(second.entries.length, first.entries.length + 1, 'no duplicates, hand entry kept');
  assert.equal(second.journal.find((j) => j.week === '2026-01-12').events, 'typed by hand');
  assert.equal(second.journal.find((j) => j.week === '2026-01-05').milestone, 'edited in app');
});
