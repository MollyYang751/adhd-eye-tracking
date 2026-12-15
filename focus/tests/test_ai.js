// Tests for the AI part (ai.js). Run:  node focus/tests/test_ai.js
'use strict';
const assert = require('assert');
const AI = require('../ai.js');

const text = { left: 100, top: 400, right: 1100, bottom: 460 };
const screen = { w: 1200, h: 800 };

// Fake gaze: "focused" = small steps along the text line; "distracted" = face often lost, gaze far away.
function fakeRows(kind, seed) {
  let s = seed;
  const rand = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const rows = [];
  let x = 150;
  for (let i = 0; i < 90; i += 1) {
    const t = i * 33;
    if (kind === 'focused') {
      x = x > 1050 ? 150 : x + 20 + rand() * 20;
      rows.push({ t_ms: t, face: 1, gx: x, gy: 430 + rand() * 30, eye_open: 0.3, face_x: 320, face_y: 240, face_w: 200 + rand() });
    } else {
      const lost = rand() < 0.4;
      rows.push({ t_ms: t, face: lost ? 0 : 1, gx: lost ? '' : rand() * 1400 - 100, gy: lost ? '' : rand() * 900,
        eye_open: 0.25, face_x: 320 + rand() * 40, face_y: 240 + rand() * 30, face_w: 190 + rand() * 10 });
    }
  }
  return rows;
}

// 1. Features make sense.
const f1 = AI.windowFeatures(fakeRows('focused', 1), text, screen);
const f2 = AI.windowFeatures(fakeRows('distracted', 2), text, screen);
assert.strictEqual(f1.gaze_lost, 0);
assert(f2.gaze_lost > 0.2, 'distracted: face lost often');
assert(f1.off_text < 0.05, 'focused: gaze on the text');
assert(f2.off_text > 0.5, 'distracted: gaze off the text');
assert(f1.reading_steps > 0.8, 'focused: many small rightward steps');
assert.strictEqual(AI.windowFeatures([], text, screen), null);

// 2. AUC helper.
assert.strictEqual(AI.auc([0.9, 0.8, 0.1, 0.2], [1, 1, 0, 0]), 1);
assert.strictEqual(AI.auc([0.1, 0.2, 0.9, 0.8], [1, 1, 0, 0]), 0);
assert.strictEqual(AI.auc([0.5, 0.5], [1, 0]), 0.5);

// 3. Model learns the difference and the cross-validation check is high.
const rows = [];
for (let i = 0; i < 60; i += 1) rows.push({ ...AI.windowFeatures(fakeRows('focused', 10 + i), text, screen), label: 0 });
for (let i = 0; i < 40; i += 1) rows.push({ ...AI.windowFeatures(fakeRows('distracted', 100 + i), text, screen), label: 1 });
const model = AI.fit(rows);
assert(model.check.auc > 0.95, `AUC should be high, got ${model.check.auc}`);
assert(AI.score(model, f2) > 0.8, 'distracted window scores high');
assert(AI.score(model, f1) < 0.2, 'focused window scores low');
assert.strictEqual(model.importance.length, AI.KEYS.length);

// 4. Missing values do not break it, and only gaze features are used.
const missing = { ...f1, gaze_speed: NaN, x_spread: NaN };
assert(Number.isFinite(AI.score(model, missing)));
assert(!AI.KEYS.some((k) => /face|head|eye_open/.test(k)), 'gaze features only');
assert.strictEqual(model.type, 'random_forest');
assert(Math.abs(model.importance.reduce((a, f) => a + f.weight, 0) - 1) < 1e-9, 'importance adds up to 1');
assert(Number.isFinite(model.check_logistic.auc));

// 5. If both classes look the same, the check is near guessing (no fake skill).
const same = [];
for (let i = 0; i < 80; i += 1) same.push({ ...AI.windowFeatures(fakeRows('focused', 500 + i), text, screen), label: i % 2 });
const chk = AI.crossValidate(same);
assert(chk.auc > 0.2 && chk.auc < 0.8, `same data: AUC near 0.5, got ${chk.auc}`);

console.log('All AI tests passed. RF check:', model.check, 'logistic:', model.check_logistic, 'same-data AUC:', chk.auc.toFixed(2));
