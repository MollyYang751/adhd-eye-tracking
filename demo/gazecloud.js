'use strict';

// Gaze points from GazeRecorder's web API (GazeCloudAPI, https://gazerecorder.com/gazecloudapi/).
// GazeRecorder gives only where on the page the person looks (x, y). Blinks,
// eye openness and head movement still come from MediaPipe (gaze.js).
//
// Before it works:
// - Register the web address the study runs from at https://api.gazerecorder.com/register/
//   It does not work from a file opened on the laptop (file://). Host the
//   site, for example on GitHub Pages.
// - GazeRecorder may send camera images to its own servers. Say this in the
//   consent form, or check the network traffic in a test first.
window.GazeCloud = (function () {
  const SCRIPT_URL = 'https://api.gazerecorder.com/GazeCloudAPI.js';
  const COLUMNS = ['t_ms', 'gc_time', 'state', 'x', 'y', 'gaze_x', 'gaze_y', 'gaze_sx', 'gaze_sy'];
  const SMOOTHING = { minCutoff: 0.8, beta: 0.004, dCutoff: 1.0 };

  const state = {
    loaded: false, tracking: false, loadError: '', rows: [], latest: null, logging: false,
    collecting: null, samples: [], offset: { dx: 0, dy: 0 }, filters: null, dot: null,
    calibrations: 0, csvParts: null, csvRows: 0,
  };
  const round = (v, places) => (v === null || v === undefined || Number.isNaN(v) ? '' : +v.toFixed(places));
  const newFilters = () => ({ x: Logic.oneEuro(SMOOTHING), y: Logic.oneEuro(SMOOTHING) });

  let loading = null;
  function load(timeoutMs = 20000) {
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        if (location.protocol === 'file:') {
          reject(new Error('GazeRecorder needs the site to be hosted at a registered web address, not opened as a file'));
          return;
        }
        const script = document.createElement('script');
        script.src = SCRIPT_URL;
        const timer = setTimeout(() => reject(new Error('GazeRecorder did not load (no internet?)')), timeoutMs);
        script.onload = () => {
          clearTimeout(timer);
          if (window.GazeCloudAPI) { state.loaded = true; resolve(); } else reject(new Error('GazeCloudAPI missing after load'));
        };
        script.onerror = () => { clearTimeout(timer); reject(new Error('GazeRecorder script could not be loaded')); };
        document.head.appendChild(script);
      }).catch((error) => { state.loadError = String(error.message || error); throw error; });
    }
    return loading;
  }

  function onResult(data) {
    const now = performance.now();
    const ok = data && data.state === 0;
    // docX/docY are page coordinates. The study pages never scroll, but take
    // the scroll off anyway so the values match the dots and page_regions.
    const x = ok ? data.docX - window.scrollX : null;
    const y = ok ? data.docY - window.scrollY : null;
    const cx = ok ? x + state.offset.dx : null;
    const cy = ok ? y + state.offset.dy : null;
    if (!state.filters) state.filters = newFilters();
    const sx = ok ? state.filters.x(now, cx) : null;
    const sy = ok ? state.filters.y(now, cy) : null;
    const row = {
      t_ms: round(now, 1), gc_time: data ? data.time : '', state: data ? data.state : '',
      x: round(x, 1), y: round(y, 1), gaze_x: round(cx, 1), gaze_y: round(cy, 1), gaze_sx: round(sx, 1), gaze_sy: round(sy, 1),
    };
    state.latest = row;
    if (state.logging) state.rows.push(row);
    if (ok && state.collecting) state.samples.push({ x: [x, y], target: state.collecting });
    if (state.dot) {
      state.dot.hidden = !ok;
      if (ok) state.dot.style.transform = `translate(${sx}px, ${sy}px)`;
    }
  }

  // Runs GazeRecorder's own calibration (the person follows a dot). Resolves
  // when it is done. The first call also starts tracking.
  function calibrate({ showDot = false } = {}) {
    return load().then(() => new Promise((resolve, reject) => {
      const api = window.GazeCloudAPI;
      if (showDot && !state.dot) {
        state.dot = document.getElementById('gaze-dot') || document.createElement('div');
        state.dot.id = 'gaze-dot';
        state.dot.hidden = true;
        document.body.appendChild(state.dot);
      }
      api.OnResult = onResult;
      api.OnCalibrationComplete = () => {
        state.calibrations++;
        state.offset = { dx: 0, dy: 0 };
        state.filters = newFilters();
        resolve();
      };
      api.OnCamDenied = () => reject(new Error('camera denied'));
      api.OnError = (msg) => reject(new Error(`GazeRecorder error: ${msg}`));
      // A new calibration = stop and start again.
      if (state.tracking) { try { api.StopEyeTracking(); } catch (error) { /* already stopped */ } }
      state.tracking = true;
      api.StartEyeTracking();
    }));
  }

  function stop() {
    state.collecting = null;
    if (state.tracking && window.GazeCloudAPI) { try { window.GazeCloudAPI.StopEyeTracking(); } catch (error) { /* ignore */ } }
    state.tracking = false;
    if (state.dot) state.dot.hidden = true;
  }

  function startCollect(target) { state.samples = []; state.collecting = target; }
  function stopCollect() { const s = state.samples; state.collecting = null; state.samples = []; return s; }

  // Accuracy and precision on test dots, from the raw (uncorrected) points.
  function evaluate(samples, { viewingDistanceCm } = {}) {
    if (!samples.length) return { ok: false, reason: 'no_samples' };
    return { ok: true, source: 'gazerecorder', ...Logic.gazeQuality((x) => x, samples, Logic.pxPerDegree(viewingDistanceCm || 55)) };
  }

  // One-dot drift check, the same rule as for MediaPipe.
  function driftCheck(samples, target, maxPx) {
    const result = Logic.driftOffset(samples.map((s) => s.x), target, maxPx);
    const before = { ...state.offset };
    if (result.ok) { state.offset = { dx: result.dx, dy: result.dy }; state.filters = newFilters(); }
    return { source: 'gazerecorder', ...result, offset_before: before, offset_now: { ...state.offset } };
  }

  function info() {
    return { script: SCRIPT_URL, loaded: state.loaded, load_error: state.loadError, calibrations: state.calibrations, rows: state.rows.length, smoothing: SMOOTHING };
  }

  return {
    COLUMNS, load, calibrate, stop, startCollect, stopCollect, evaluate, driftCheck, info,
    get ready() { return state.tracking && state.calibrations > 0; },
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
