// Reads a "Year Calendar" style workbook: one sheet per year, one row per week,
// Monday..Sunday distance columns, a weekly weigh-in, 1000 lb club lifts, life events and milestones.
// Columns are found by their header text, so small layout changes between years are fine.

const ExcelJS = require('exceljs');
const { localDay, weekOf } = require('./db');

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const METRICS = {
  distance: { name: 'Running', unit: 'mi', kind: 'sum' },
  weight: { name: 'Weight', unit: 'lb', kind: 'latest', goalDir: 'down' },
  bench: { name: 'Bench', unit: 'lb', kind: 'best', grp: '1000 lb club', grpGoal: 1000 },
  squat: { name: 'Squat', unit: 'lb', kind: 'best', grp: '1000 lb club', grpGoal: 1000 },
  deadlift: { name: 'Deadlift', unit: 'lb', kind: 'best', grp: '1000 lb club', grpGoal: 1000 },
  mix: { name: 'Mix Monday', unit: 'sessions', kind: 'sum' },
  singing: { name: 'Singing practice', unit: 'sessions', kind: 'sum' },
};

function cellText(v) {
  if (v == null) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if ('result' in v) return cellText(v.result);
    if (v.text) return String(v.text);
    if (v instanceof Date) return v.toISOString();
    return '';
  }
  return String(v);
}
function cellNumber(v) {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && typeof v.result === 'number') return v.result;
  return null;
}

/** "Jan.5" / "Jan.1 - Jan.4" / "Sept.7" -> Date for that year, or null. */
function parseWeekLabel(label, year) {
  const m = /^\s*([A-Za-z]{3,4})\.?\s*(\d{1,2})/.exec(cellText(label));
  if (!m) return null;
  const mon = MONTHS[m[1].toLowerCase()];
  if (mon == null) return null;
  return new Date(year, mon, Number(m[2]), 12);
}

/** Leading distance in a daily cell: 2, "2.5", "1.75 miles, 50/50/10". Notes like "Hawaii" -> null. */
function parseDistance(v) {
  const n = cellNumber(v);
  if (n != null) return n > 0 ? n : null;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(?:mi|miles?)?\b/i.exec(cellText(v));
  return m ? Number(m[1]) : null;
}

/** "185/225/295" (bench/squat/deadlift) or "185 - Bench\n315 - Dead\n245 - Squat". Zeros are skipped. */
function parseLifts(v) {
  const t = cellText(v).trim();
  const out = {};
  const slash = /^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/.exec(t);
  if (slash) {
    [['bench', 1], ['squat', 2], ['deadlift', 3]].forEach(([k, i]) => { const n = Number(slash[i]); if (n > 0) out[k] = n; });
    return out;
  }
  for (const line of t.split(/\n+/)) {
    const m = /(\d+)\s*-\s*(bench|squat|dead)/i.exec(line);
    if (!m) continue;
    const key = m[2].toLowerCase().startsWith('dead') ? 'deadlift' : m[2].toLowerCase();
    // Only clean 1-rep-style numbers count toward a best; "(5x5)" / "(front)" variations are skipped.
    if (/\((?!1rm)/i.test(line)) continue;
    out[key] = Math.max(out[key] || 0, Number(m[1]));
  }
  return out;
}

function parseSheet(ws, year) {
  const header = {};
  ws.getRow(1).eachCell((c, col) => { header[col] = cellText(c.value).toLowerCase(); });
  const dayCols = [];
  let weighCol = null, liftCol = null, eventsCol = null, milestoneCol = null, mixCol = null, singCol = null, coverCol = null;
  let weighDay = 1;
  for (const [colStr, h] of Object.entries(header)) {
    const col = Number(colStr);
    const wd = WEEKDAYS.indexOf(h.trim());
    if (wd >= 0) dayCols.push({ col, wd });
    else if (h.includes('weigh')) { weighCol = col; const w = WEEKDAYS.findIndex((d) => h.startsWith(d)); if (w >= 0) weighDay = w; }
    else if (h.includes('1000')) liftCol = col;
    else if (h.includes('life event')) eventsCol = col;
    else if (h.includes('milestone')) milestoneCol = col;
    else if (h.includes('mix')) mixCol = col;
    else if (h.includes('singing')) singCol = col;
    else if (h.trim() === 'cover') coverCol = col;
  }
  if (!dayCols.length) return null;
  const firstWd = dayCols.reduce((a, b) => (a.col < b.col ? a : b)).wd;

  const entries = [], journal = [];
  let goal = null;
  ws.eachRow((row, r) => {
    // A side note like "Weight goal is | 230" anywhere on the sheet
    row.eachCell((c, col) => {
      if (/weight goal/i.test(cellText(c.value))) {
        const n = cellNumber(row.getCell(col + 1).value);
        if (n) goal = n;
      }
    });
    if (r === 1) return;
    const start = parseWeekLabel(row.getCell(1).value, year);
    if (!start) return;
    // The date of the sheet's first day column in this row's week.
    const anchor = new Date(start);
    anchor.setDate(anchor.getDate() - ((start.getDay() - firstWd + 7) % 7));
    const dayFor = (wd) => { const d = new Date(anchor); d.setDate(d.getDate() + ((wd - firstWd + 7) % 7)); return localDay(d.getTime()); };
    const weekDay = (wd) => { const d = dayFor(wd); return d.slice(0, 4) === String(year) ? d : localDay(start.getTime()); };

    for (const { col, wd } of dayCols) {
      const v = row.getCell(col).value;
      const miles = parseDistance(v);
      const day = weekDay(wd);
      if (miles != null) entries.push({ metric: METRICS.distance.name, day, value: miles, note: typeof v === 'string' && v.trim() !== String(miles) ? v.trim() : null });
    }
    const wkDay = weekDay(weighDay);
    if (weighCol) {
      const w = cellNumber(row.getCell(weighCol).value);
      if (w && w > 50) entries.push({ metric: METRICS.weight.name, day: wkDay, value: w });
    }
    if (liftCol) {
      const lifts = parseLifts(row.getCell(liftCol).value);
      for (const [k, n] of Object.entries(lifts)) entries.push({ metric: METRICS[k].name, day: wkDay, value: n });
    }
    const ticked = (col) => col && /^x$/i.test(cellText(row.getCell(col).value).trim());
    if (ticked(mixCol)) entries.push({ metric: METRICS.mix.name, day: wkDay, value: 1 });
    if (ticked(singCol)) entries.push({ metric: METRICS.singing.name, day: wkDay, value: 1 });

    const text = (col) => (col ? cellText(row.getCell(col).value).trim() : '');
    const cover = text(coverCol);
    const events = [text(eventsCol), cover && `Cover: ${cover}`].filter(Boolean).join('\n');
    const milestone = text(milestoneCol);
    if (events || milestone) journal.push({ week: weekOf(localDay(start.getTime())), events, milestone });
  });
  return { entries, journal, goal };
}

/** Parse an ExcelJS workbook. Sheets must be named by year (e.g. "2025"). */
function parseWorkbook(wb) {
  const years = [], entries = [], journal = [];
  let weightGoal = null;
  for (const ws of wb.worksheets) {
    const year = Number(String(ws.name).trim());
    if (!(year > 1990 && year < 2200)) continue;
    const res = parseSheet(ws, year);
    if (!res) continue;
    years.push(String(year));
    entries.push(...res.entries);
    // A week that straddles New Year can appear on both sheets: merge rather than duplicate.
    for (const j of res.journal) {
      const prev = journal.find((x) => x.week === j.week);
      if (prev) { prev.events = [prev.events, j.events].filter(Boolean).join('\n'); prev.milestone = [prev.milestone, j.milestone].filter(Boolean).join('\n'); }
      else journal.push(j);
    }
    if (res.goal && (weightGoal == null || year >= weightGoal.year)) weightGoal = { year, value: res.goal };
  }
  const used = new Set(entries.map((e) => e.metric));
  const metrics = Object.values(METRICS).filter((m) => used.has(m.name))
    .map((m) => (m.name === 'Weight' && weightGoal ? { ...m, goal: weightGoal.value } : m));
  // entries from the first sheet's partial week can land in the previous year; include that year so re-import clears it
  const allYears = [...new Set([...years, ...entries.map((e) => e.day.slice(0, 4))])];
  return { years: allYears, metrics, entries, journal };
}

async function readWorkbookFile(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return parseWorkbook(wb);
}

module.exports = { parseWorkbook, readWorkbookFile, parseLifts, parseDistance, parseWeekLabel };
