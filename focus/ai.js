'use strict';

// THE AI PART
// ----------------------------------------------------------------------------
// 1. FEATURES: every second, we look at the last few seconds of eye data and
//    turn it into a few numbers ("features"), for example:
//    "how much of the time was no gaze found?" or "how fast did the eyes move?".
// 2. MODEL: a random forest (many small decision trees), like in our study analysis.
//    It learns, FOR THIS ONE PERSON, which feature values mean "focused" and
//    which mean "distracted". It is trained in the browser, in about 1 second.
//    Only EYE GAZE features are used (no face size or head movement).
// 3. CHECK: we test the model on data it did not see during training
//    (5-fold cross-validation, in time blocks) and report accuracy and AUC.
//
// Why one model per person? In our study, a model trained on other people did
// not work on a new person (eye-only AUC about 0.5), but within one person it
// worked much better (AUC 0.70-0.92). So each user first records a short
// "calm / focused" baseline and a short "distracted" example.
//
// This file has no screen code, so it can be tested with Node (see tests/).

const FocusAI = (function () {
  // The features the model uses: EYE GAZE ONLY (Xinyi's choice, 2026-12-15).
  // No face size, head movement or eye openness: in the study, face size (leaning in)
  // carried most of the signal, and we want a model that really uses where the eyes look.
  const FEATURES = [
    { key: 'gaze_lost', label: 'No gaze found (looking away)' },
    { key: 'off_text', label: 'Gaze outside the text' },
    { key: 'off_screen', label: 'Gaze outside the screen' },
    { key: 'gaze_speed', label: 'Eye movement speed' },
    { key: 'x_spread', label: 'Gaze spread left-right' },
    { key: 'y_spread', label: 'Gaze spread up-down' },
    { key: 'reading_steps', label: 'Small left-to-right steps (reading)' },
  ];
  const KEYS = FEATURES.map((f) => f.key);

  const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
  const std = (v) => {
    if (v.length < 2) return NaN;
    const m = mean(v);
    return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
  };
  const median = (v) => {
    const s = v.filter(Number.isFinite).sort((a, b) => a - b);
    if (!s.length) return NaN;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const num = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

  // ----- 1. Features -----
  // rows: gaze rows from the tracker (t_ms, face, gx, gy). "face" = 1 when the tracker found the eyes.
  // text: the box of the text on the screen {left, top, right, bottom}
  // screen: {w, h}
  // Returns null if there are too few rows.
  function windowFeatures(rows, text, screen, { marginX = 120, marginY = 120 } = {}) {
    if (!rows || rows.length < 5) return null;
    const ok = rows.filter((r) => Number(r.face) === 1 && Number.isFinite(num(r.gx)) && Number.isFinite(num(r.gy)));
    const f = {};
    f.gaze_lost = 1 - ok.length / rows.length;

    const xs = ok.map((r) => num(r.gx));
    const ys = ok.map((r) => num(r.gy));
    const inside = (x, y, l, t, r, b) => x >= l && x <= r && y >= t && y <= b;
    f.off_text = ok.length ? ok.filter((r, i) => !inside(xs[i], ys[i], text.left - marginX, text.top - marginY,
      text.right + marginX, text.bottom + marginY)).length / ok.length : 1;
    f.off_screen = ok.length ? ok.filter((r, i) => !inside(xs[i], ys[i], 0, 0, screen.w, screen.h)).length / ok.length : 1;

    // Steps between following gaze points.
    const speeds = [];
    let reading = 0;
    let steps = 0;
    for (let i = 1; i < ok.length; i += 1) {
      const dt = (num(ok[i].t_ms) - num(ok[i - 1].t_ms)) / 1000;
      if (!(dt > 0) || dt > 0.5) continue;
      const dx = xs[i] - xs[i - 1];
      const dy = ys[i] - ys[i - 1];
      speeds.push(Math.hypot(dx, dy) / dt);
      steps += 1;
      if (dx > 0 && dx < 150 && Math.abs(dy) < 60) reading += 1;
    }
    f.gaze_speed = speeds.length ? median(speeds) : NaN;
    f.reading_steps = steps ? reading / steps : NaN;
    f.x_spread = xs.length > 1 ? std(xs) : NaN;
    f.y_spread = ys.length > 1 ? std(ys) : NaN;

    return f;
  }

  // ----- Scaling: z-score with the person's own FOCUSED baseline -----
  // z = (value - focused mean) / focused spread. So 0 = "like my normal focused self".
  function makeScaler(focusedRows) {
    const scaler = {};
    for (const k of KEYS) {
      const v = focusedRows.map((r) => r[k]).filter(Number.isFinite);
      const all = v.length ? v : [0];
      const s = std(all);
      // A tiny spread would make huge z values, so use a floor.
      scaler[k] = { mean: mean(all), sd: Number.isFinite(s) && s > 1e-6 ? s : Math.max(1e-3, Math.abs(mean(all)) * 0.1 || 1) };
    }
    return scaler;
  }
  function toVector(row, scaler) {
    return KEYS.map((k) => {
      const v = row[k];
      if (!Number.isFinite(v)) return 0; // missing = like the baseline
      const z = (v - scaler[k].mean) / scaler[k].sd;
      return Math.max(-8, Math.min(8, z)); // cut extreme values
    });
  }

  // ----- 2. Model: logistic regression -----
  // p(distracted) = 1 / (1 + e^-(b + w1*x1 + w2*x2 + ...))
  // Trained with gradient descent and a small L2 penalty (keeps weights small).
  // Both classes get the same total weight, even if one has more examples.
  const sigmoid = (z) => 1 / (1 + Math.exp(-z));
  function trainLogistic(X, y, { epochs = 600, lr = 0.2, l2 = 0.05 } = {}) {
    const n = X.length;
    const d = X[0].length;
    const w = new Array(d).fill(0);
    let b = 0;
    const n1 = y.filter((v) => v === 1).length;
    const n0 = n - n1;
    const cw = y.map((v) => (v === 1 ? n / (2 * Math.max(1, n1)) : n / (2 * Math.max(1, n0))));
    for (let e = 0; e < epochs; e += 1) {
      const gw = new Array(d).fill(0);
      let gb = 0;
      for (let i = 0; i < n; i += 1) {
        let z = b;
        for (let j = 0; j < d; j += 1) z += w[j] * X[i][j];
        const err = (sigmoid(z) - y[i]) * cw[i];
        for (let j = 0; j < d; j += 1) gw[j] += err * X[i][j];
        gb += err;
      }
      for (let j = 0; j < d; j += 1) w[j] -= lr * (gw[j] / n + l2 * w[j]);
      b -= lr * (gb / n);
    }
    return { w, b };
  }
  function predict(model, x) {
    let z = model.b;
    for (let j = 0; j < x.length; j += 1) z += model.w[j] * x[j];
    return sigmoid(z);
  }


  // ----- 2b. Model: random forest (the main model) -----
  // Many small decision trees. Each tree sees a random sample of the windows and
  // a random few features at each split. The forest's answer = the average of the trees.
  // Same kind of model as in our study analysis (train.py), so results can be compared.
  function seeded(seed) {
    let t = seed >>> 0;
    return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
  }
  // Gini impurity with weights: 0 = all one class, 0.5 = half and half.
  function gini(w0, w1) { const t = w0 + w1; if (t <= 0) return 0; const p = w1 / t; return 2 * p * (1 - p); }

  function buildTree(X, y, cw, idx, depth, opt, rand, imp) {
    let w0 = 0; let w1 = 0;
    for (const i of idx) { if (y[i] === 1) w1 += cw[i]; else w0 += cw[i]; }
    const leaf = { p: w0 + w1 > 0 ? w1 / (w0 + w1) : 0.5 };
    if (depth >= opt.maxDepth || idx.length < opt.minLeaf * 2 || w0 === 0 || w1 === 0) return leaf;
    const d = X[0].length;
    const tryN = Math.max(1, Math.round(Math.sqrt(d)));
    const feats = [];
    while (feats.length < tryN) { const j = Math.floor(rand() * d); if (!feats.includes(j)) feats.push(j); }
    const parent = gini(w0, w1) * (w0 + w1);
    let best = null;
    for (const j of feats) {
      const sorted = idx.slice().sort((a, b) => X[a][j] - X[b][j]);
      let l0 = 0; let l1 = 0;
      for (let k = 0; k < sorted.length - 1; k += 1) {
        const i = sorted[k];
        if (y[i] === 1) l1 += cw[i]; else l0 += cw[i];
        const v = X[i][j]; const next = X[sorted[k + 1]][j];
        if (v === next || k + 1 < opt.minLeaf || sorted.length - k - 1 < opt.minLeaf) continue;
        const cost = gini(l0, l1) * (l0 + l1) + gini(w0 - l0, w1 - l1) * (w0 - l0 + w1 - l1);
        if (!best || cost < best.cost) best = { j, t: (v + next) / 2, cost };
      }
    }
    if (!best || best.cost >= parent - 1e-12) return leaf;
    imp[best.j] += parent - best.cost; // feature importance = how much impurity this split removed
    const left = idx.filter((i) => X[i][best.j] <= best.t);
    const right = idx.filter((i) => X[i][best.j] > best.t);
    return { j: best.j, t: best.t, left: buildTree(X, y, cw, left, depth + 1, opt, rand, imp), right: buildTree(X, y, cw, right, depth + 1, opt, rand, imp) };
  }
  function treePredict(node, x) { while (node.left) node = x[node.j] <= node.t ? node.left : node.right; return node.p; }

  function trainForest(X, y, { trees = 60, maxDepth = 5, minLeaf = 3, seed = 42 } = {}) {
    const rand = seeded(seed);
    const n = X.length;
    const n1 = y.filter((v) => v === 1).length;
    const cw = y.map((v) => (v === 1 ? n / (2 * Math.max(1, n1)) : n / (2 * Math.max(1, n - n1))));
    const imp = new Array(X[0].length).fill(0);
    const forest = [];
    for (let t = 0; t < trees; t += 1) {
      const idx = Array.from({ length: n }, () => Math.floor(rand() * n)); // bootstrap sample
      forest.push(buildTree(X, y, cw, idx, 0, { maxDepth, minLeaf }, rand, imp));
    }
    const total = imp.reduce((a, b) => a + b, 0) || 1;
    return { type: 'random_forest', trees: forest, importance: imp.map((v) => v / total) };
  }
  function forestPredict(model, x) {
    let s = 0;
    for (const t of model.trees) s += treePredict(t, x);
    return s / model.trees.length;
  }
  // One predict for both model types.
  function predictAny(model, x) { return model.trees ? forestPredict(model, x) : predict(model, x); }

  // ----- 3. Checking the model -----
  // AUC: the chance that a random "distracted" window gets a higher score than a
  // random "focused" window. 0.5 = guessing, 1.0 = perfect.
  function auc(scores, labels) {
    const pos = scores.filter((s, i) => labels[i] === 1);
    const neg = scores.filter((s, i) => labels[i] === 0);
    if (!pos.length || !neg.length) return NaN;
    let wins = 0;
    for (const p of pos) for (const q of neg) wins += p > q ? 1 : p === q ? 0.5 : 0;
    return wins / (pos.length * neg.length);
  }

  // Cross-validation in time blocks: each class is cut into k pieces in time order.
  // Piece i of both classes is the test set, the rest trains the model.
  // (Time blocks, not random rows, because windows next to each other are almost the same.)
  function crossValidate(rows, k = 5, type = 'random_forest') {
    const byClass = [0, 1].map((c) => rows.filter((r) => r.label === c));
    const scores = [];
    const labels = [];
    for (let i = 0; i < k; i += 1) {
      const test = [];
      const train = [];
      for (const list of byClass) {
        const a = Math.floor((i * list.length) / k);
        const b = Math.floor(((i + 1) * list.length) / k);
        list.forEach((r, j) => (j >= a && j < b ? test : train).push(r));
      }
      if (!test.length || !train.some((r) => r.label === 1) || !train.some((r) => r.label === 0)) continue;
      const scaler = makeScaler(train.filter((r) => r.label === 0));
      const X = train.map((r) => toVector(r, scaler)); const y = train.map((r) => r.label);
      const model = type === 'random_forest' ? trainForest(X, y) : trainLogistic(X, y);
      for (const r of test) {
        scores.push(predictAny(model, toVector(r, scaler)));
        labels.push(r.label);
      }
    }
    const correct = scores.filter((s, i) => (s >= 0.5 ? 1 : 0) === labels[i]).length;
    return { auc: auc(scores, labels), accuracy: scores.length ? correct / scores.length : NaN, n_test: scores.length };
  }

  // Train the final model on ALL training windows (label 0 = focused, 1 = distracted).
  // Main model = random forest. Logistic regression is only checked, to compare.
  function fit(rows) {
    const scaler = makeScaler(rows.filter((r) => r.label === 0));
    const X = rows.map((r) => toVector(r, scaler)); const y = rows.map((r) => r.label);
    const forest = trainForest(X, y);
    const check = crossValidate(rows, 5, 'random_forest');
    const checkLogistic = crossValidate(rows, 5, 'logistic');
    // Which features matter most (random forest importance, adds up to 1).
    // "direction": is the feature higher (+) or lower (-) when distracted? (mean z-score of distracted windows)
    const importance = FEATURES.map((f, j) => {
      const dz = X.filter((x, i) => y[i] === 1).map((x) => x[j]);
      return { ...f, weight: forest.importance[j], direction: Math.sign(mean(dz)) || 0 };
    }).sort((a, b) => b.weight - a.weight);
    return {
      type: 'random_forest', features: KEYS, scaler, trees: forest.trees, check, check_logistic: checkLogistic, importance,
      n_focused: y.filter((v) => v === 0).length, n_distracted: y.filter((v) => v === 1).length,
    };
  }
  function score(fitted, featureRow) {
    return predictAny(fitted, toVector(featureRow, fitted.scaler));
  }

  return { FEATURES, KEYS, windowFeatures, makeScaler, toVector, trainLogistic, predict, trainForest, forestPredict, auc, crossValidate, fit, score, median };
})();

if (typeof module !== 'undefined') module.exports = FocusAI;
