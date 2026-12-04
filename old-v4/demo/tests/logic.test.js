// Run with: node --test demo/tests/logic.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

globalThis.window = {};
require(path.join(__dirname, '..', 'logic.js'));
const Logic = globalThis.window.Logic;

test('probe schedule: one probe per slot, at least 40% of a slot apart', () => {
  for (let run = 0; run < 200; run++) {
    const s = Logic.probeSchedule(1200000, 8);
    assert.strictEqual(s.length, 8);
    for (let i = 1; i < s.length; i++) assert.ok(s[i] - s[i - 1] >= 0.4 * 150000 - 1);
    assert.ok(s[7] < 1200000);
  }
});

test('passage assignment keeps every passage once, split evenly', () => {
  const passages = Array.from({ length: 26 }, (_, i) => ({ id: `p${i}`, wordCount: 260 + i * 7 }));
  const { A, B } = Logic.assignPassages(passages);
  assert.strictEqual(A.length, 13);
  assert.strictEqual(B.length, 13);
  assert.strictEqual(new Set([...A, ...B].map((p) => p.id)).size, 26);
});

test('time limit: 75% of median pace, never below the floor, fallback without data', () => {
  const cfg = { fraction: 0.75, floorMs: 30000, fallbackMsPerUnit: 250 };
  assert.strictEqual(Logic.timeLimitMs([200, 400, 300], 300, cfg), Math.round(300 * 300 * 0.75));
  assert.strictEqual(Logic.timeLimitMs([10], 300, cfg), 30000);
  assert.strictEqual(Logic.timeLimitMs([], 400, cfg), 75000);
});

test('scripted score starts at 57, drops 2-7, never below 42', () => {
  const cfg = { firstScore: 57, lowestScore: 42 };
  let score = Logic.nextScore(null, false, cfg);
  assert.strictEqual(score, 57);
  for (let i = 0; i < 20; i++) {
    const next = Logic.nextScore(score, i % 2 === 0, cfg);
    assert.ok(score - next <= 7 && next >= 42);
    score = next;
  }
  assert.strictEqual(score, 42);
});

test('csv quotes commas, quotes and objects', () => {
  const out = Logic.csv([{ a: 'x,y', b: 'say "hi"', c: { k: 1 } }], ['a', 'b', 'c']);
  assert.strictEqual(out, 'a,b,c\n"x,y","say ""hi""","{""k"":1}"\n');
});

test('ridge regression recovers a linear gaze mapping', () => {
  const X = [];
  const Y = [];
  for (let i = 0; i < 300; i++) {
    const ix = Math.random() - 0.5;
    const iy = Math.random() - 0.5;
    const yaw = (Math.random() - 0.5) * 10;
    X.push([ix, iy, yaw]);
    Y.push([960 + 1500 * ix + 20 * yaw, 540 + 1200 * iy]);
  }
  const model = Logic.ridgeFit(X, Y, 1e-6);
  const [x, y] = Logic.ridgePredict(model, [0.1, -0.2, 2]);
  assert.ok(Math.abs(x - (960 + 150 + 40)) < 1, `x=${x}`);
  assert.ok(Math.abs(y - (540 - 240)) < 1, `y=${y}`);
});

test('ridge regression copes with a feature that never changes', () => {
  const X = Array.from({ length: 50 }, (_, i) => [i / 50, 5]);
  const Y = X.map(([a]) => [100 * a, 0]);
  const model = Logic.ridgeFit(X, Y, 1e-6);
  const [x] = Logic.ridgePredict(model, [0.5, 5]);
  assert.ok(Number.isFinite(x) && Math.abs(x - 50) < 1);
});

// A fake face: eye corners and lids around two centres, iris moved by (dx, dy)
// as a share of the eye width.
function fakeFace(dx, dy) {
  const pts = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const put = (i, x, y) => { pts[i] = { x: x / 1280, y: y / 720 }; };
  const eye = (cx, corners, lids, iris) => {
    put(corners[0], cx - 30, 300); put(corners[1], cx + 30, 300);
    put(lids[0], cx, 292); put(lids[1], cx, 308);
    put(iris, cx + 60 * dx, 300 + 60 * dy);
  };
  eye(560, [33, 133], [159, 145], 468);
  eye(720, [362, 263], [386, 374], 473);
  return pts;
}

test('eye features: iris offset is measured in eye widths, both eyes the same way', () => {
  const f = Logic.eyeFeatures(fakeFace(0.1, -0.05), 1280, 720);
  for (const side of ['r', 'l']) {
    assert.ok(Math.abs(f[`${side}_iris_x`] - 0.1) < 1e-9);
    assert.ok(Math.abs(f[`${side}_iris_y`] + 0.05) < 1e-9);
    assert.ok(Math.abs(f[`${side}_open`] - 16 / 60) < 1e-9);
  }
  assert.strictEqual(Logic.eyeFeatures([], 1280, 720), null);
});

test('eye features: swapped iris numbers still go to the right eye', () => {
  const face = fakeFace(0.1, 0);
  [face[468], face[473]] = [face[473], face[468]];
  const f = Logic.eyeFeatures(face, 1280, 720);
  assert.ok(Math.abs(f.r_iris_x - 0.1) < 1e-9 && Math.abs(f.l_iris_x - 0.1) < 1e-9);
});

test('head pose: same angles from row-major and column-major matrices', () => {
  const yaw = 20 * Math.PI / 180;
  // Rotation about the vertical axis, plus a translation.
  const R = [[Math.cos(yaw), 0, Math.sin(yaw)], [0, 1, 0], [-Math.sin(yaw), 0, Math.cos(yaw)]];
  const t = [1, -2, -45];
  const rowMajor = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rowMajor.push(i < 3 ? (j < 3 ? R[i][j] : t[i]) : (j === 3 ? 1 : 0));
  const colMajor = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) colMajor.push(rowMajor[i * 4 + j]);
  for (const data of [rowMajor, colMajor]) {
    const p = Logic.headPose(data);
    assert.ok(Math.abs(p.yaw - 20) < 1e-9, `yaw=${p.yaw}`);
    assert.ok(Math.abs(p.pitch) < 1e-9 && Math.abs(p.roll) < 1e-9);
    assert.deepStrictEqual([p.tx, p.ty, p.tz], t);
  }
});

/* ---------- Gaze accuracy helpers ---------- */

const gazeRow = (ix, iy, extra = {}) => ({
  face: 1, r_iris_x: ix, r_iris_y: iy, l_iris_x: ix, l_iris_y: iy, r_open: 0.3, l_open: 0.3,
  blink_left: 0.05, blink_right: 0.05, yaw: 0, pitch: 0, roll: 0, tx: 0, ty: 0, tz: -55, ...extra,
});

test('gaze features: none for closed eyes or no face, more terms for quadratic', () => {
  assert.strictEqual(Logic.gazeFeatures(gazeRow(0, 0, { blink_left: 0.9 }), 'linear'), null);
  assert.strictEqual(Logic.gazeFeatures({ face: 0 }, 'linear'), null);
  assert.strictEqual(Logic.gazeFeatures(gazeRow(0.1, 0), 'linear').length, 4);
  assert.strictEqual(Logic.gazeFeatures(gazeRow(0.1, 0), 'quadratic').length, 7);
});

test('outlier removal drops glances away from the dot', () => {
  const target = { x_px: 100, y_px: 100 };
  const samples = [];
  for (let i = 0; i < 20; i++) samples.push({ x: Logic.gazeFeatures(gazeRow(0.1 + 0.002 * (i % 3), 0), 'linear'), target });
  samples.push({ x: Logic.gazeFeatures(gazeRow(-0.2, 0.1), 'linear'), target });
  const kept = Logic.dropOutliers(samples);
  assert.strictEqual(kept.length, 20);
  // Head-movement frames are never dropped.
  const head = samples.map((s) => ({ ...s, target: { ...target, head: true } }));
  assert.strictEqual(Logic.dropOutliers(head).length, 21);
});

test('gaze model: picks quadratic when the mapping is curved, and predicts well', () => {
  const samples = [];
  const xs = [-0.3, -0.15, 0, 0.15, 0.3];
  for (const a of xs) for (const b of xs) {
    const target = { x_px: Math.round(720 + 2000 * a + 3000 * a * a), y_px: Math.round(450 + 1200 * b + 800 * b * b) };
    for (let k = 0; k < 6; k++) samples.push({ row: gazeRow(a + (k - 2.5) * 0.001, b), target });
  }
  const model = Logic.fitGazeModel(samples, { lambdas: [0.0001, 0.1] });
  assert.strictEqual(model.kind, 'quadratic');
  const p = Logic.predictGaze(model, gazeRow(0.15, 0.15));
  assert.ok(Math.hypot(p[0] - (720 + 300 + 67.5), p[1] - (450 + 180 + 18)) < 10, `p=${p}`);
  assert.ok(model.tried.length === 4);
});

test('gaze quality: accuracy is the offset, precision is the jitter', () => {
  const target = { x_px: 500, y_px: 500 };
  const samples = [[510, 500], [530, 500], [520, 490], [520, 510]].map((x) => ({ x, target }));
  const q = Logic.gazeQuality((x) => x, samples, 40);
  assert.strictEqual(q.accuracy_px, 20);
  assert.ok(q.precision_px > 5 && q.precision_px < 12);
  assert.strictEqual(q.accuracy_deg, 0.5);
});

test('pixels per degree: about 36 at 55 cm on a 96 dpi screen', () => {
  const v = Logic.pxPerDegree(55);
  assert.ok(v > 35 && v < 38, `v=${v}`);
});

test('One Euro filter: smooths jitter on a still point, follows a big jump', () => {
  const f = Logic.oneEuro({ minCutoff: 0.8, beta: 0.004 });
  let seed = 1;
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 100; };
  const raw = [], out = [];
  for (let i = 0; i < 60; i++) { const v = 500 + noise(); raw.push(v); out.push(f(i * 33, v)); }
  const sd = (a) => { const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / a.length); };
  assert.ok(sd(out.slice(10)) < 0.6 * sd(raw.slice(10)));
  let last;
  for (let i = 60; i < 75; i++) last = f(i * 33, 1200);
  assert.ok(last > 1100, `last=${last}`);
  assert.strictEqual(f(5000, null), null);
});

test('drift offset: applied when small, refused when too large', () => {
  const target = { x_px: 720, y_px: 450 };
  const small = Logic.driftOffset([[700, 440], [702, 438], [698, 442], null], target, 200);
  assert.ok(small.ok && small.dx === 20 && small.dy === 10);
  const big = Logic.driftOffset([[300, 450], [300, 450], [300, 450]], target, 200);
  assert.ok(!big.ok && big.reason === 'too_large');
  assert.strictEqual(Logic.driftOffset([[1, 1]], target, 200).reason, 'too_few_frames');
});

test('head shift compared with calibration', () => {
  const ref = Logic.headReference([gazeRow(0, 0), gazeRow(0, 0, { yaw: 2 }), gazeRow(0, 0, { yaw: 4 })]);
  assert.strictEqual(ref.yaw, 2);
  const s = Logic.headShift(gazeRow(0, 0, { yaw: 5, pitch: 4, tz: -60.5 }), ref);
  assert.strictEqual(s.turn_deg, 5);
  assert.ok(Math.abs(s.distance_change - 0.1) < 1e-9);
  assert.strictEqual(Logic.headShift({ face: 0 }, ref), null);
});

test('camera set-up checks', () => {
  const good = Logic.setupChecks({ face: true, faceWidth: 0.2, centerX: 0.5, centerY: 0.45, yaw: 2, roll: 1, brightness: 130, contrast: 0.1 });
  assert.ok(good.every((c) => c.ok));
  const bad = Logic.setupChecks({ face: true, faceWidth: 0.08, centerX: 0.8, centerY: 0.45, yaw: 20, roll: 1, brightness: 40 });
  assert.deepStrictEqual(bad.filter((c) => !c.ok).map((c) => c.key), ['distance', 'centre', 'angle', 'light']);
  assert.strictEqual(Logic.setupChecks({ face: false })[0].key, 'face');
});

test('passage assignment with a per-block number: matched pairs, no repeats', () => {
  const passages = Array.from({ length: 14 }, (_, i) => ({ id: `p${i}`, wordCount: 200 + i * 5 }));
  for (let run = 0; run < 50; run++) {
    const { A, B } = Logic.assignPassages(passages, 3);
    assert.strictEqual(A.length, 3);
    assert.strictEqual(B.length, 3);
    assert.strictEqual(new Set([...A, ...B].map((p) => p.id)).size, 6);
    const sum = (list) => list.reduce((s, p) => s + p.wordCount, 0);
    assert.ok(Math.abs(sum(A) - sum(B)) <= 15);
  }
});
