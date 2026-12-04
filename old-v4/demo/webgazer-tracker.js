'use strict';

// Gaze points from WebGazer (https://webgazer.cs.brown.edu/), a free, open
// source eye tracker that runs fully in the browser. No camera images leave
// the computer, and no sign-up is needed.
//
// How it is used here:
// - WebGazer gets the same camera stream as the rest of the site, so the
//   camera is opened only once.
// - It learns only from our calibration dots. Its usual learning from mouse
//   clicks and moves is turned off, so every participant gets the same
//   calibration.
// - Its own smoothing (Kalman filter) is off. We smooth with the same One Euro
//   filter as for GazeRecorder, so the two can be compared fairly.
// - Nothing is saved in the browser between sessions.
//
// Gaze columns are the same as for GazeRecorder: see webgazer.csv.
window.WebGazerTracker = (function () {
  const VERSION = '3.5.3';
  const BASE = `https://cdn.jsdelivr.net/npm/webgazer@${VERSION}/dist`;
  const SCRIPT_URL = `${BASE}/webgazer.js`;
  const COLUMNS = ['t_ms', 'state', 'x', 'y', 'gaze_x', 'gaze_y', 'gaze_sx', 'gaze_sy'];
  const SMOOTHING = { minCutoff: 0.8, beta: 0.004, dCutoff: 1.0 };
  // WebGazer keeps only the newest 50 calibration points by default. 13 dots
  // need more, so the memory is made bigger.
  const MEMORY = 240;
  // Training points taken from each calibration dot, and the time between them.
  const POINTS_PER_DOT = 8;
  const POINT_GAP_MS = 80;

  const state = {
    loaded: false, started: false, loadError: '', rows: [], latest: null, logging: false,
    collecting: null, training: null, samples: [], offset: { dx: 0, dy: 0 }, filters: null, dot: null,
    calibrations: 0, trainPoints: 0, csvParts: null, csvRows: 0, memory: null,
  };
  const round = (v, places) => (v === null || v === undefined || Number.isNaN(v) ? '' : +v.toFixed(places));
  const newFilters = () => ({ x: Logic.oneEuro(SMOOTHING), y: Logic.oneEuro(SMOOTHING) });
  const api = () => window.webgazer;

  let loading = null;
  function load(timeoutMs = 30000) {
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        // WebGazer shows a pop-up and stops on pages that are not https.
        if (location.protocol === 'file:') {
          reject(new Error('WebGazer needs the site to be hosted (https or localhost), not opened as a file'));
          return;
        }
        const script = document.createElement('script');
        script.src = SCRIPT_URL;
        const timer = setTimeout(() => reject(new Error('WebGazer did not load (no internet?)')), timeoutMs);
        script.onload = () => {
          clearTimeout(timer);
          if (api()) { state.loaded = true; resolve(); } else reject(new Error('webgazer missing after load'));
        };
        script.onerror = () => { clearTimeout(timer); reject(new Error('WebGazer script could not be loaded')); };
        document.head.appendChild(script);
      }).catch((error) => { state.loadError = String(error.message || error); throw error; });
    }
    return loading;
  }

  // Bigger memory for calibration points (see MEMORY). Uses WebGazer's own
  // DataWindow, so it keeps working if the library does not have these fields.
  function widenMemory() {
    const wg = api();
    const DataWindow = wg.util && wg.util.DataWindow;
    if (!DataWindow) return;
    for (const reg of wg.getRegression() || []) {
      for (const key of ['screenXClicksArray', 'screenYClicksArray', 'eyeFeaturesClicks', 'dataClicks']) {
        if (reg[key] && typeof reg[key].push === 'function') reg[key] = new DataWindow(MEMORY);
      }
    }
    state.memory = MEMORY;
  }

  function onGaze(data) {
    const now = performance.now();
    const ok = !!data && Number.isFinite(data.x) && Number.isFinite(data.y);
    const x = ok ? data.x : null;
    const y = ok ? data.y : null;
    const cx = ok ? x + state.offset.dx : null;
    const cy = ok ? y + state.offset.dy : null;
    if (!state.filters) state.filters = newFilters();
    const sx = ok ? state.filters.x(now, cx) : null;
    const sy = ok ? state.filters.y(now, cy) : null;
    // state: 0 = gaze point, 1 = no point (not calibrated yet, or face lost).
    const row = {
      t_ms: round(now, 1), state: ok ? 0 : 1,
      x: round(x, 1), y: round(y, 1), gaze_x: round(cx, 1), gaze_y: round(cy, 1), gaze_sx: round(sx, 1), gaze_sy: round(sy, 1),
    };
    state.latest = row;
    if (state.logging && state.calibrations > 0) state.rows.push(row);
    if (ok && state.collecting) state.samples.push({ x: [x, y], target: state.collecting });
    if (state.dot) {
      state.dot.hidden = !ok;
      if (ok) state.dot.style.transform = `translate(${sx}px, ${sy}px)`;
    }
  }

  // Starts WebGazer on the camera stream the site already has.
  async function start(stream, { showDot = false } = {}) {
    await load();
    if (state.started) return;
    const wg = api();
    wg.params.faceMeshSolutionPath = `${BASE}/mediapipe/face_mesh`;
    wg.saveDataAcrossSessions(false);
    wg.applyKalmanFilter(false);
    wg.showVideoPreview(false).showPredictionPoints(false);
    if (stream) wg.setStaticVideo(stream);
    wg.setGazeListener(onGaze);
    await wg.begin();
    // begin() turns on learning from the mouse. Turn it off again.
    wg.removeMouseEventListeners();
    widenMemory();
    if (showDot && !state.dot) {
      state.dot = document.createElement('div');
      state.dot.id = 'gaze-dot-webgazer';
      state.dot.className = 'gaze-dot-webgazer';
      state.dot.hidden = true;
      document.body.appendChild(state.dot);
    }
    state.started = true;
  }

  // A new calibration forgets the old one.
  function reset() {
    if (!state.started) return;
    const wg = api();
    for (const reg of wg.getRegression() || []) if (typeof reg.init === 'function') reg.init();
    widenMemory();
    state.trainPoints = 0;
    state.offset = { dx: 0, dy: 0 };
    state.filters = newFilters();
  }

  // During a calibration dot: collect gaze points, and with train = true also
  // teach WebGazer that the person looks at this dot.
  function startCollect(target, { train = false } = {}) {
    state.samples = [];
    state.collecting = target;
    stopTraining();
    if (train && state.started) {
      let taken = 0;
      state.training = setInterval(() => {
        api().recordScreenPosition(target.x_px, target.y_px, 'click');
        state.trainPoints++;
        if (++taken >= POINTS_PER_DOT) stopTraining();
      }, POINT_GAP_MS);
    }
  }
  function stopTraining() {
    if (state.training) clearInterval(state.training);
    state.training = null;
  }
  function stopCollect() {
    stopTraining();
    const s = state.samples;
    state.collecting = null;
    state.samples = [];
    return s;
  }

  // Call after the training dots, before the test dots.
  function finishCalibration() {
    state.calibrations++;
    state.offset = { dx: 0, dy: 0 };
    state.filters = newFilters();
    return { source: 'webgazer', train_points: state.trainPoints, memory: state.memory };
  }

  function stop() {
    stopCollect();
    if (state.started && api()) { try { api().pause(); } catch (error) { /* ignore */ } }
    if (state.dot) state.dot.hidden = true;
  }

  function evaluate(samples, { viewingDistanceCm } = {}) {
    if (!samples.length) return { ok: false, reason: 'no_samples', source: 'webgazer' };
    return { ok: true, source: 'webgazer', ...Logic.gazeQuality((x) => x, samples, Logic.pxPerDegree(viewingDistanceCm || 55)) };
  }

  function driftCheck(samples, target, maxPx) {
    const result = Logic.driftOffset(samples.map((s) => s.x), target, maxPx);
    const before = { ...state.offset };
    if (result.ok) { state.offset = { dx: result.dx, dy: result.dy }; state.filters = newFilters(); }
    return { source: 'webgazer', ...result, offset_before: before, offset_now: { ...state.offset } };
  }

  function info() {
    return {
      script: SCRIPT_URL, version: VERSION, loaded: state.loaded, started: state.started, load_error: state.loadError,
      calibrations: state.calibrations, rows: state.rows.length, memory: state.memory,
      points_per_dot: POINTS_PER_DOT, smoothing: SMOOTHING, kalman: false, mouse_learning: false,
    };
  }

  return {
    COLUMNS, load, start, reset, startCollect, stopCollect, finishCalibration, stop, evaluate, driftCheck, info,
    get started() { return state.started; },
    get ready() { return state.started && state.calibrations > 0; },
    get latest() { return state.latest; },
    get rows() { return state.rows; },
    setLogging(on) { state.logging = on; },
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
