// Pure study logic, kept separate from the page code.
window.Logic = (function () {
  function shuffle(items) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Sort by length and split each neighbouring pair at random, so the two blocks
  // are matched on length while the assignment stays random. With perBlock,
  // only that many pairs are used, picked at random, so the blocks stay matched.
  function assignPassages(passages, perBlock) {
    const sorted = passages.slice().sort((x, y) => x.wordCount - y.wordCount);
    let pairs = [];
    for (let i = 0; i + 1 < sorted.length; i += 2) pairs.push([sorted[i], sorted[i + 1]]);
    if (perBlock) pairs = shuffle(pairs).slice(0, perBlock);
    const A = [];
    const B = [];
    for (const [x, y] of pairs) {
      const first = Math.random() < 0.5;
      A.push(first ? x : y);
      B.push(first ? y : x);
    }
    if (!perBlock && sorted.length % 2) B.push(sorted[sorted.length - 1]);
    return { A: shuffle(A), B: shuffle(B) };
  }

  // One random time inside each equal slot. The 20% margins keep probes at least
  // 40% of a slot apart (60 s in the full study) and away from the block's end.
  function probeSchedule(durationMs, count) {
    const slot = durationMs / count;
    const margin = slot * 0.2;
    return Array.from({ length: count }, (_, i) =>
      Math.round(i * slot + margin + Math.random() * (slot - 2 * margin)));
  }

  function median(values) {
    if (!values.length) return null;
    const s = values.slice().sort((x, y) => x - y);
    const mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  // Countdown = 75% of this person's own median calm pace, never below the floor.
  function timeLimitMs(calmPaces, units, config) {
    const pace = median(calmPaces);
    const basis = pace === null ? config.fallbackMsPerUnit : pace;
    return Math.max(config.floorMs, Math.round(basis * units * config.fraction));
  }

  // Scripted score: independent of real answers, and always below the average.
  function nextScore(previous, timedOut, config) {
    if (previous === null) return config.firstScore;
    const drop = 2 + Math.floor(Math.random() * 3) + (timedOut ? 3 : 0);
    return Math.max(config.lowestScore, previous - drop);
  }

  function csv(rows, columns) {
    const cell = (v) => {
      if (v === null || v === undefined) return '';
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [columns.join(',')]
      .concat(rows.map((r) => columns.map((c) => cell(r[c])).join(',')))
      .join('\n') + '\n';
  }

  /* ---------- Eye features from MediaPipe Face Landmarker ---------- */

  // Landmark numbers in the 478-point face mesh. "Right" and "left" are the
  // participant's own sides. Corners are listed image-left first, so for both
  // eyes a positive iris_x means the iris moved towards the right of the image
  // and a positive iris_y means it moved down.
  const EYES = {
    r: { corners: [33, 133], lids: [159, 145] },
    l: { corners: [362, 263], lids: [386, 374] },
  };
  const IRIS_CENTERS = [468, 473];

  const sub = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
  const dot = (p, q) => p.x * q.x + p.y * q.y;
  const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

  // landmarks: normalised points from MediaPipe. width, height: video size in
  // pixels, so the geometry is not stretched by the image's aspect ratio.
  function eyeFeatures(landmarks, width, height) {
    if (!landmarks || landmarks.length < 478) return null;
    const px = (i) => ({ x: landmarks[i].x * width, y: landmarks[i].y * height });
    const irises = IRIS_CENTERS.map(px);
    const out = {};
    for (const side of ['r', 'l']) {
      const [a, b] = EYES[side].corners.map(px);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Each iris belongs to the eye whose centre it is nearest, whatever its number.
      const iris = dist(irises[0], mid) <= dist(irises[1], mid) ? irises[0] : irises[1];
      const axis = sub(b, a);
      const len2 = dot(axis, axis) || 1;
      const perp = { x: -axis.y, y: axis.x };
      const d = sub(iris, mid);
      const [up, down] = EYES[side].lids.map(px);
      out[`${side}_iris_x`] = dot(d, axis) / len2;
      out[`${side}_iris_y`] = dot(d, perp) / len2;
      out[`${side}_open`] = dist(up, down) / Math.sqrt(len2);
      out[`${side}_iris_px_x`] = iris.x;
      out[`${side}_iris_px_y`] = iris.y;
    }
    return out;
  }

  // 4x4 face pose matrix from MediaPipe. The data order is detected from where
  // the translation sits, because column-major puts it at 12-14.
  function headPose(data) {
    if (!data || data.length < 16) return null;
    const colMajor = Math.abs(data[12]) + Math.abs(data[13]) + Math.abs(data[14])
      >= Math.abs(data[3]) + Math.abs(data[7]) + Math.abs(data[11]);
    const m = (i, j) => (colMajor ? data[j * 4 + i] : data[i * 4 + j]);
    const deg = 180 / Math.PI;
    return {
      pitch: Math.atan2(m(2, 1), m(2, 2)) * deg,
      yaw: Math.atan2(-m(2, 0), Math.hypot(m(2, 1), m(2, 2))) * deg,
      roll: Math.atan2(m(1, 0), m(0, 0)) * deg,
      tx: m(0, 3), ty: m(1, 3), tz: m(2, 3),
    };
  }

  /* ---------- Ridge regression for the gaze model ---------- */

  // Solves A x = b by Gaussian elimination with partial pivoting.
  function solve(A, b) {
    const n = b.length;
    const M = A.map((row, i) => row.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]];
      const pivot = M[c][c] || 1e-12;
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const f = M[r][c] / pivot;
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((row, i) => row[n] / (M[i][i] || 1e-12));
  }

  // X: rows of feature values. Y: rows of targets (here [x, y] on screen).
  // Features are standardised, the intercept is not penalised, and the penalty
  // is lambda * n, so the same lambda works for any number of samples.
  function ridgeFit(X, Y, lambda) {
    const n = X.length;
    const k = X[0].length;
    const mean = Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[j], 0) / n);
    const sd = mean.map((m, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - m) ** 2, 0) / n) || 1);
    const Z = X.map((r) => r.map((v, j) => (v - mean[j]) / sd[j]));
    const outputs = Y[0].length;
    const yMean = Array.from({ length: outputs }, (_, o) => Y.reduce((s, r) => s + r[o], 0) / n);
    const A = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) =>
      Z.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? lambda * n : 0)));
    const weights = Array.from({ length: outputs }, (_, o) =>
      solve(A, Array.from({ length: k }, (_, i) => Z.reduce((s, r, row) => s + r[i] * (Y[row][o] - yMean[o]), 0))));
    return { mean, sd, yMean, weights };
  }

  function ridgePredict(model, x) {
    const z = x.map((v, j) => (v - model.mean[j]) / model.sd[j]);
    return model.weights.map((w, o) => model.yMean[o] + w.reduce((s, wj, j) => s + wj * z[j], 0));
  }


  /* ---------- Gaze model: features, robust fit, model choice ---------- */

  // Feature sets for the gaze model, from one gaze.csv row.
  // - linear: the iris position in each eye (4 numbers).
  // - quadratic: adds curved terms, because the eyeball is round, so the
  //   mapping bends near the screen edges.
  // Head pose and eye openness are NOT used. In the first real test session
  // (DEMO01, 2026-11-29) models with them fitted the calibration well but
  // drifted by 300 to 900 px within a minute, while iris-only models stayed
  // near 80 px. Head movement is handled by the drift check and recalibration.
  const GAZE_FEATURE_SETS = ['linear', 'quadratic'];
  // Head-movement frames are their own group, apart from the dot at the same place.
  const dotKey = (t) => `${t.x_px},${t.y_px}${t.head ? ',head' : ''}`;

  function gazeFeatures(row, kind) {
    if (!row || !row.face || row.r_iris_x === '' || row.r_iris_x === undefined) return null;
    if (Math.max(+row.blink_left || 0, +row.blink_right || 0) > 0.5) return null;
    const rx = +row.r_iris_x, ry = +row.r_iris_y, lx = +row.l_iris_x, ly = +row.l_iris_y;
    const base = [rx, ry, lx, ly];
    if (base.some((v) => !Number.isFinite(v))) return null;
    if (kind !== 'quadratic') return base;
    const mx = (rx + lx) / 2;
    const my = (ry + ly) / 2;
    return base.concat([mx * mx, my * my, mx * my]);
  }

  // Removes frames that do not belong to the dot: a glance away, a late arrival,
  // a half blink. For each dot, frames whose iris position is far from that
  // dot's median (more than 3 robust standard deviations) are dropped.
  function dropOutliers(samples, { minKeep = 3 } = {}) {
    const byDot = new Map();
    const kept = [];
    for (const s of samples) {
      // Head-movement frames: the iris moves on purpose, so keep them all.
      if (s.target.head) { kept.push(s); continue; }
      const key = dotKey(s.target);
      if (!byDot.has(key)) byDot.set(key, []);
      byDot.get(key).push(s);
    }
    for (const group of byDot.values()) {
      if (group.length <= minKeep) { kept.push(...group); continue; }
      // x[0..3] are the four iris values.
      const mx = group.map((s) => (s.x[0] + s.x[2]) / 2);
      const my = group.map((s) => (s.x[1] + s.x[3]) / 2);
      const cx = median(mx);
      const cy = median(my);
      const d = group.map((s, i) => Math.hypot(mx[i] - cx, my[i] - cy));
      // 1.4826 x MAD is a robust standard deviation. The floor stops a very
      // steady participant from losing good frames to tiny noise.
      const scale = Math.max(1.4826 * median(d), 0.004);
      const good = group.filter((s, i) => d[i] <= 3 * scale);
      kept.push(...(good.length >= minKeep ? good : group));
    }
    return kept;
  }

  // Error per dot: median distance of each frame's prediction from the dot,
  // then the mean over dots, so a dot with more frames does not count more.
  function errorByDot(predict, samples) {
    const byDot = new Map();
    for (const s of samples) {
      const p = predict(s.x);
      const key = dotKey(s.target);
      if (!byDot.has(key)) byDot.set(key, { target: s.target, errors: [], px: [], py: [] });
      const e = byDot.get(key);
      e.errors.push(Math.hypot(p[0] - s.target.x_px, p[1] - s.target.y_px));
      e.px.push(p[0]);
      e.py.push(p[1]);
    }
    return [...byDot.values()];
  }

  // Leave-one-dot-out cross-validation: train without one dot, test on it.
  // This shows how well a model works on screen places it has not seen.
  function crossValidate(samples, kind, lambda) {
    const keys = [...new Set(samples.map((s) => dotKey(s.target)))];
    const errors = [];
    for (const key of keys) {
      const train = samples.filter((s) => dotKey(s.target) !== key);
      const test = samples.filter((s) => dotKey(s.target) === key);
      if (!train.length || !test.length) continue;
      const model = ridgeFit(train.map((s) => s.xs[kind]), train.map((s) => [s.target.x_px, s.target.y_px]), lambda);
      const d = test.map((s) => {
        const p = ridgePredict(model, s.xs[kind]);
        return Math.hypot(p[0] - s.target.x_px, p[1] - s.target.y_px);
      });
      errors.push(median(d));
    }
    return errors.length ? errors.reduce((a, b) => a + b, 0) / errors.length : Infinity;
  }

  // samples: [{ row, target }] where row is a gaze.csv row.
  // Tries each feature set and penalty, keeps the one with the smallest
  // cross-validated error, then trains it on all dots.
  function fitGazeModel(samples, { lambdas = [0.1, 0.3, 1], kinds = GAZE_FEATURE_SETS } = {}) {
    let usable = samples
      .map((s) => ({ target: s.target, xs: Object.fromEntries(kinds.map((k) => [k, gazeFeatures(s.row, k)])) }))
      .filter((s) => kinds.every((k) => s.xs[k]));
    usable.forEach((s) => { s.x = s.xs.linear || s.xs[kinds[0]]; });
    const before = usable.length;
    usable = dropOutliers(usable);
    if (!usable.length) return null;
    const tried = [];
    let best = null;
    for (const kind of kinds) {
      for (const lambda of lambdas) {
        const cv = crossValidate(usable, kind, lambda);
        tried.push({ kind, lambda, cv_error_px: +cv.toFixed(1) });
        if (!best || cv < best.cv) best = { kind, lambda, cv };
      }
    }
    const ridge = ridgeFit(usable.map((s) => s.xs[best.kind]), usable.map((s) => [s.target.x_px, s.target.y_px]), best.lambda);
    return {
      kind: best.kind, lambda: best.lambda, cv_error_px: +best.cv.toFixed(1), ridge,
      samples_used: usable.length, samples_dropped: before - usable.length, tried,
    };
  }

  function predictGaze(model, row) {
    if (!model) return null;
    const x = gazeFeatures(row, model.kind);
    return x ? ridgePredict(model.ridge, x) : null;
  }

  // Quality of a gaze model on dots: accuracy and precision.
  // accuracy: distance from the dot to the middle (median) of the predictions.
  // precision: how much the predictions jump around (RMS distance from their
  // own middle). Both in px; pxPerDeg turns them into degrees of visual angle.
  function gazeQuality(predict, samples, pxPerDeg) {
    const dots = errorByDot(predict, samples).map((e) => {
      const gx = median(e.px);
      const gy = median(e.py);
      const acc = Math.hypot(gx - e.target.x_px, gy - e.target.y_px);
      const prec = Math.sqrt(e.px.reduce((s, x, i) => s + (x - gx) ** 2 + (e.py[i] - gy) ** 2, 0) / e.px.length);
      return { x_px: e.target.x_px, y_px: e.target.y_px, n: e.errors.length,
        error_px: +median(e.errors).toFixed(1), accuracy_px: +acc.toFixed(1), precision_px: +prec.toFixed(1),
        gaze_x: +gx.toFixed(1), gaze_y: +gy.toFixed(1) };
    });
    if (!dots.length) return null;
    const mean = (k) => dots.reduce((s, d) => s + d[k], 0) / dots.length;
    const out = {
      mean_error_px: +mean('error_px').toFixed(1),
      accuracy_px: +mean('accuracy_px').toFixed(1),
      precision_px: +mean('precision_px').toFixed(1),
      points: dots,
    };
    if (pxPerDeg) {
      out.accuracy_deg = +(out.accuracy_px / pxPerDeg).toFixed(2);
      out.precision_deg = +(out.precision_px / pxPerDeg).toFixed(2);
      out.mean_error_deg = +(out.mean_error_px / pxPerDeg).toFixed(2);
    }
    return out;
  }

  // Screen pixels per degree of visual angle, for a viewing distance in cm.
  // CSS pixels are about 96 per inch on most laptops (devicePixelRatio aside).
  function pxPerDegree(distanceCm, pxPerCm = 96 / 2.54) {
    return 2 * distanceCm * Math.tan(Math.PI / 360) * pxPerCm;
  }

  /* ---------- Smoothing and drift ---------- */

  // One Euro filter (Casiez, Roussel & Vogel, 2012): smooths a lot when the
  // signal is still (fixations) and little when it moves fast (saccades), so
  // it removes jitter without adding much lag.
  function oneEuro({ minCutoff = 1.0, beta = 0.007, dCutoff = 1.0 } = {}) {
    let last = null;
    const alpha = (cutoff, dt) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    return function filter(t_ms, value) {
      if (value === null || value === undefined || !Number.isFinite(value)) return null;
      if (!last || t_ms <= last.t) { last = { t: t_ms, x: value, dx: 0 }; return value; }
      const dt = (t_ms - last.t) / 1000;
      // After a long gap (blink, lost face) start again instead of sliding.
      if (dt > 0.5) { last = { t: t_ms, x: value, dx: 0 }; return value; }
      const dx = (value - last.x) / dt;
      const ad = alpha(dCutoff, dt);
      const dxHat = ad * dx + (1 - ad) * last.dx;
      const a = alpha(minCutoff + beta * Math.abs(dxHat), dt);
      const x = a * value + (1 - a) * last.x;
      last = { t: t_ms, x, dx: dxHat };
      return x;
    };
  }

  // Drift check: the participant looks at one dot, and the offset between the
  // dot and the median prediction is the new correction. A very large offset
  // is not applied (it means the head moved a lot): recalibrate instead.
  function driftOffset(predictions, target, maxPx) {
    const ok = predictions.filter(Boolean);
    if (ok.length < 3) return { ok: false, reason: 'too_few_frames', n: ok.length };
    const dx = target.x_px - median(ok.map((p) => p[0]));
    const dy = target.y_px - median(ok.map((p) => p[1]));
    const size = Math.hypot(dx, dy);
    if (size > maxPx) return { ok: false, reason: 'too_large', dx: +dx.toFixed(1), dy: +dy.toFixed(1), size_px: +size.toFixed(1), n: ok.length };
    return { ok: true, dx: +dx.toFixed(1), dy: +dy.toFixed(1), size_px: +size.toFixed(1), n: ok.length };
  }

  /* ---------- Head position compared with calibration ---------- */

  // The head position during calibration, as medians.
  function headReference(rows) {
    const keys = ['yaw', 'pitch', 'roll', 'tx', 'ty', 'tz'];
    const ok = rows.filter((r) => r && r.face && r.yaw !== '' && r.yaw !== undefined);
    if (!ok.length) return null;
    return Object.fromEntries(keys.map((k) => [k, median(ok.map((r) => +r[k]))]));
  }

  // How far the head is from where it was during calibration: degrees of
  // turn, and the change in distance as a share. Gaze is less accurate when
  // these are large, so the analysis can leave such frames out.
  function headShift(row, ref) {
    if (!ref || !row || !row.face || row.yaw === '' || row.yaw === undefined) return null;
    const turn = Math.hypot(+row.yaw - ref.yaw, +row.pitch - ref.pitch);
    const move = Math.hypot(+row.tx - ref.tx, +row.ty - ref.ty);
    const distance = ref.tz ? Math.abs(+row.tz / ref.tz - 1) : 0;
    return { turn_deg: turn, move: move, distance_change: distance };
  }

  /* ---------- Camera set-up guide ---------- */

  // Checks for the camera screen. faceWidth: distance between the outer eye
  // corners as a share of the image width (about 0.13 at 55 cm with a normal
  // laptop camera; 0.10 is about 70 cm, 0.22 about 32 cm). brightness: mean of the face area,
  // 0 to 255. Returns a list of { ok, text } for the participant.
  function setupChecks({ face, faceWidth, centerX, centerY, yaw, roll, brightness, contrast }) {
    if (!face) return [{ ok: false, key: 'face', text: 'No face found. Sit in front of the camera.' }];
    const checks = [];
    checks.push(faceWidth < 0.10
      ? { ok: false, key: 'distance', text: 'Move a little closer to the screen.' }
      : faceWidth > 0.22
        ? { ok: false, key: 'distance', text: 'Move a little further from the screen.' }
        : { ok: true, key: 'distance', text: 'Distance is good.' });
    checks.push(Math.abs(centerX - 0.5) > 0.15 || Math.abs(centerY - 0.45) > 0.2
      ? { ok: false, key: 'centre', text: 'Move so your face is in the middle of the picture.' }
      : { ok: true, key: 'centre', text: 'Face is in the middle.' });
    checks.push(Math.abs(yaw) > 12 || Math.abs(roll) > 10
      ? { ok: false, key: 'angle', text: 'Face the screen straight on.' }
      : { ok: true, key: 'angle', text: 'Head is straight.' });
    if (brightness !== null && brightness !== undefined) {
      checks.push(brightness < 70
        ? { ok: false, key: 'light', text: 'Too dark. Turn on a light in front of you.' }
        : brightness > 215
          ? { ok: false, key: 'light', text: 'Too bright. Move away from direct light.' }
          : contrast !== undefined && contrast > 0.35
            ? { ok: false, key: 'light', text: 'One side of your face is darker. Light should come from the front.' }
            : { ok: true, key: 'light', text: 'Light is good.' });
    }
    return checks;
  }

  return {
    shuffle, assignPassages, probeSchedule, median, timeLimitMs, nextScore, csv,
    eyeFeatures, headPose, ridgeFit, ridgePredict,
    GAZE_FEATURE_SETS, gazeFeatures, dropOutliers, crossValidate, fitGazeModel, predictGaze, gazeQuality, pxPerDegree,
    oneEuro, driftOffset, headReference, headShift, setupChecks,
  };
})();
