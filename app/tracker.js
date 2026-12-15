'use strict';

// EYE TRACKER
// Uses WebGazer (https://webgazer.cs.brown.edu/), the same free tracker as in
// Hutt et al. (2023). It runs fully in the browser: no video leaves the computer.
//
// It gives two kinds of data, many times per second:
//   1. Gaze point: where on the screen the person looks (x, y in pixels).
//   2. Face data from the same face model: how open the eyes are (for blinks)
//      and where the face is in the camera (for head movement).
//
// Every row is saved with the current "context" (which part, story and sentence
// is on the screen), so the analysis can find the data for each sentence easily.

const Tracker = (function () {
  const WEBGAZER_VERSION = '3.5.3';
  const BASE = `https://cdn.jsdelivr.net/npm/webgazer@${WEBGAZER_VERSION}/dist`;
  const COLUMNS = ['t_ms', 'phase', 'part', 'story_id', 'sentence_n', 'face', 'x', 'y', 'gx', 'gy',
    'eye_open', 'face_x', 'face_y', 'face_w'];
  // Calibration points WebGazer keeps in memory (its default, 50, is too small for 9 dots).
  const MEMORY = 300;

  const state = {
    mode: 'none', // 'webgazer', 'mouse' or 'none'
    rows: [],
    logging: false,
    context: { phase: 'setup', part: '', story_id: '', sentence_n: '' },
    offset: { dx: 0, dy: 0 }, // drift correction, added to every gaze point
    latest: null,
    collect: null, // samples collected for a calibration or drift dot
    trainTimer: null,
    dot: null,
    smooth: null,
    error: '',
  };

  const r1 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : Math.round(v * 10) / 10);
  const r3 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '' : Math.round(v * 1000) / 1000);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ----- Face data from the face model's 468 points -----
  // Eye openness = eye height / eye width (both eyes, averaged). It drops near 0 in a blink.
  function faceData() {
    if (state.mode !== 'webgazer') return null;
    let p = null;
    try { p = window.webgazer.getTracker().getPositions(); } catch (e) { return null; }
    if (!p || p.length < 468) return null;
    const left = dist(p[159], p[145]) / Math.max(1, dist(p[33], p[133]));
    const right = dist(p[386], p[374]) / Math.max(1, dist(p[362], p[263]));
    return { eye_open: (left + right) / 2, face_x: p[1][0], face_y: p[1][1], face_w: dist(p[234], p[454]) };
  }

  function addRow(x, y) {
    const now = performance.now();
    const ok = Number.isFinite(x) && Number.isFinite(y);
    const gx = ok ? x + state.offset.dx : null;
    const gy = ok ? y + state.offset.dy : null;
    const f = faceData();
    const c = state.context;
    const row = {
      t_ms: r1(now), phase: c.phase, part: c.part, story_id: c.story_id, sentence_n: c.sentence_n,
      face: ok ? 1 : 0, x: r1(ok ? x : null), y: r1(ok ? y : null), gx: r1(gx), gy: r1(gy),
      eye_open: f ? r3(f.eye_open) : '', face_x: f ? r1(f.face_x) : '', face_y: f ? r1(f.face_y) : '', face_w: f ? r1(f.face_w) : '',
    };
    state.latest = row;
    if (state.logging) state.rows.push(row);
    if (ok && state.collect) state.collect.push([x, y]);
    if (state.dot) {
      state.dot.hidden = !ok;
      if (ok) {
        // A little smoothing, only for the red dot on the screen.
        state.smooth = state.smooth ? [state.smooth[0] * 0.7 + gx * 0.3, state.smooth[1] * 0.7 + gy * 0.3] : [gx, gy];
        state.dot.style.transform = `translate(${state.smooth[0]}px, ${state.smooth[1]}px)`;
      }
    }
  }

  function loadScript() {
    return new Promise((resolve, reject) => {
      if (window.webgazer) { resolve(); return; }
      const s = document.createElement('script');
      s.src = `${BASE}/webgazer.js`;
      const timer = setTimeout(() => reject(new Error('WebGazer did not load. Is the internet on?')), 30000);
      s.onload = () => { clearTimeout(timer); resolve(); };
      s.onerror = () => { clearTimeout(timer); reject(new Error('WebGazer could not be loaded.')); };
      document.head.appendChild(s);
    });
  }

  // WebGazer keeps calibration points in "DataWindow"s. Make them bigger.
  function widenMemory() {
    const wg = window.webgazer;
    const DataWindow = wg.util && wg.util.DataWindow;
    if (!DataWindow) return;
    for (const reg of wg.getRegression() || []) {
      for (const key of ['screenXClicksArray', 'screenYClicksArray', 'eyeFeaturesClicks', 'dataClicks']) {
        if (reg[key] && typeof reg[key].push === 'function') reg[key] = new DataWindow(MEMORY);
      }
    }
  }

  // Start the tracker. useMouse = true: no camera, the mouse is the fake gaze.
  async function start({ useMouse = false, showDot = false } = {}) {
    if (showDot) {
      state.dot = document.createElement('div');
      state.dot.className = 'gaze-dot';
      state.dot.hidden = true;
      document.body.appendChild(state.dot);
    }
    if (useMouse) {
      state.mode = 'mouse';
      let mouse = [NaN, NaN];
      document.addEventListener('mousemove', (e) => { mouse = [e.clientX, e.clientY]; });
      setInterval(() => addRow(mouse[0], mouse[1]), 33);
      return;
    }
    if (location.protocol === 'file:') {
      throw new Error('The eye tracker needs the website address (https://...), not a file on the computer.');
    }
    await loadScript();
    const wg = window.webgazer;
    wg.params.faceMeshSolutionPath = `${BASE}/mediapipe/face_mesh`;
    wg.saveDataAcrossSessions(false); // nothing is kept in the browser
    wg.applyKalmanFilter(true);
    wg.showPredictionPoints(false);
    wg.setGazeListener((data) => addRow(data ? data.x : NaN, data ? data.y : NaN));
    await wg.begin();
    wg.removeMouseEventListeners(); // learn only from our calibration dots
    widenMemory();
    state.mode = 'webgazer';
  }

  // Show or hide WebGazer's camera picture (with the green face box).
  function showCamera(on) {
    if (state.mode !== 'webgazer') return;
    const wg = window.webgazer;
    wg.showVideoPreview(on).showFaceOverlay(on).showFaceFeedbackBox(on);
  }

  // ----- Calibration -----
  function resetCalibration() {
    if (state.mode === 'webgazer') {
      for (const reg of window.webgazer.getRegression() || []) if (typeof reg.init === 'function') reg.init();
      widenMemory();
    }
    state.offset = { dx: 0, dy: 0 };
  }

  // Start collecting gaze for a dot. train = true also teaches the tracker
  // "the person is looking at this point" (8 times per second).
  function startDot(x, y, { train = false } = {}) {
    state.collect = [];
    stopTraining();
    if (train && state.mode === 'webgazer') {
      state.trainTimer = setInterval(() => window.webgazer.recordScreenPosition(x, y, 'click'), 125);
    }
  }
  function stopTraining() {
    if (state.trainTimer) clearInterval(state.trainTimer);
    state.trainTimer = null;
  }
  function stopDot() {
    stopTraining();
    const samples = state.collect || [];
    state.collect = null;
    return samples;
  }

  function median(values) {
    const v = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!v.length) return NaN;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }
  // The middle point of many gaze samples (robust to a few wild points).
  function centre(samples) {
    return [median(samples.map((s) => s[0])), median(samples.map((s) => s[1]))];
  }

  // Drift check: the person looks at one dot. If the gaze is shifted a little,
  // the shift is added to all later points.
  function applyDrift(samples, target, maxPx) {
    const before = { ...state.offset };
    if (samples.length < 5) return { ok: false, reason: 'too_few_points', n: samples.length, offset: before };
    const c = centre(samples);
    const dx = target[0] - c[0];
    const dy = target[1] - c[1];
    const size = Math.hypot(dx, dy);
    if (size > maxPx) return { ok: false, reason: 'shift_too_big', n: samples.length, shift_px: Math.round(size), offset: before };
    state.offset = { dx, dy };
    return { ok: true, n: samples.length, shift_px: Math.round(size), offset: { ...state.offset } };
  }

  // ----- Saving -----
  function csv() {
    const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
    return [COLUMNS.join(','), ...state.rows.map((r) => COLUMNS.map((c) => esc(r[c] ?? '')).join(','))].join('\n');
  }

  function stop() {
    stopDot();
    state.logging = false;
    if (state.mode === 'webgazer') {
      try { showCamera(false); window.webgazer.pause(); } catch (e) { /* ignore */ }
    }
    if (state.dot) state.dot.hidden = true;
  }

  return {
    start, showCamera, resetCalibration, startDot, stopDot, centre, applyDrift, csv, stop,
    setContext(c) { state.context = { ...state.context, ...c }; },
    setLogging(on) { state.logging = on; },
    get mode() { return state.mode; },
    get latest() { return state.latest; },
    get rowCount() { return state.rows.length; },
    // The saved rows of the last ms milliseconds (used by the focus timer prototype in ../focus/).
    recentRows(ms) {
      const from = performance.now() - ms;
      const out = [];
      for (let i = state.rows.length - 1; i >= 0 && state.rows[i].t_ms >= from; i -= 1) out.push(state.rows[i]);
      return out.reverse();
    },
    info() { return { mode: state.mode, webgazer_version: WEBGAZER_VERSION, memory: MEMORY, rows: state.rows.length }; },
  };
})();
