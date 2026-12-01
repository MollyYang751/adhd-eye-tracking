'use strict';

// Live eye tracking with MediaPipe Face Landmarker, a pretrained face model.
// Every video frame gives iris position, eye openness, blink scores and head
// pose. A small regression model, trained on the calibration dots, turns these
// into a gaze point on the screen. To make webcam gaze more accurate, it:
// - drops calibration frames that do not belong to the dot (outliers),
// - picks the best model for each person by cross-validation (linear or
//   quadratic, on the iris position in both eyes),
// - corrects slow drift with a one-dot check before each passage,
// - smooths the gaze point with a One Euro filter,
// - logs how far the head moved since calibration, so bad frames can be removed. All of it runs in the browser: no video or
// face data leaves the computer. Only the model files are downloaded.
window.Gaze = (function () {
  const MP_VERSION = '0.10.14';
  const MP_BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
  const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

  const COLUMNS = [
    't_ms', 'media_time_s', 'face',
    'r_iris_x', 'r_iris_y', 'l_iris_x', 'l_iris_y', 'r_open', 'l_open', 'blink_left', 'blink_right',
    'yaw', 'pitch', 'roll', 'tx', 'ty', 'tz',
    'r_iris_px_x', 'r_iris_px_y', 'l_iris_px_x', 'l_iris_px_y',
    'face_w',
    'gaze_raw_x', 'gaze_raw_y', 'gaze_x', 'gaze_y', 'gaze_sx', 'gaze_sy', 'model',
    'head_turn_deg', 'head_dist_change', 'detect_ms',
  ];

  const state = {
    mode: '', worker: null, landmarker: null, delegate: '', loadError: '', video: null, running: false,
    busy: false, frameId: 0, pending: null, lastTs: -1,
    logging: false, rows: [], latest: { face: 0 },
    collecting: null, samples: [], model: null, modelLabel: '', models: [],
    seen: 0, processed: 0, lost: 0, withFace: 0, firstT: null, lastT: null,
    dot: null, csvParts: null, csvRows: 0,
    headRef: null, offset: { dx: 0, dy: 0 }, filters: null, faceBox: null, canvas: null,
  };

  // One Euro filter settings for the smoothed gaze columns (gaze_sx, gaze_sy).
  const SMOOTHING = { minCutoff: 0.8, beta: 0.004, dCutoff: 1.0 };
  const newFilters = () => ({ x: Logic.oneEuro(SMOOTHING), y: Logic.oneEuro(SMOOTHING) });

  const round = (v, places) => (v === null || v === undefined || Number.isNaN(v) ? '' : +v.toFixed(places));

  const LANDMARKER_OPTIONS = {
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  };

  // Turns a MediaPipe result into a small plain object. Used in the worker and
  // on the page, so it is written out as text for the worker too.
  function simplify(r) {
    const lm = r && r.faceLandmarks && r.faceLandmarks[0];
    if (!lm) return { face: false };
    const pts = new Float32Array(lm.length * 2);
    lm.forEach((p, i) => { pts[2 * i] = p.x; pts[2 * i + 1] = p.y; });
    const cats = r.faceBlendshapes && r.faceBlendshapes[0] ? r.faceBlendshapes[0].categories : [];
    const score = (name) => { const c = cats.find((x) => x.categoryName === name); return c ? c.score : null; };
    const m = r.facialTransformationMatrixes && r.facialTransformationMatrixes[0];
    return { face: true, pts, blinkLeft: score('eyeBlinkLeft'), blinkRight: score('eyeBlinkRight'), matrix: m ? Array.from(m.data) : null };
  }

  // The face model runs in a background worker, so a slow computer drops
  // tracked frames instead of slowing down the page, its timers and the video
  // frame log. If the worker cannot start, the model runs on the page instead.
  const WORKER_SOURCE = `
    const OPTIONS = ${JSON.stringify(LANDMARKER_OPTIONS)};
    const simplify = ${simplify.toString()};
    let landmarker = null;
    self.onmessage = async (event) => {
      const m = event.data;
      if (m.type === 'init') {
        let lastError = '';
        try {
          const { FaceLandmarker, FilesetResolver } = await import(m.base + '/vision_bundle.mjs');
          const vision = await FilesetResolver.forVisionTasks(m.base + '/wasm');
          for (const delegate of ['GPU', 'CPU']) {
            try {
              landmarker = await FaceLandmarker.createFromOptions(vision,
                Object.assign({}, OPTIONS, { baseOptions: { modelAssetPath: m.modelUrl, delegate } }));
              self.postMessage({ type: 'ready', delegate });
              return;
            } catch (error) { lastError = String(error); }
          }
        } catch (error) { lastError = String(error); }
        self.postMessage({ type: 'error', error: lastError });
        return;
      }
      if (m.type === 'frame') {
        const t0 = performance.now();
        let out = { face: false };
        try { out = simplify(landmarker.detectForVideo(m.bitmap, m.ts)); } catch (error) { out = { face: false, error: String(error) }; }
        m.bitmap.close();
        out.type = 'result';
        out.id = m.id;
        out.detectMs = performance.now() - t0;
        self.postMessage(out, out.pts ? [out.pts.buffer] : []);
      }
    };`;

  function loadWorker() {
    return new Promise((resolve, reject) => {
      let worker;
      try {
        const url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
        // A classic worker, because MediaPipe loads its WebAssembly with importScripts.
        worker = new Worker(url);
      } catch (error) {
        reject(error);
        return;
      }
      const timer = setTimeout(() => { worker.terminate(); reject(new Error('worker timed out')); }, 60000);
      worker.onerror = (event) => { clearTimeout(timer); worker.terminate(); reject(new Error(event.message || 'worker failed')); };
      worker.onmessage = (event) => {
        const m = event.data;
        if (m.type === 'ready') {
          clearTimeout(timer);
          worker.onmessage = (e) => onResult(e.data);
          state.worker = worker;
          state.delegate = m.delegate;
          resolve();
        } else if (m.type === 'error') {
          clearTimeout(timer);
          worker.terminate();
          reject(new Error(m.error));
        }
      };
      worker.postMessage({ type: 'init', base: MP_BASE, modelUrl: MODEL_URL });
    });
  }

  async function loadOnPage() {
    const { FaceLandmarker, FilesetResolver } = await import(`${MP_BASE}/vision_bundle.mjs`);
    const vision = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    // The GPU is faster, so tracking keeps up with the camera. Fall back to the CPU.
    for (const delegate of ['GPU', 'CPU']) {
      try {
        state.landmarker = await FaceLandmarker.createFromOptions(vision,
          { ...LANDMARKER_OPTIONS, baseOptions: { modelAssetPath: MODEL_URL, delegate } });
        state.delegate = delegate;
        return;
      } catch (error) {
        state.loadError = String(error);
      }
    }
    throw new Error(state.loadError);
  }

  let loading = null;
  function load() {
    if (!loading) {
      loading = loadWorker().then(() => { state.mode = 'worker'; }, async (error) => {
        state.loadError = `worker: ${error.message || error}`;
        await loadOnPage();
        state.mode = 'page';
      });
    }
    return loading;
  }

  // Gaze from the current model, before drift correction.
  function predictRaw(row) {
    return state.model ? Logic.predictGaze(state.model, row) : null;
  }

  // Called for every camera frame. Frames that arrive while the model is still
  // busy with an earlier one are counted but not tracked.
  function onFrame(now, meta) {
    if (!state.running) return;
    state.video.requestVideoFrameCallback(onFrame);
    state.seen++;
    // A result that never came back (the worker crashed or hung) must not stop tracking.
    if (state.busy && state.pending && now - state.pending.now > 3000) {
      state.busy = false;
      state.pending = null;
      state.lost++;
    }
    // MediaPipe needs strictly increasing timestamps.
    if (state.busy || !state.mode || now <= state.lastTs || state.video.readyState < 2) return;
    state.lastTs = now;
    // What was true when the frame was shown, not when its result comes back.
    const frame = { now, mediaTime: meta.mediaTime, collecting: state.collecting, logging: state.logging };
    if (state.mode === 'worker') {
      state.busy = true;
      state.pending = frame;
      createImageBitmap(state.video).then((bitmap) => {
        frame.id = ++state.frameId;
        state.worker.postMessage({ type: 'frame', id: frame.id, ts: now, bitmap }, [bitmap]);
      }, () => { state.busy = false; });
    } else {
      const t0 = performance.now();
      let result;
      try {
        result = simplify(state.landmarker.detectForVideo(state.video, now));
      } catch (error) {
        // One bad frame should not stop tracking for the rest of the session.
        result = { face: false };
      }
      result.detectMs = performance.now() - t0;
      record(frame, result);
    }
  }

  function onResult(result) {
    const frame = state.pending;
    state.busy = false;
    state.pending = null;
    if (frame && frame.id === result.id) record(frame, result);
  }

  function record(frame, result) {
    state.processed++;
    const row = { t_ms: round(frame.now, 1), media_time_s: round(frame.mediaTime, 4), face: result.face ? 1 : 0, detect_ms: round(result.detectMs, 1) };
    if (result.face) {
      state.withFace++;
      const pts = result.pts;
      const landmarks = Array.from({ length: pts.length / 2 }, (_, i) => ({ x: pts[2 * i], y: pts[2 * i + 1] }));
      const eyes = Logic.eyeFeatures(landmarks, state.video.videoWidth, state.video.videoHeight) || {};
      for (const key of ['r_iris_x', 'r_iris_y', 'l_iris_x', 'l_iris_y', 'r_open', 'l_open']) row[key] = round(eyes[key], 4);
      for (const key of ['r_iris_px_x', 'r_iris_px_y', 'l_iris_px_x', 'l_iris_px_y']) row[key] = round(eyes[key], 1);
      row.blink_left = round(result.blinkLeft, 3);
      row.blink_right = round(result.blinkRight, 3);
      const pose = result.matrix ? Logic.headPose(result.matrix) : null;
      for (const key of ['yaw', 'pitch', 'roll', 'tx', 'ty', 'tz']) row[key] = pose ? round(pose[key], 2) : '';
      // Face size and place in the image, for the camera set-up guide.
      const xs = [landmarks[33].x, landmarks[263].x];
      let minX = 1, maxX = 0, minY = 1, maxY = 0;
      for (const i of [10, 152, 234, 454]) {
        minX = Math.min(minX, landmarks[i].x); maxX = Math.max(maxX, landmarks[i].x);
        minY = Math.min(minY, landmarks[i].y); maxY = Math.max(maxY, landmarks[i].y);
      }
      row.face_w = round(Math.abs(xs[1] - xs[0]), 4);
      state.faceBox = { minX, maxX, minY, maxY, faceWidth: Math.abs(xs[1] - xs[0]), cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, yaw: pose ? pose.yaw : 0, roll: pose ? pose.roll : 0 };
    } else {
      state.faceBox = null;
    }
    const raw = predictRaw(row);
    const gaze = raw ? [raw[0] + state.offset.dx, raw[1] + state.offset.dy] : null;
    if (!state.filters) state.filters = newFilters();
    const sx = gaze ? state.filters.x(frame.now, gaze[0]) : null;
    const sy = gaze ? state.filters.y(frame.now, gaze[1]) : null;
    row.gaze_raw_x = raw ? round(raw[0], 1) : '';
    row.gaze_raw_y = raw ? round(raw[1], 1) : '';
    row.gaze_x = gaze ? round(gaze[0], 1) : '';
    row.gaze_y = gaze ? round(gaze[1], 1) : '';
    row.gaze_sx = sx !== null ? round(sx, 1) : '';
    row.gaze_sy = sy !== null ? round(sy, 1) : '';
    row.model = gaze ? state.modelLabel : '';
    const shift = Logic.headShift(row, state.headRef);
    row.head_turn_deg = shift ? round(shift.turn_deg, 1) : '';
    row.head_dist_change = shift ? round(shift.distance_change, 3) : '';

    state.latest = row;
    if (state.firstT === null) state.firstT = frame.now;
    state.lastT = frame.now;
    if (frame.logging) state.rows.push(row);
    if (frame.collecting && frame.collecting === state.collecting && row.face) {
      state.samples.push({ row, target: frame.collecting });
    }
    moveDot(sx !== null ? [sx, sy] : null);
  }

  // Researcher view only (?showgaze=1): the smoothed gaze point.
  function moveDot(gaze) {
    if (!state.dot) return;
    if (!gaze) { state.dot.hidden = true; return; }
    state.dot.hidden = false;
    state.dot.style.transform = `translate(${gaze[0]}px, ${gaze[1]}px)`;
  }

  function attach(video, { showDot = false } = {}) {
    if (state.running) return;
    state.video = video;
    state.running = true;
    if (showDot && !state.dot) {
      state.dot = document.createElement('div');
      state.dot.id = 'gaze-dot';
      state.dot.hidden = true;
      document.body.appendChild(state.dot);
    }
    video.requestVideoFrameCallback(onFrame);
  }

  function stop() {
    state.running = false;
    state.collecting = null;
    if (state.worker) state.worker.terminate();
    if (state.dot) state.dot.hidden = true;
  }

  // Calibration and test dots: collect usable frames while one dot is shown.
  function startCollect(target) {
    state.samples = [];
    state.collecting = target;
  }

  function stopCollect() {
    const samples = state.samples;
    state.collecting = null;
    state.samples = [];
    return samples;
  }

  const pxPerDeg = (distanceCm) => Logic.pxPerDegree(distanceCm || 55);

  // Train a new gaze model from calibration samples. Returns a short summary.
  function fit(samples, label, { minPoints, minSamplesPerPoint, lambdas, viewingDistanceCm }) {
    const usable = samples.filter((s) => Logic.gazeFeatures(s.row, 'linear'));
    const perPoint = new Map();
    for (const s of usable) {
      const key = `${s.target.x_px},${s.target.y_px}`;
      perPoint.set(key, (perPoint.get(key) || 0) + 1);
    }
    const goodPoints = [...perPoint.values()].filter((n) => n >= minSamplesPerPoint).length;
    if (goodPoints < minPoints) {
      return { ok: false, reason: 'too_few_points', points: goodPoints, samples: usable.length };
    }
    const model = Logic.fitGazeModel(usable, lambdas ? { lambdas } : {});
    if (!model) return { ok: false, reason: 'no_usable_frames', points: goodPoints, samples: usable.length };
    state.model = model;
    state.modelLabel = label;
    state.offset = { dx: 0, dy: 0 };
    state.filters = newFilters();
    state.headRef = Logic.headReference(usable.map((s) => s.row));
    state.models.push({ label, points: goodPoints, samples: usable.length, head_reference: state.headRef, ...model });
    const train = Logic.gazeQuality((x) => x, usable.map((s) => ({ x: predictRaw(s.row) || [NaN, NaN], target: s.target })).filter((s) => Number.isFinite(s.x[0])), pxPerDeg(viewingDistanceCm));
    return {
      ok: true, points: goodPoints, samples: usable.length, samples_dropped: model.samples_dropped,
      kind: model.kind, lambda: model.lambda, cv_error_px: model.cv_error_px,
      cv_error_deg: +(model.cv_error_px / pxPerDeg(viewingDistanceCm)).toFixed(2),
      train_error_px: train ? train.mean_error_px : null,
    };
  }

  // Accuracy and precision on test dots that the model has not seen.
  function evaluate(samples, { viewingDistanceCm } = {}) {
    if (!state.model) return { ok: false, reason: 'no_model' };
    const preds = samples
      .map((s) => ({ x: predictRaw(s.row), target: s.target }))
      .filter((s) => s.x);
    if (!preds.length) return { ok: false, reason: 'no_samples' };
    const q = Logic.gazeQuality((x) => x, preds, pxPerDeg(viewingDistanceCm));
    return { ok: true, ...q };
  }

  // One-dot drift check. Updates the drift correction if the offset is small
  // enough. Returns what happened, for the log.
  function driftCheck(samples, target, maxPx) {
    if (!state.model) return { ok: false, reason: 'no_model' };
    const preds = samples.map((s) => predictRaw(s.row));
    const result = Logic.driftOffset(preds, target, maxPx);
    const before = { ...state.offset };
    if (result.ok) {
      state.offset = { dx: result.dx, dy: result.dy };
      state.filters = newFilters();
    }
    return { ...result, offset_before: before, offset_now: { ...state.offset } };
  }

  // Head position to compare later frames with (head_turn_deg, head_dist_change).
  // Set by fit(), or from test-dot frames when GazeRecorder does the gaze.
  function setHeadReference(samples) {
    const ref = Logic.headReference(samples.map((x) => x.row));
    if (ref) state.headRef = ref;
    return ref;
  }

  // Camera set-up guide: face size, place, angle and light.
  function setupStatus() {
    const f = state.faceBox;
    if (!f || !state.latest.face) return Logic.setupChecks({ face: false });
    const light = measureLight(f);
    return Logic.setupChecks({ face: true, faceWidth: f.faceWidth, centerX: f.cx, centerY: f.cy, yaw: f.yaw, roll: f.roll, brightness: light ? light.brightness : null, contrast: light ? light.contrast : undefined });
  }

  // Mean brightness of the face area, and how different its two halves are.
  function measureLight(f) {
    const v = state.video;
    if (!v || !v.videoWidth) return null;
    try {
      if (!state.canvas) {
        state.canvas = document.createElement('canvas');
        state.canvas.width = 80;
        state.canvas.height = 60;
      }
      const ctx = state.canvas.getContext('2d', { willReadFrequently: true });
      const sx = Math.max(0, f.minX) * v.videoWidth;
      const sy = Math.max(0, f.minY) * v.videoHeight;
      const sw = Math.max(1, (Math.min(1, f.maxX) - Math.max(0, f.minX)) * v.videoWidth);
      const sh = Math.max(1, (Math.min(1, f.maxY) - Math.max(0, f.minY)) * v.videoHeight);
      ctx.drawImage(v, sx, sy, sw, sh, 0, 0, 80, 60);
      const d = ctx.getImageData(0, 0, 80, 60).data;
      let all = 0, left = 0, right = 0;
      for (let y = 0; y < 60; y++) {
        for (let x = 0; x < 80; x++) {
          const i = 4 * (y * 80 + x);
          const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          all += l;
          if (x < 40) left += l; else right += l;
        }
      }
      const brightness = all / 4800;
      return { brightness, contrast: brightness ? Math.abs(left - right) / 2400 / brightness : 0 };
    } catch (error) {
      return null;
    }
  }

  function stats() {
    const seconds = state.firstT === null ? 0 : (state.lastT - state.firstT) / 1000;
    return {
      mode: state.mode,
      delegate: state.delegate,
      frames_seen: state.seen,
      frames_processed: state.processed,
      frames_lost: state.lost,
      processed_fps: seconds > 0 ? round(state.processed / seconds, 1) : 0,
      face_found_pct: state.processed ? round((100 * state.withFace) / state.processed, 1) : 0,
      rows_logged: state.rows.length,
    };
  }

  function info() {
    return {
      available: !!state.mode,
      mode: state.mode,
      delegate: state.delegate,
      load_error: state.loadError,
      mediapipe_version: MP_VERSION,
      model_url: MODEL_URL,
      smoothing: SMOOTHING,
      models: state.models,
      stats: stats(),
    };
  }

  return {
    COLUMNS, load, attach, stop, startCollect, stopCollect, fit, evaluate, driftCheck, setHeadReference, setupStatus, stats, info,
    get ready() { return !!state.mode; },
    get latest() { return state.latest; },
    get hasModel() { return !!state.model; },
    get rows() { return state.rows; },
    setLogging(on) { state.logging = on; },
    // The file is saved at every probe. Rows already turned into text are kept,
    // so each save only converts the new rows (a full session has ~70,000).
    csv() {
      if (!state.csvParts) { state.csvParts = [Logic.csv([], COLUMNS)]; state.csvRows = 0; }
      if (state.csvRows < state.rows.length) {
        const text = Logic.csv(state.rows.slice(state.csvRows), COLUMNS);
        state.csvParts.push(text.slice(text.indexOf('\n') + 1));
        state.csvRows = state.rows.length;
      }
      return state.csvParts.join('');
    },
  };
})();
