// Re-fits the gaze model of a recorded session with the current code, and
// reports the error on the test dots and on the drift dots that came later.
// Use it to check a change to the gaze model on real data.
// Run with: node demo/tools/replay_session.js <session folder> [screen width in px]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
globalThis.window = {};
require(path.join(__dirname, '..', 'logic.js'));
const L = globalThis.window.Logic;

function readCsv(file) {
  const text = fs.readFileSync(file, 'utf8');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] !== '' && !Number.isNaN(+r[i]) ? +r[i] : r[i]])));
}

const dir = process.argv[2];
if (!dir) { console.log('Usage: node demo/tools/replay_session.js <session folder> [screen width]'); process.exit(1); }
const find = (name) => fs.readdirSync(dir).find((f) => f.endsWith(name));
const gaze = readCsv(path.join(dir, find('gaze.csv'))).filter((g) => g.face === 1);
const events = readCsv(path.join(dir, find('events.csv')));
const session = find('session.json') ? JSON.parse(fs.readFileSync(path.join(dir, find('session.json')), 'utf8')) : {};
const cfg = session.config || {};
const dotMs = cfg.calibrationDotMs || 2000;
const g = cfg.gaze || {};
const dur = { train: dotMs, test: dotMs, head: g.headMoveMs || 6000, drift: (g.drift && g.drift.dotMs) || 1500 };
const settle = { train: Math.min(g.settleMs || 600, dotMs / 2), test: Math.min(g.settleMs || 600, dotMs / 2), head: Math.min(g.settleMs || 600, dotMs / 2), drift: (g.drift && g.drift.settleMs) || 500 };
const start = events.find((e) => e.type === 'session_start');
const width = +process.argv[3] || (start ? +JSON.parse(start.detail).screen.split('x')[0] : 1440);

const dots = events.filter((e) => e.type === 'calibration_dot').map((e) => ({ t: e.t_ms, ...JSON.parse(e.detail) }));
const starts = events.filter((e) => e.type === 'calibration_start').map((e) => e.t_ms).concat([Infinity]);
const frames = (d) => gaze.filter((r) => r.t_ms >= d.t + settle[d.phase] && r.t_ms < d.t + dur[d.phase]);
const allDrift = [];
for (let i = 0; i + 1 < starts.length; i++) {
  const seg = dots.filter((d) => d.t >= starts[i] && d.t < starts[i + 1]);
  const train = seg.filter((d) => d.phase === 'train' || d.phase === 'head')
    .flatMap((d) => frames(d).map((row) => ({ row, target: { x_px: d.x_px, y_px: d.y_px, ...(d.phase === 'head' ? { head: true } : {}) } })));
  if (!train.length) continue;
  // The current code's settings, not the ones saved with the session.
  const model = L.fitGazeModel(train);
  if (!model) continue;
  const error = (d) => {
    const p = frames(d).map((r) => L.predictGaze(model, r)).filter(Boolean);
    return p.length < 3 ? null : Math.hypot(L.median(p.map((q) => q[0])) - d.x_px, L.median(p.map((q) => q[1])) - d.y_px);
  };
  const test = seg.filter((d) => d.phase === 'test').map(error).filter((x) => x !== null);
  const drift = seg.filter((d) => d.phase === 'drift').map(error).filter((x) => x !== null);
  allDrift.push(...drift);
  console.log(`Calibration ${i + 1}: ${model.kind}, penalty ${model.lambda}. Test dots ${test.length ? L.median(test).toFixed(0) : '-'} px. Drift dots: ${drift.map((x) => x.toFixed(0)).join(', ') || '-'} px`);
}
if (allDrift.length) {
  const limit = ((g.drift && g.drift.maxPctOfWidth) || 15) / 100 * width;
  console.log(`All drift dots: median ${L.median(allDrift).toFixed(0)} px (${(100 * L.median(allDrift) / width).toFixed(1)}% of the screen width). ${allDrift.filter((x) => x > limit).length} of ${allDrift.length} over the limit of ${limit.toFixed(0)} px.`);
}
