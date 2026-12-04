// Compares the old gaze pipeline with the new one on simulated webcam data.
// This is a check of the math only. It is NOT a measurement with real people.
// Run with: node demo/tools/simulate_gaze.js
'use strict';
const path = require('node:path');
globalThis.window = {};
require(path.join(__dirname, '..', 'logic.js'));
const L = globalThis.window.Logic;

let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-12)) * Math.cos(2 * Math.PI * rand());

const W = 1440, H = 900, PX_PER_CM = 96 / 2.54, FPS = 20;
const deg = Math.PI / 180;

// One simulated person: their own eye size, asymmetry and noise.
function person() {
  return {
    kx: 0.38 + 0.06 * gauss() * 0.5, ky: 0.26 + 0.04 * gauss() * 0.5,
    bias: [0.02 * gauss(), 0.02 * gauss()],
    noise: 0.012 + 0.006 * rand(), poseNoise: 0.6,
  };
}

// One frame: the person looks at screen point (sx, sy) with head h.
function frame(p, sx, sy, h, blink = false) {
  const X = (sx - W / 2) / PX_PER_CM;
  const Y = sy / PX_PER_CM + 1;
  const ax = Math.atan2(X - h.tx, h.tz) - h.yaw * deg;
  const ay = Math.atan2(Y - h.ty, h.tz) - h.pitch * deg;
  const eye = (side) => ({
    x: p.kx * Math.sin(ax) + p.bias[0] + (side === 'l' ? 0.01 : 0) + p.noise * gauss(),
    y: p.ky * Math.sin(ay) + p.bias[1] + 0.05 * Math.sin(ax) ** 2 + p.noise * gauss(),
  });
  const r = eye('r'), l = eye('l');
  const open = 0.3 - 0.12 * Math.sin(ay) + 0.01 * gauss();
  return {
    face: 1, r_iris_x: r.x, r_iris_y: r.y, l_iris_x: l.x, l_iris_y: l.y, r_open: open, l_open: open,
    blink_left: blink ? 0.9 : 0.05, blink_right: blink ? 0.9 : 0.05,
    yaw: h.yaw + p.poseNoise * gauss(), pitch: h.pitch + p.poseNoise * gauss(), roll: h.roll + 0.3 * gauss(),
    tx: h.tx + 0.2 * gauss(), ty: h.ty + 0.2 * gauss(), tz: -(h.tz + 0.4 * gauss()),
  };
}

const headAt = (base, wobble) => ({
  yaw: base.yaw + wobble * gauss(), pitch: base.pitch + wobble * gauss(), roll: base.roll + 0.5 * wobble * gauss(),
  tx: base.tx + 0.5 * wobble * gauss(), ty: base.ty + 0.5 * wobble * gauss(), tz: base.tz + wobble * gauss(),
});

// Frames for a list of dots. Some frames are glances away or late arrivals.
function dots(p, list, base, { collectS, glance = 0.08 }) {
  const out = [];
  for (const [xp, yp] of list) {
    const target = { x_px: Math.round((xp / 100) * W), y_px: Math.round((yp / 100) * H) };
    const h = headAt(base, 0.8);
    const n = Math.round(collectS * FPS);
    for (let i = 0; i < n; i++) {
      let sx = target.x_px, sy = target.y_px;
      if (rand() < glance) { sx = rand() * W; sy = rand() * H; }
      else if (i < 3 && rand() < 0.4) { sx = (sx + W / 2) / 2; sy = (sy + H / 2) / 2; }
      out.push({ row: frame(p, sx, sy, h, rand() < 0.03), target });
    }
  }
  return out;
}

// Old pipeline (before this change): averaged iris, linear ridge, lambda 0.05.
function oldFeatures(row) {
  if (Math.max(row.blink_left, row.blink_right) > 0.5) return null;
  return [(row.r_iris_x + row.l_iris_x) / 2, (row.r_iris_y + row.l_iris_y) / 2, (row.r_open + row.l_open) / 2,
    row.yaw, row.pitch, row.roll, row.tx, row.ty, row.tz];
}
function oldFit(samples) {
  const ok = samples.map((s) => ({ x: oldFeatures(s.row), target: s.target })).filter((s) => s.x);
  const m = L.ridgeFit(ok.map((s) => s.x), ok.map((s) => [s.target.x_px, s.target.y_px]), 0.05);
  return (row) => { const x = oldFeatures(row); return x ? L.ridgePredict(m, x) : null; };
}
function newFit(samples) {
  const m = L.fitGazeModel(samples);
  return { predict: (row) => L.predictGaze(m, row), model: m };
}

function error(predict, samples, offset = { dx: 0, dy: 0 }) {
  const preds = samples.map((s) => { const p = predict(s.row); return p ? { x: [p[0] + offset.dx, p[1] + offset.dy], target: s.target } : null; }).filter(Boolean);
  return L.gazeQuality((x) => x, preds, L.pxPerDegree(55));
}

const grid9 = [];
for (const y of [10, 50, 90]) for (const x of [10, 50, 90]) grid9.push([x, y]);
const grid13 = grid9.concat([[30, 30], [70, 30], [30, 70], [70, 70]]);
const test = [[30, 50], [70, 50], [50, 30], [50, 70], [20, 80], [80, 20], [40, 60], [60, 40]];

const rows = [];
const N = 30;
for (let k = 0; k < N; k++) {
  const p = person();
  const base = { yaw: 3 * gauss(), pitch: 3 * gauss(), roll: 2 * gauss(), tx: 2 * gauss(), ty: 2 * gauss(), tz: 55 + 5 * gauss() };
  const oldCal = dots(p, grid9, base, { collectS: 1.5 });
  const newCal = dots(p, grid13, base, { collectS: 1.4 });
  // Head-movement step: look at the middle dot and slowly move the head.
  const headCal = [];
  const mid = { x_px: W / 2, y_px: H / 2, head: true };
  for (let i = 0; i < 5 * FPS; i++) {
    const ph = (2 * Math.PI * i) / (5 * FPS);
    const h = { ...base, yaw: base.yaw + 6 * Math.sin(ph), pitch: base.pitch + 4 * Math.sin(2 * ph), tx: base.tx + 2 * Math.sin(ph), ty: base.ty + 1.5 * Math.cos(ph), tz: base.tz + 3 * Math.sin(3 * ph) };
    headCal.push({ row: frame(p, rand() < 0.03 ? rand() * W : mid.x_px, mid.y_px, h, rand() < 0.03), target: mid });
  }
  const oldP = oldFit(oldCal);
  const { predict: newP, model } = newFit(newCal.concat(headCal));
  const { predict: newNoHead } = newFit(newCal);
  // Right after calibration.
  const now = dots(p, test, base, { collectS: 1.5, glance: 0.03 });
  // Ten minutes later: the person slid down and leaned in a little.
  const later = { ...base, pitch: base.pitch + 3, ty: base.ty + 2, tz: base.tz - 4, yaw: base.yaw + 2 };
  const drifted = dots(p, test, later, { collectS: 1.5, glance: 0.03 });
  const driftDot = dots(p, [[50, 50]], later, { collectS: 1.0, glance: 0.03 });
  const off = L.driftOffset(driftDot.map((s) => newP(s.row)), driftDot[0].target, 0.15 * W);
  const offset = off.ok ? { dx: off.dx, dy: off.dy } : { dx: 0, dy: 0 };
  // Smoothing: precision on a still fixation, raw vs One Euro.
  const fx = L.oneEuro({ minCutoff: 0.8, beta: 0.004 }), fy = L.oneEuro({ minCutoff: 0.8, beta: 0.004 });
  const still = dots(p, [[50, 50]], base, { collectS: 3, glance: 0 });
  const rawPts = [], smPts = [];
  still.forEach((s, i) => {
    const g = newP(s.row);
    if (!g) return;
    rawPts.push(g);
    smPts.push([fx(i * 50, g[0]), fy(i * 50, g[1])]);
  });
  const jitter = (pts) => {
    const pts2 = pts.slice(10);
    const mx = L.median(pts2.map((q) => q[0])), my = L.median(pts2.map((q) => q[1]));
    return Math.sqrt(pts2.reduce((s, q) => s + (q[0] - mx) ** 2 + (q[1] - my) ** 2, 0) / pts2.length);
  };
  rows.push({
    old_now: error(oldP, now).mean_error_px,
    new_now: error(newP, now).mean_error_px,
    old_later: error(oldP, drifted).mean_error_px,
    new_later_nohead: error(newNoHead, drifted).mean_error_px,
    new_later_nodrift: error(newP, drifted).mean_error_px,
    new_later_drift: error(newP, drifted, offset).mean_error_px,
    jitter_raw: jitter(rawPts), jitter_smooth: jitter(smPts),
    kind: model.kind,
  });
}

const avg = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
const pxDeg = L.pxPerDegree(55);
const line = (name, k) => console.log(`${name.padEnd(48)} ${avg(k).toFixed(0).padStart(5)} px  (${(avg(k) / pxDeg).toFixed(2)} deg, ${(100 * avg(k) / W).toFixed(1)}% of width)`);
console.log(`Simulated ${N} people, screen ${W}x${H} CSS px, 55 cm away. Mean error on test dots:`);
line('Old: right after calibration', 'old_now');
line('New: right after calibration', 'new_now');
line('Old: after head moved (10 min later)', 'old_later');
line('New, no head step: after head moved', 'new_later_nohead');
line('New: after head moved, no drift check', 'new_later_nodrift');
line('New: after head moved, with drift check', 'new_later_drift');
console.log(`Jitter on a still dot: raw ${avg('jitter_raw').toFixed(0)} px, smoothed ${avg('jitter_smooth').toFixed(0)} px`);
console.log(`Model chosen: quadratic ${rows.filter((r) => r.kind === 'quadratic').length} of ${N}`);
