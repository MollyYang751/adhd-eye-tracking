'use strict';

const PARAMS = new URLSearchParams(location.search);
const DEMO = PARAMS.has('demo');
// Developer mode (?dev=1): the right arrow key skips the current page or probe,
// and each question page gets a skip button. Skipped pages are flagged in the data.
const DEV = PARAMS.has('dev');
// Researcher view (?showgaze=1): a dot shows where the gaze model thinks the
// participant is looking. Never use it with participants.
const SHOW_GAZE = PARAMS.has('showgaze');
// ?gaze=off turns live eye tracking off, for a computer that is too slow for it.
// The video is still recorded, so gaze can be computed offline.
const GAZE_OFF = PARAMS.get('gaze') === 'off';
// Where the main gaze points come from. GazeRecorder (GazeCloudAPI) by default;
// ?gazesource=webgazer uses WebGazer (free, runs in the browser);
// ?gazesource=mediapipe uses our own MediaPipe gaze model. Blinks, eye
// openness and head movement always come from MediaPipe.
const SOURCE_PARAM = PARAMS.get('gazesource');
const GAZE_SOURCE = ['mediapipe', 'webgazer'].includes(SOURCE_PARAM) ? SOURCE_PARAM : 'gazerecorder';
// ?compare=1 (pilot only): run all three gaze trackers (GazeRecorder,
// WebGazer and the MediaPipe gaze model) in one session, and measure them on
// the same test dots. The main one is still chosen by gazesource.
const COMPARE = PARAMS.has('compare');
const WANT_CLOUD = !GAZE_OFF && (GAZE_SOURCE === 'gazerecorder' || COMPARE);
const WANT_WEBGAZER = !GAZE_OFF && (GAZE_SOURCE === 'webgazer' || COMPARE);
let cloudFailed = false;
let webgazerFailed = false;
// Is GazeRecorder / WebGazer in use (as the main tracker or for comparison)?
const useCloud = () => WANT_CLOUD && !cloudFailed;
const useWebGazer = () => WANT_WEBGAZER && !webgazerFailed;
// The tracker whose points are the main ones. If the chosen one fails, the
// MediaPipe gaze model is used instead.
const mainSource = () => (GAZE_SOURCE === 'gazerecorder' && useCloud() ? 'gazerecorder'
  : GAZE_SOURCE === 'webgazer' && useWebGazer() ? 'webgazer' : 'mediapipe');

// The whole session is kept under 20 minutes: 3 passages per block, a short
// baseline, and a stress rating after each passage instead of timed pop-ups.
const CONFIG = {
  baselineMs: DEMO ? 20000 : 60000,
  passagesPerBlock: 3,
  // Only the shorter passages (15 of 26, mean 255 words), to keep the session short.
  maxWords: 300,
  // Safety limit only: a block normally ends after its passages.
  blockMs: DEMO ? 240000 : 600000,
  // Timed pop-up probes during reading. 0 = none: the stress rating comes after each passage.
  probesPerBlock: 0,
  calibrationDotMs: DEMO ? 1000 : 1500,
  betweenPassagesMs: DEMO ? 3000 : 4000,
  minFps: 30,
  reading: { fraction: 0.75, floorMs: DEMO ? 15000 : 30000, fallbackMsPerUnit: 250 },
  questions: { fraction: 0.75, floorMs: 30000, fallbackMsPerUnit: 20000 },
  score: { average: 72, firstScore: 57, lowestScore: 42 },
  videoBitsPerSecond: 2500000,
  chunkMs: 30000,
  gaze: {
    // Frames from the first part of each dot are not used: the eyes are still moving to it.
    settleMs: DEMO ? 400 : 600,
    // 13 training dots: a 3 x 3 grid plus 4 dots in between. More dots, and
    // dots inside the grid, help the curved (quadratic) model.
    trainDots: [[10, 10], [50, 10], [90, 10], [10, 50], [50, 50], [90, 50], [10, 90], [50, 90], [90, 90],
      [30, 30], [70, 30], [30, 70], [70, 70]],
    // Extra dots after calibration that are not used for training, only to measure the error.
    testDots: [[30, 50], [70, 50], [50, 30], [50, 70], [20, 80]],
    // Penalties tried for the gaze model. The best one is picked per person by
    // cross-validation. Small penalties fitted the dots well but drifted in the
    // first real test, so the smallest here is 0.1.
    lambdas: [0.1, 0.3, 1],
    minPoints: 8,
    minSamplesPerPoint: 3,
    // Used only to report the error in degrees of visual angle.
    viewingDistanceCm: 55,
    // Head-movement step: look at the middle dot while slowly moving the head.
    // This adds frames with the head in slightly different places, which the
    // normal dots do not have, so small head movements matter less.
    headMoveMs: DEMO ? 4000 : 5000,
    // One-dot drift check before each passage, in both blocks.
    drift: {
      dotMs: DEMO ? 1200 : 1500,
      settleMs: 500,
      // A bigger offset is not applied: the head has moved too much.
      maxPctOfWidth: 15,
      // After this many failed checks in a row, calibrate again (task timers stop while it runs).
      recalibrateAfter: 2,
    },
    // Below this, the computer is too slow for good live tracking. The video is still recorded.
    minTrackedFps: 15,
    // Repeat calibration once if the average test error is above this share of the screen width.
    maxErrorPct: 12,
    maxAttempts: 2,
  },
};

const FEEDBACK_LINES = [
  'You are falling behind most participants. Try to read faster and answer more accurately.',
  'Your score is still below average. Most participants finish with a higher score.',
  'Your accuracy is dropping compared with other participants. Please focus.',
];

const STOP = Symbol('stop');
const session = {
  id: '', background: null, postSession: null, assignment: null, readSize: null,
  events: [], frames: [], probes: [], answers: [],
  calmReadPaces: [], calmQuestionPaces: [], consented: false, finished: false,
};

const $ = (id) => document.getElementById(id);

function escapeHtml(value) {
  const div = document.createElement('div');
  div.textContent = value;
  return div.innerHTML;
}

// What the right arrow key does on the current page in developer mode.
let skipCurrent = null;

function render(name, html) {
  skipCurrent = null;
  document.body.dataset.screen = name;
  $('screen').innerHTML = html;
}

if (DEV) {
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    if (!skipCurrent) return;
    const skip = skipCurrent;
    skipCurrent = null;
    log('dev_skip', { screen: document.body.dataset.screen, probe: !$('overlay').hidden });
    skip();
  }, true);
}

function log(type, detail, block) {
  session.events.push({ t_ms: +performance.now().toFixed(1), wall_time: new Date().toISOString(), type, block: block || '', detail: detail || '' });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A wait the right arrow key can cut short. Resolves true if it was skipped.
function pause(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    skipCurrent = () => { clearTimeout(timer); resolve(true); };
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const stopSignal = deferred();
stopSignal.promise.catch(() => {});
const step = (promise) => Promise.race([promise, stopSignal.promise]);

/* ---------- Saving ---------- */

const store = {
  folder: null,
  async chooseFolder() {
    const root = await window.showDirectoryPicker({ mode: 'readwrite' });
    this.pendingRoot = root;
  },
  async open(sessionName) {
    if (this.pendingRoot) this.folder = await this.pendingRoot.getDirectoryHandle(sessionName, { create: true });
  },
  async write(name, data) {
    if (!this.folder) return false;
    const file = await this.folder.getFileHandle(name, { create: true });
    const writable = await file.createWritable();
    await writable.write(data);
    await writable.close();
    return true;
  },
  download(name, data) {
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${session.id}_${name}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};

function dataFiles() {
  return {
    'events.csv': Logic.csv(session.events, ['t_ms', 'wall_time', 'type', 'block', 'detail']),
    'frames.csv': Logic.csv(session.frames, ['frame', 't_ms', 'media_time_s']),
    'probes.csv': Logic.csv(session.probes, ['block', 'probe', 'scheduled_ms', 'open_t_ms', 'close_t_ms', 'vas', 'focus']),
    'gaze.csv': Gaze.csv(),
    ...(WANT_CLOUD ? { 'gazecloud.csv': GazeCloud.csv() } : {}),
    ...(WANT_WEBGAZER ? { 'webgazer.csv': WebGazerTracker.csv() } : {}),
    'answers.csv': Logic.csv(session.answers, ['block', 'passage', 'question', 'chosen', 'correct', 'display_order', 'timed_out', 'skipped', 'read_ms', 'answer_ms', 'read_limit_ms', 'answer_limit_ms', 'shown_score']),
    'session.json': JSON.stringify({
      id: session.id, demo: DEMO, dev: DEV, config: CONFIG, read_size: session.readSize,
      background: session.background, post_session: session.postSession,
      assignment: session.assignment, finished: session.finished,
      screen: { width: innerWidth, height: innerHeight, device_pixel_ratio: devicePixelRatio },
      gaze: Gaze.info(),
      gaze_source: mainSource(),
      gaze_compare: COMPARE,
      gazerecorder: WANT_CLOUD ? GazeCloud.info() : null,
      webgazer: WANT_WEBGAZER ? WebGazerTracker.info() : null,
    }, null, 2),
  };
}

// Written during the session, so a crash loses at most a few minutes of logs.
async function checkpoint() {
  if (!store.folder) return;
  try {
    for (const [name, data] of Object.entries(dataFiles())) await store.write(name, data);
  } catch (error) {
    log('checkpoint_failed', String(error));
  }
}

/* ---------- Camera and recording ---------- */

const recorder = {
  stream: null, media: null, memory: [], chunkCount: 0, pendingWrites: Promise.resolve(),
  async openCamera() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
    });
    const video = $('camera');
    video.srcObject = this.stream;
    await video.play();
    this.stream.getVideoTracks()[0].addEventListener('ended', () => log('camera_ended'));
    this.watchFrames(video);
    return this.stream.getVideoTracks()[0].getSettings();
  },
  watchFrames(video) {
    const onFrame = (now, meta) => {
      if (this.media && this.media.state === 'recording') {
        session.frames.push({ frame: session.frames.length, t_ms: +now.toFixed(1), media_time_s: +meta.mediaTime.toFixed(4) });
      }
      this.fpsTimes.push(now);
      if (this.fpsTimes.length > 60) this.fpsTimes.shift();
      video.requestVideoFrameCallback(onFrame);
    };
    this.fpsTimes = [];
    video.requestVideoFrameCallback(onFrame);
  },
  fps() {
    const t = this.fpsTimes;
    return t.length < 2 ? 0 : ((t.length - 1) * 1000) / (t[t.length - 1] - t[0]);
  },
  start() {
    // Only possible when the camera check was skipped in developer mode.
    if (!this.stream) { log('recording_skipped_no_camera'); return; }
    const type = ['video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
    this.media = new MediaRecorder(this.stream, { mimeType: type, videoBitsPerSecond: CONFIG.videoBitsPerSecond });
    this.media.ondataavailable = (event) => {
      if (!event.data.size) return;
      if (store.folder) {
        const name = `video_part_${String(this.chunkCount++).padStart(5, '0')}.webm`;
        this.pendingWrites = this.pendingWrites.then(() => store.write(name, event.data))
          .catch((error) => log('video_write_failed', String(error)));
      } else {
        this.memory.push(event.data);
      }
    };
    this.media.onstart = () => log('recording_start', { mimeType: type });
    // Eye-tracker rows are logged from the same moment as the video.
    Gaze.setLogging(true);
    GazeCloud.setLogging(true);
    WebGazerTracker.setLogging(true);
    this.media.start(CONFIG.chunkMs);
  },
  async stop() {
    if (this.media && this.media.state !== 'inactive') {
      await new Promise((resolve) => {
        this.media.onstop = resolve;
        this.media.stop();
      });
      log('recording_stop');
    }
    await this.pendingWrites;
    if (this.stream) this.stream.getTracks().forEach((track) => track.stop());
  },
  // Video parts are separate files so a browser crash cannot lose finished parts.
  async saveVideo() {
    if (!this.media) return;
    if (!store.folder) {
      store.download('video.webm', new Blob(this.memory, { type: 'video/webm' }));
      return;
    }
    const output = await store.folder.getFileHandle('video.webm', { create: true });
    const writable = await output.createWritable();
    const names = Array.from({ length: this.chunkCount }, (_, i) => `video_part_${String(i).padStart(5, '0')}.webm`);
    for (const name of names) {
      const part = await store.folder.getFileHandle(name);
      await writable.write(await part.getFile());
    }
    await writable.close();
    for (const name of names) await store.folder.removeEntry(name);
  },
};

/* ---------- Setup screens ---------- */

function startScreen() {
  return new Promise((resolve) => {
    const canPick = 'showDirectoryPicker' in window;
    render('start', `<div class="page">
      <h1>Reading Study${DEMO ? ' (demo)' : ''}</h1>
      <p class="note">Researcher setup. Complete this before the participant sits down.</p>
      <label class="field">Participant ID<input id="pid" autocomplete="off" value="${DEV ? 'DEV01' : DEMO ? 'DEMO01' : ''}"></label>
      ${canPick ? '<div class="actions"><button class="secondary" id="folder" type="button">Choose save folder</button></div>' : ''}
      <p class="status note" id="folder-status">${canPick
        ? 'No folder chosen: the data will download when the session ends, and a crash would lose it.'
        : 'This browser cannot save to a folder: the data will download when the session ends.'}</p>
      <div class="actions"><button class="primary" id="begin" type="button">Begin</button></div>
    </div>`);
    if (canPick) {
      $('folder').onclick = async () => {
        try {
          await store.chooseFolder();
          $('folder-status').textContent = `Saving to folder: ${store.pendingRoot.name}`;
        } catch (error) {
          if (error.name !== 'AbortError') $('folder-status').textContent = `Could not use that folder: ${error.message}`;
        }
      };
    }
    $('begin').onclick = async () => {
      const id = $('pid').value.trim().replace(/[^\w-]/g, '_');
      if (!id) { $('pid').focus(); return; }
      session.id = id;
      try { await document.documentElement.requestFullscreen(); } catch (error) { log('fullscreen_failed', String(error)); }
      await store.open(`${id}_${new Date().toISOString().replace(/[:.]/g, '-')}`);
      log('session_start', { id, demo: DEMO, dev: DEV, screen: `${innerWidth}x${innerHeight}`, userAgent: navigator.userAgent });
      resolve();
    };
    skipCurrent = () => {
      if (!$('pid').value.trim()) $('pid').value = 'DEV01';
      $('begin').click();
    };
  });
}

function consentScreen() {
  return new Promise((resolve) => {
    render('consent', `<div class="page">
      <h1>Consent</h1>
      <p class="note">Placeholder: replace this text with the IRB-approved consent form before running participants.</p>
      <p>You will read short news passages and answer questions for about 20 minutes. A webcam records your face and eye movements during the session. Short questions will appear from time to time asking how you feel. You can stop at any time with no penalty, using the "End session" button.</p>
      <label class="check"><input type="checkbox" id="agree"><span>I have read this information and I agree to take part.</span></label>
      <div class="actions">
        <button class="primary" id="yes" type="button" disabled>Continue</button>
        <button class="secondary" id="no" type="button">I do not agree</button>
      </div>
    </div>`);
    $('agree').onchange = (event) => { $('yes').disabled = !event.target.checked; };
    const agree = () => { session.consented = true; log('consent_given'); resolve(true); };
    $('yes').onclick = agree;
    $('no').onclick = () => { log('consent_declined'); resolve(false); };
    skipCurrent = agree;
  });
}

function backgroundScreen() {
  return new Promise((resolve) => {
    const choice = (id, label, options) => `<label class="field">${label}<select id="${id}" required>
      <option value="">Select</option>${options.map((o) => `<option>${o}</option>`).join('')}</select></label>`;
    render('background', `<div class="page">
      <h1>About you</h1>
      <form id="form">
        <label class="field">Age<input id="age" type="number" min="18" max="99" required></label>
        ${choice('adhd', 'ADHD diagnosis', ['Yes', 'No', 'Prefer not to say'])}
        ${choice('medication', 'ADHD medication taken today', ['Yes', 'No', 'Not applicable', 'Prefer not to say'])}
        ${choice('caffeine', 'Caffeine in the last 4 hours', ['Yes', 'No'])}
        ${choice('vision', 'Glasses or contact lenses today', ['Glasses', 'Contact lenses', 'Neither'])}
        <label class="field">ASRS score (researcher enters this from the paper form)<input id="asrs" type="number" min="0"></label>
        <div class="actions"><button class="primary" type="submit">Continue</button></div>
      </form>
    </div>`);
    const save = () => {
      session.background = Object.fromEntries(['age', 'adhd', 'medication', 'caffeine', 'vision', 'asrs'].map((k) => [k, $(k).value]));
      log('background_saved');
      resolve();
    };
    $('form').onsubmit = (event) => { event.preventDefault(); save(); };
    skipCurrent = save;
  });
}

function webgazerFailure(error) {
  webgazerFailed = true;
  log('webgazer_failed', String(error && error.message || error));
  const status = $('webgazer-status');
  if (status) {
    status.textContent = `WebGazer not available (${error && error.message || error}).${GAZE_SOURCE === 'webgazer' ? ' The MediaPipe gaze model will be used instead.' : ''}`;
    status.className = 'status bad';
  }
}

// Starts WebGazer on the site's own camera stream (the camera opens only once).
function startWebGazer() {
  if (WebGazerTracker.started || webgazerFailed) return;
  WebGazerTracker.start(recorder.stream, { showDot: SHOW_GAZE }).then(() => {
    log('webgazer_started', WebGazerTracker.info());
    const status = $('webgazer-status');
    if (status) {
      status.textContent = GAZE_SOURCE === 'webgazer' ? 'WebGazer started: it will do the gaze points.' : 'WebGazer started (for comparison).';
      status.className = 'status ok';
    }
  }).catch((error) => webgazerFailure(error));
}

function cameraScreen() {
  return new Promise((resolve) => {
    render('camera', `<div class="page">
      <h1>Camera check</h1>
      <p>Sit about 50 to 60 cm from the screen, with your whole face in view.</p>
      <div id="preview-slot"></div>
      <p class="status" id="cam-status">Starting camera...</p>
      <p class="status" id="fps-status"></p>
      <p class="status" id="face-status">Loading eye tracker...</p>
      <ul class="checks" id="setup-checks"></ul>
      <p class="status" id="cloud-status"></p>
      <p class="status" id="webgazer-status"></p>
      <div class="actions">
        <button class="primary" id="go" type="button" disabled>Continue</button>
        <button class="secondary" id="retry" type="button" hidden>Try camera again</button>
      </div>
    </div>`);
    const video = $('camera');
    let running = true;
    let lastChecks = null;

    // The eye tracker runs on every frame once loaded. This only shows its result.
    const faceLoop = () => {
      if (!running) return;
      if (Gaze.ready) {
        const found = !!Gaze.latest.face;
        const status = $('face-status');
        status.textContent = found ? 'Eye tracker on: face detected' : 'No face detected: adjust your position or the lighting';
        status.className = `status ${found ? 'ok' : 'bad'}`;
        // Live guide for distance, place, angle and light.
        const checks = Gaze.setupStatus();
        $('setup-checks').innerHTML = checks.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✓' : '✗'} ${escapeHtml(c.text)}</li>`).join('');
        lastChecks = checks;
      }
      setTimeout(faceLoop, 200);
    };

    const fpsLoop = () => {
      if (!running) return;
      const fps = recorder.fps();
      if (fps) {
        const status = $('fps-status');
        const tracked = Gaze.ready ? Gaze.stats().processed_fps : null;
        status.textContent = `Camera: ${fps.toFixed(1)} frames per second (needs ${CONFIG.minFps} or more)`
          + (tracked !== null ? `. Eye tracker: ${tracked} per second (aim for ${CONFIG.gaze.minTrackedFps} or more)` : '');
        status.className = `status ${fps >= CONFIG.minFps - 1 && (tracked === null || tracked >= CONFIG.gaze.minTrackedFps) ? 'ok' : 'bad'}`;
      }
      setTimeout(fpsLoop, 500);
    };

    const startCamera = async () => {
      $('retry').hidden = true;
      try {
        const settings = await recorder.openCamera();
        log('camera_open', settings);
        video.classList.add('preview');
        $('preview-slot').appendChild(video);
        $('cam-status').textContent = `Camera on: ${settings.width}x${settings.height}`;
        $('cam-status').className = 'status ok';
        $('go').disabled = false;
        Gaze.attach(video, { showDot: SHOW_GAZE && mainSource() === 'mediapipe' });
        fpsLoop();
        if (useWebGazer()) startWebGazer();
      } catch (error) {
        log('camera_failed', String(error));
        $('cam-status').textContent = `Camera unavailable: ${error.message}`;
        $('cam-status').className = 'status bad';
        $('retry').hidden = false;
      }
    };

    $('retry').onclick = startCamera;
    startCamera();

    // GazeRecorder: load its script now, so a problem shows before the session starts.
    if (WANT_CLOUD) {
      $('cloud-status').textContent = 'Loading GazeRecorder...';
      GazeCloud.load().then(() => {
        log('gazerecorder_loaded');
        $('cloud-status').textContent = GAZE_SOURCE === 'gazerecorder'
          ? 'GazeRecorder loaded: it will do the gaze points.' : 'GazeRecorder loaded (for comparison).';
        $('cloud-status').className = 'status ok';
      }).catch((error) => {
        cloudFailed = true;
        log('gazerecorder_failed', String(error.message || error));
        $('cloud-status').textContent = `GazeRecorder not available (${error.message}).${GAZE_SOURCE === 'gazerecorder' ? ' The MediaPipe gaze model will be used instead.' : ''}`;
        $('cloud-status').className = 'status bad';
      });
    }

    // WebGazer: load its script now. It starts once the camera is on.
    if (WANT_WEBGAZER) {
      $('webgazer-status').textContent = 'Loading WebGazer...';
      WebGazerTracker.load().catch((error) => webgazerFailure(error));
    }

    (GAZE_OFF ? Promise.reject(new Error('turned off with ?gaze=off')) : Gaze.load()).then(() => {
      log('gaze_tracker_ready', { delegate: Gaze.info().delegate });
      faceLoop();
    }).catch((error) => {
      log('gaze_tracker_failed', String(error));
      if (!running) return;
      const status = $('face-status');
      status.textContent = GAZE_OFF
        ? 'Eye tracker turned off (gaze=off). The video is still recorded for offline analysis. Check the preview by eye.'
        : 'Eye tracker unavailable (no internet connection?). The video is still recorded for offline analysis. Check the preview by eye.';
      status.className = 'status bad';
    });

    const finish = () => {
      running = false;
      video.classList.remove('preview');
      document.body.appendChild(video);
      video.play().catch(() => {});
      log('camera_check_done', { fps: +recorder.fps().toFixed(1), setup_checks: lastChecks && Object.fromEntries(lastChecks.map((c) => [c.key, c.ok])) });
      resolve();
    };
    $('go').onclick = finish;
    skipCurrent = finish;
  });
}

/* ---------- Calibration, baseline, messages ---------- */

// Shows one dot and, after the eyes have settled, collects eye-tracker frames.
// Resolves to { samples, skipped }.
async function calibrationDot(x, y, label, phase, { settleMs = CONFIG.gaze.settleMs, dotMs = CONFIG.calibrationDotMs, hint = '' } = {}) {
  // The dot starts big and shrinks to a small centre, which pulls the eyes to its middle.
  $('stage').innerHTML = `<div class="dot shrink" style="left:${x}%;top:${y}%"><span></span></div>`
    + (hint ? `<p class="dot-hint" style="top:${y + 8}%">${hint}</p>` : '');
  const r = $('stage').firstChild.getBoundingClientRect();
  const target = { x_px: Math.round(r.x + r.width / 2), y_px: Math.round(r.y + r.height / 2) };
  if (phase === 'head') target.head = true;
  log('calibration_dot', { phase, x_pct: x, y_pct: y, ...target }, label);
  const settle = Math.min(settleMs, dotMs / 2);
  // In developer mode one key press skips the remaining dots.
  if (await step(pause(settle))) return { samples: [], cloudSamples: [], wgSamples: [], skipped: true, target };
  Gaze.startCollect(target);
  GazeCloud.startCollect(target);
  // WebGazer learns from the training dots and the head-movement dot.
  WebGazerTracker.startCollect(target, { train: phase === 'train' || phase === 'head' });
  let skipped = false;
  let samples = [];
  let cloudSamples = [];
  let wgSamples = [];
  try {
    skipped = await step(pause(dotMs - settle));
  } finally {
    samples = Gaze.stopCollect();
    cloudSamples = GazeCloud.stopCollect();
    wgSamples = WebGazerTracker.stopCollect();
  }
  return { samples, cloudSamples, wgSamples, skipped, target };
}

async function runDots(positions, label, phase) {
  const samples = [];
  const cloudSamples = [];
  const wgSamples = [];
  for (const [x, y] of Logic.shuffle(positions)) {
    const dot = await calibrationDot(x, y, label, phase);
    samples.push(...dot.samples);
    cloudSamples.push(...dot.cloudSamples);
    wgSamples.push(...dot.wgSamples);
    if (dot.skipped) return { samples, cloudSamples, wgSamples, skipped: true };
  }
  return { samples, cloudSamples, wgSamples, skipped: false };
}

// Accuracy of one tracker on the test dots, with the error as % of screen width.
function testQuality(evaluate, samples) {
  const quality = evaluate(samples, CONFIG.gaze);
  if (quality.ok) quality.error_pct_of_width = +((100 * quality.mean_error_px) / innerWidth).toFixed(1);
  return quality;
}

// One line of the researcher report for one tracker.
function qualityLine(name, q) {
  return q && q.ok ? `${name}: ${q.mean_error_px} px (${q.error_pct_of_width}% of screen width, about ${q.mean_error_deg} degrees). Jitter ${q.precision_px} px.` : `${name}: no usable data.`;
}

// Is the main tracker's error small enough?
function goodQuality(byName) {
  const q = byName[mainSource()];
  return !!(q && q.ok && q.error_pct_of_width <= CONFIG.gaze.maxErrorPct);
}

// GazeRecorder calibration: GazeRecorder's own moving-dot calibration, then
// our 5 test dots to measure its error. Returns false if GazeRecorder cannot
// be used, so the MediaPipe calibration runs instead.
async function calibrationCloud(label) {
  render('calibration-intro', `<div class="page"><h1>Follow the dot</h1>
    <p>A dot will move across the screen. Follow it with your eyes.</p>
    <ul><li>Move only your eyes. Keep your head still.</li>
    <li>After that, look at the centre of a few more dots.</li></ul>
    <div class="actions"><button class="primary" id="go" type="button">Start</button></div></div>`);
  if (await step(new Promise((resolve) => { $('go').onclick = () => resolve(false); skipCurrent = () => resolve(true); }))) {
    log('gaze_model_skipped', { reason: 'dev_skip', source: 'gazerecorder' }, label);
    return true;
  }
  log('calibration_start', { source: 'gazerecorder' }, label);
  for (let attempt = 1; attempt <= CONFIG.gaze.maxAttempts; attempt++) {
    render('calibration', '<div class="stage" id="stage"></div>');
    try {
      await step(GazeCloud.calibrate({ showDot: SHOW_GAZE }));
    } catch (error) {
      if (error === STOP) throw error;
      cloudFailed = true;
      log('gazerecorder_failed', String(error && error.message || error), label);
      return false;
    }
    log('gazerecorder_calibrated', { attempt }, label);
    // Optional: also the MediaPipe gaze model (?compare=1) and WebGazer, trained
    // on our dots, so all are measured on the same test dots.
    let mpFit = null;
    let wgFit = null;
    const trainMp = COMPARE && Gaze.ready;
    const trainWg = useWebGazer() && WebGazerTracker.started;
    if (trainMp || trainWg) {
      if (trainWg) WebGazerTracker.reset();
      const train = await runDots(CONFIG.gaze.trainDots, label, 'train');
      if (train.skipped) break;
      if (trainMp) {
        mpFit = Gaze.fit(train.samples, `${label}${attempt > 1 ? `_${attempt}` : ''}`, CONFIG.gaze);
        log('gaze_model_fit', { attempt, ...mpFit }, label);
      }
      if (trainWg) {
        wgFit = WebGazerTracker.finishCalibration();
        log('gaze_model_fit', { attempt, ...wgFit }, label);
      }
    }
    const test = await runDots(CONFIG.gaze.testDots, label, 'test');
    if (test.skipped) break;
    Gaze.setHeadReference(test.samples);
    const quality = testQuality(GazeCloud.evaluate, test.cloudSamples);
    log('gaze_validation', { attempt, ...quality }, label);
    let mpQuality = null;
    if (mpFit && mpFit.ok) {
      mpQuality = testQuality(Gaze.evaluate, test.samples);
      log('gaze_validation', { attempt, source: 'mediapipe', ...mpQuality }, label);
    }
    let wgQuality = null;
    if (wgFit) {
      wgQuality = testQuality(WebGazerTracker.evaluate, test.wgSamples);
      log('gaze_validation', { attempt, ...wgQuality }, label);
    }
    // The main tracker decides. If WebGazer is main but gave no data, GazeRecorder decides.
    const good = goodQuality({ gazerecorder: quality, webgazer: wgQuality || quality, mediapipe: mpQuality || quality });
    if (SHOW_GAZE || DEV) {
      await message('calibration-report', 'Calibration check (researcher view)',
        `<p class="status ${good ? 'ok' : 'bad'}">Main tracker: ${escapeHtml(mainSource())}</p>`
        + `<p class="status">${escapeHtml(qualityLine('GazeRecorder', quality))}</p>`
        + (wgQuality ? `<p class="status">${escapeHtml(qualityLine('WebGazer', wgQuality))}</p>` : '')
        + (mpQuality ? `<p class="status">${escapeHtml(qualityLine('MediaPipe', mpQuality))}</p>` : ''), 'Continue');
    }
    if (good || attempt === CONFIG.gaze.maxAttempts) break;
    await message('calibration-again', 'Once more, please',
      '<p>Let\'s follow the dot one more time.</p><ul><li>Sit back in the same place as before.</li><li>Keep your head steady.</li></ul>', 'Start');
  }
  log('calibration_end', { source: 'gazerecorder' }, label);
  return true;
}

// Calibration trains the gaze model on 13 dots, then measures its error on 5
// new test dots. If the error is high, it runs once more.
async function calibration(label) {
  if (useCloud() && await calibrationCloud(label)) return;
  render('calibration-intro', `<div class="page"><h1>Look at the dots</h1>
    <p>A dot will appear at different places on the screen.</p>
    <ul><li>Look at the <strong>centre</strong> of each dot until the next one appears.</li>
    <li>Move only your eyes. Keep your head still.</li>
    <li>Try not to blink while a dot is shrinking.</li></ul>
    <div class="actions"><button class="primary" id="go" type="button">Start</button></div></div>`);
  await step(new Promise((resolve) => { $('go').onclick = resolve; skipCurrent = resolve; }));
  const grid = CONFIG.gaze.trainDots;
  log('calibration_start', '', label);

  for (let attempt = 1; attempt <= CONFIG.gaze.maxAttempts; attempt++) {
    render('calibration', '<div class="stage" id="stage"></div>');
    const trainWg = useWebGazer() && WebGazerTracker.started;
    if (trainWg) WebGazerTracker.reset();
    const train = await runDots(grid, label, 'train');
    if (train.skipped) { log('gaze_model_skipped', { reason: 'dev_skip', attempt }, label); break; }
    const head = await calibrationDot(50, 50, label, 'head', {
      dotMs: CONFIG.gaze.headMoveMs,
      hint: 'Keep looking at the dot.<br>Now <strong>slowly</strong> move your head a little: left, right, up, down.',
    });
    if (head.skipped) { log('gaze_model_skipped', { reason: 'dev_skip', attempt }, label); break; }
    train.samples.push(...head.samples);
    if (!Gaze.ready && !trainWg) { log('gaze_model_skipped', { reason: 'tracker_unavailable', attempt }, label); break; }

    const fit = Gaze.ready ? Gaze.fit(train.samples, `${label}${attempt > 1 ? `_${attempt}` : ''}`, CONFIG.gaze)
      : { ok: false, reason: 'tracker_unavailable', points: 0 };
    log('gaze_model_fit', { attempt, ...fit }, label);
    const wgFit = trainWg ? WebGazerTracker.finishCalibration() : null;
    if (wgFit) log('gaze_model_fit', { attempt, ...wgFit }, label);
    let quality = null;
    let wgQuality = null;
    if (fit.ok || wgFit) {
      const test = await runDots(CONFIG.gaze.testDots, label, 'test');
      if (test.skipped) break;
      if (fit.ok) {
        quality = testQuality(Gaze.evaluate, test.samples);
        log('gaze_validation', { attempt, ...quality }, label);
      }
      if (wgFit) {
        wgQuality = testQuality(WebGazerTracker.evaluate, test.wgSamples);
        log('gaze_validation', { attempt, ...wgQuality }, label);
      }
    }
    const good = goodQuality({ mediapipe: quality, webgazer: wgQuality, gazerecorder: quality });
    if (SHOW_GAZE || DEV) await calibrationReport(fit, quality, good, attempt < CONFIG.gaze.maxAttempts, wgQuality);
    if (good || attempt === CONFIG.gaze.maxAttempts) break;
    await message('calibration-again', 'Once more, please',
      '<p>Let\'s do the dots one more time.</p><ul><li>Sit back in the same place as before.</li><li>Keep your head steady.</li><li>Look right at the centre of each dot.</li></ul>', 'Start');
  }
  log('calibration_end', '', label);
}

// Researcher view only: the result of the calibration check, with a map of
// the test dots (circles) and where the model put the gaze (crosses).
function calibrationReport(fit, quality, good, canRepeat, wgQuality = null) {
  const text = !fit.ok ? `Gaze model not trained (${fit.reason}: ${fit.points} usable dots).`
    : !quality || !quality.ok ? 'Gaze model trained, but the test dots gave no usable frames.'
      : `Test error: ${quality.mean_error_px} px on average (${quality.error_pct_of_width}% of screen width, about ${quality.mean_error_deg} degrees). ${good ? 'Good enough.' : canRepeat ? 'Poor: calibration will repeat once.' : 'Still poor. Check the light and the sitting position before the next calibration.'}`;
  const details = fit.ok ? `<ul class="report">
      <li>Model: ${escapeHtml(fit.kind)}, penalty ${fit.lambda}. Cross-validated error on training dots: ${fit.cv_error_px} px (${fit.cv_error_deg} degrees).</li>
      <li>Frames used: ${fit.samples}, outliers dropped: ${fit.samples_dropped}.</li>
      ${quality && quality.ok ? `<li>Accuracy (offset): ${quality.accuracy_px} px (${quality.accuracy_deg} deg). Precision (jitter): ${quality.precision_px} px (${quality.precision_deg} deg).</li>` : ''}
    </ul>` : '';
  let map = '';
  if (quality && quality.ok) {
    const W = innerWidth, H = innerHeight;
    const marks = quality.points.map((p) => `<circle cx="${p.x_px}" cy="${p.y_px}" r="${W / 90}" class="t"/>
      <line x1="${p.x_px}" y1="${p.y_px}" x2="${p.gaze_x}" y2="${p.gaze_y}" class="l"/>
      <path d="M${p.gaze_x - W / 120} ${p.gaze_y}h${W / 60}M${p.gaze_x} ${p.gaze_y - W / 120}v${W / 60}" class="g"/>`).join('');
    map = `<svg class="cal-map" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"><rect x="0" y="0" width="${W}" height="${H}" class="b"/>${marks}</svg>`;
  }
  const wgLine = wgQuality ? `<p class="status">${escapeHtml(qualityLine('WebGazer', wgQuality))} Main tracker: ${escapeHtml(mainSource())}.</p>` : '';
  return message('calibration-report', 'Calibration check (researcher view)', `<p class="status ${good ? 'ok' : 'bad'}">${escapeHtml(text)}</p>${wgLine}${details}${map}`, 'Continue');
}

// Before each passage: one dot in the middle. This corrects slow drift, for
// example when the participant slowly slides down in the chair.
// Returns false if the drift was too big to correct.
async function driftCheck(ctx) {
  const cloud = useCloud() && GazeCloud.ready;
  const wg = useWebGazer() && WebGazerTracker.ready;
  if (!cloud && !wg && !Gaze.hasModel) return true;
  render('drift', '<div class="stage" id="stage"></div>');
  const { samples, cloudSamples, wgSamples, skipped, target } = await calibrationDot(50, 50, ctx.block, 'drift',
    { settleMs: CONFIG.gaze.drift.settleMs, dotMs: CONFIG.gaze.drift.dotMs });
  if (skipped) return true;
  const maxPx = (CONFIG.gaze.drift.maxPctOfWidth / 100) * innerWidth;
  // The MediaPipe model (if any, e.g. with ?compare=1) is corrected too, and logged.
  const mp = Gaze.hasModel ? Gaze.driftCheck(samples, target, maxPx) : null;
  if (mp) log('drift_check', { source: 'mediapipe', ...mp }, ctx.block);
  const wgResult = wg ? WebGazerTracker.driftCheck(wgSamples, target, maxPx) : null;
  if (wgResult) log('drift_check', wgResult, ctx.block);
  const cloudResult = cloud ? GazeCloud.driftCheck(cloudSamples, target, maxPx) : null;
  if (cloudResult) log('drift_check', cloudResult, ctx.block);
  // The main tracker decides if the drift was too big.
  const main = mainSource();
  const result = (main === 'gazerecorder' && cloudResult) || (main === 'webgazer' && wgResult) || mp || cloudResult || wgResult;
  return !result || result.ok || result.reason === 'too_few_frames';
}

function message(name, title, body, button) {
  return step(new Promise((resolve) => {
    render(name, `<div class="page"><h1>${title}</h1>${body}
      <div class="actions"><button class="primary" id="go" type="button">${button}</button></div></div>`);
    $('go').onclick = resolve;
    skipCurrent = resolve;
  }));
}

async function baseline() {
  await message('baseline-intro', 'Rest for a moment',
    `<p>Sit quietly and look at the cross for ${DEMO ? '20 seconds' : '1 minute'}.</p>`, 'Start');
  render('baseline', '<div class="stage"><div class="cross">+</div></div>');
  log('baseline_start', '', 'baseline');
  await step(pause(CONFIG.baselineMs));
  log('baseline_end', '', 'baseline');
  await step(showProbe({ block: 'baseline', probe: 0, scheduledMs: null, askFocus: false }));
}

/* ---------- Probe ---------- */

function showProbe({ block, probe, scheduledMs, askFocus, focusQuestion = 'Just before this question, were you:' }) {
  return new Promise((resolve) => {
    const overlay = $('overlay');
    const openT = performance.now();
    log('probe_open', { probe }, block);
    overlay.innerHTML = `<div class="probe">
      <div class="section">
        <h3>How stressed do you feel right now?</h3>
        <input id="vas" class="untouched" type="range" min="0" max="100" value="50" aria-label="Stress from 0 to 100">
        <div class="ends"><span>0: not at all</span><span>100: extremely</span></div>
      </div>
      ${askFocus ? `<div class="section">
        <h3>${focusQuestion}</h3>
        <label><input type="radio" name="focus" value="focused"> Focused on the task</label>
        <label><input type="radio" name="focus" value="elsewhere"> Thinking about something else</label>
        <label><input type="radio" name="focus" value="not_sure"> Not sure</label>
      </div>` : ''}
      <button class="primary" id="probe-done" type="button" disabled>Continue</button>
    </div>`;
    overlay.hidden = false;

    const vas = $('vas');
    let touched = false;
    const refresh = () => {
      const focusOk = !askFocus || overlay.querySelector('input[name=focus]:checked');
      $('probe-done').disabled = !(touched && focusOk);
    };
    const touch = () => { touched = true; vas.classList.remove('untouched'); refresh(); };
    vas.addEventListener('pointerdown', touch);
    vas.addEventListener('keydown', touch);
    vas.addEventListener('input', touch);
    overlay.querySelectorAll('input[name=focus]').forEach((radio) => { radio.onchange = refresh; });

    // The page underneath gets its skip action back when the probe closes.
    const pageSkip = skipCurrent;
    const close = (skipped) => {
      const checked = overlay.querySelector('input[name=focus]:checked');
      const answer = {
        vas: skipped && !touched ? '' : +vas.value,
        focus: checked ? checked.value : '',
      };
      session.probes.push({
        block, probe, scheduled_ms: scheduledMs,
        open_t_ms: +openT.toFixed(1), close_t_ms: +performance.now().toFixed(1),
        ...answer,
      });
      log(skipped ? 'probe_skipped' : 'probe_close', { probe, ...answer }, block);
      overlay.hidden = true;
      overlay.innerHTML = '';
      skipCurrent = pageSkip;
      checkpoint();
      resolve();
    };
    $('probe-done').onclick = () => close(false);
    skipCurrent = () => close(true);
  });
}

/* ---------- Task block ---------- */

// Task time stops during probes, so a pop-up never costs reading time.
class TaskClock {
  constructor() { this.total = 0; this.startedAt = performance.now(); }
  now() { return this.total + (this.startedAt === null ? 0 : performance.now() - this.startedAt); }
  pause() { this.total = this.now(); this.startedAt = null; }
  resume() { this.startedAt = performance.now(); }
}

const formatTime = (ms) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

function taskBar(ctx) {
  // No score exists until the first passage has been answered.
  const scored = ctx.score !== null;
  return `<div class="task-bar ${ctx.stressed ? '' : 'quiet'}">
    <div class="timer" id="timer"></div>
    <div class="score" id="score">
      <span>Score <strong>${scored ? `${ctx.score}%` : '--'}</strong></span>
      <div class="score-track"><div class="score-fill" style="width:${scored ? ctx.score : 0}%"></div>
        <div class="score-mark" style="left:${CONFIG.score.average}%"></div></div>
      <span>Average ${CONFIG.score.average}%</span>
      ${scored ? '<strong>Below average</strong>' : ''}
    </div>
  </div>`;
}

function passageHtml(passage) {
  return `<div class="passage" id="passage"><h2>${escapeHtml(passage.title)}</h2>
    ${passage.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>`;
}

// Screen regions, so gaze on the timer and score bar can be excluded in analysis.
function logRegions(ctx, page) {
  const box = (id) => {
    const el = $(id);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  };
  log('page_regions', { page, content: box(page === 'reading' ? 'passage' : 'questions'), timer: ctx.stressed ? box('timer') : null, score: ctx.stressed ? box('score') : null }, ctx.block);
}

function readingPage(ctx, passage) {
  return new Promise((resolve) => {
    const limit = ctx.stressed ? Logic.timeLimitMs(session.calmReadPaces, passage.wordCount, CONFIG.reading) : null;
    render('reading', `<div class="task">
      ${taskBar(ctx)}
      <div class="task-body">${passageHtml(passage)}</div>
      <div class="task-foot">
        <button class="secondary distract" id="distract" type="button">I got distracted</button>
        <button class="primary" id="done" type="button">Done reading</button>
      </div>
    </div>`);
    const start = ctx.clock.now();
    ctx.page = 'reading';
    const finish = (timedOut, skipped = false) => {
      ctx.deadline = null;
      ctx.page = null;
      const readMs = Math.round(ctx.clock.now() - start);
      log('reading_end', { passage: passage.id, read_ms: readMs, timed_out: timedOut, skipped }, ctx.block);
      resolve({ readMs, limit, timedOut, skipped });
    };
    if (limit) {
      ctx.deadline = start + limit;
      ctx.onDeadline = () => finish(true);
    }
    $('done').onclick = () => finish(false);
    skipCurrent = () => finish(false, true);
    $('distract').onclick = (event) => {
      log('distraction_button', { passage: passage.id }, ctx.block);
      event.currentTarget.classList.add('logged');
    };
    log('reading_start', { passage: passage.id, words: passage.wordCount, limit_ms: limit }, ctx.block);
    logRegions(ctx, 'reading');
    ctx.updateTimer();
  });
}

function questionPage(ctx, passage, reading) {
  return new Promise((resolve) => {
    const count = passage.questions.length;
    const limit = ctx.stressed ? Logic.timeLimitMs(session.calmQuestionPaces, count, CONFIG.questions) : null;
    const orders = passage.questions.map(() => Logic.shuffle(['a', 'b', 'c', 'd']));
    const textOf = (q, option) => (option === 'a' ? q.correct : q.wrong['bcd'.indexOf(option)]);
    render('questions', `<div class="task">
      ${taskBar(ctx)}
      <div class="task-body"><div id="questions">
        ${reading.timedOut ? '<p class="time-up">Time\'s up. Your score has dropped.</p>' : ''}
        ${passage.questions.map((q, i) => `<div class="question">
          <h3>${i + 1}. ${escapeHtml(q.prompt)}</h3>
          ${orders[i].map((o) => `<label><input type="radio" name="q${i}" value="${o}"><span>${escapeHtml(textOf(q, o))}</span></label>`).join('')}
        </div>`).join('')}
      </div></div>
      <div class="task-foot">${DEV ? '<button class="secondary" id="skip" type="button">Skip questions (dev)</button>' : '<span></span>'}<button class="primary" id="submit" type="button" disabled>Submit answers</button></div>
    </div>`);
    const start = ctx.clock.now();
    ctx.page = 'questions';
    $('questions').addEventListener('change', () => {
      $('submit').disabled = document.querySelectorAll('#questions input:checked').length < count;
    });
    const finish = (timedOut, skipped = false) => {
      ctx.deadline = null;
      ctx.page = null;
      const answerMs = Math.round(ctx.clock.now() - start);
      // A skipped page has no real reading or answer time, so it must not shape Block B's limits.
      if (!ctx.stressed && !skipped && !reading.skipped) {
        session.calmReadPaces.push(reading.readMs / passage.wordCount);
        session.calmQuestionPaces.push(answerMs / count);
      }
      const outOfTime = timedOut || reading.timedOut;
      if (ctx.stressed) ctx.score = Logic.nextScore(ctx.score, outOfTime, CONFIG.score);
      passage.questions.forEach((q, i) => {
        const checked = document.querySelector(`input[name=q${i}]:checked`);
        session.answers.push({
          block: ctx.block, passage: passage.id, question: i + 1,
          chosen: checked ? checked.value : '', correct: checked ? (checked.value === 'a' ? 1 : 0) : 0,
          display_order: orders[i].join(''), timed_out: timedOut ? 1 : 0, skipped: skipped ? 1 : 0, read_ms: reading.readMs,
          answer_ms: answerMs, read_limit_ms: reading.limit, answer_limit_ms: limit,
          shown_score: ctx.stressed ? ctx.score : '',
        });
      });
      resolve({ outOfTime });
    };
    if (limit) {
      ctx.deadline = start + limit;
      ctx.onDeadline = () => finish(true);
    }
    $('submit').onclick = () => finish(false);
    if (DEV) {
      const skip = () => {
        log('questions_skipped', { passage: passage.id }, ctx.block);
        finish(false, true);
      };
      $('skip').onclick = skip;
      skipCurrent = skip;
    }
    log('questions_start', { passage: passage.id, limit_ms: limit }, ctx.block);
    logRegions(ctx, 'questions');
    ctx.updateTimer();
  });
}

async function betweenPassages(ctx, result) {
  if (ctx.stressed) {
    const line = FEEDBACK_LINES[ctx.feedbackCount++ % FEEDBACK_LINES.length];
    render('feedback', `<div class="feedback bad"><div>
      <h1>Your score: ${ctx.score}%, below average</h1>
      <p>Participant average: ${CONFIG.score.average}%</p>
      <p>${result.outOfTime ? 'You ran out of time on this passage. ' : ''}${line}</p>
    </div></div>`);
    log('feedback_shown', { score: ctx.score, message: line }, ctx.block);
  } else {
    render('feedback', '<div class="feedback"><div><p>Next passage coming up...</p></div></div>');
    log('between_passages', '', ctx.block);
  }
  await pause(CONFIG.betweenPassagesMs);
}

async function runBlock(block, passages, stressed) {
  const schedule = Logic.probeSchedule(CONFIG.blockMs, CONFIG.probesPerBlock);
  const blockEnd = deferred();
  const ctx = {
    block, stressed, clock: new TaskClock(), page: null, deadline: null, onDeadline: null,
    score: null, feedbackCount: 0,
    updateTimer() {
      const timer = $('timer');
      if (!timer || !this.deadline) return;
      const left = this.deadline - this.clock.now();
      timer.textContent = formatTime(left);
      timer.classList.toggle('low', left < 15000);
    },
  };
  let blockOver = false;
  let nextProbe = 0;
  let passageProbes = 0;
  let probeOpen = false;
  log('block_start', { schedule_ms: schedule, passages: passages.map((p) => p.id) }, block);

  const tick = setInterval(async () => {
    if (probeOpen) return;
    if (ctx.clock.now() >= CONFIG.blockMs) { blockEnd.resolve('time'); return; }
    if (nextProbe < schedule.length && ctx.clock.now() >= schedule[nextProbe] && ctx.page) {
      probeOpen = true;
      ctx.clock.pause();
      const index = nextProbe++;
      await showProbe({ block, probe: index + 1, scheduledMs: schedule[index], askFocus: true });
      ctx.clock.resume();
      probeOpen = false;
      return;
    }
    if (ctx.deadline && ctx.clock.now() >= ctx.deadline) {
      const expire = ctx.onDeadline;
      ctx.deadline = null;
      expire();
      return;
    }
    ctx.updateTimer();
  }, 100);

  const runPassages = async () => {
    let driftFails = 0;
    for (const passage of passages) {
      const driftOk = await driftCheck(ctx);
      if (blockOver) return 'ended';
      driftFails = driftOk ? 0 : driftFails + 1;
      if (driftFails >= CONFIG.gaze.drift.recalibrateAfter) {
        // The head has moved too far from where it was at calibration. The
        // block clock stops, so this time is not lost from the task.
        ctx.clock.pause();
        log('recalibration', { reason: 'drift_too_large' }, ctx.block);
        await calibration(`${ctx.block}_re`);
        ctx.clock.resume();
        driftFails = 0;
      }
      const reading = await readingPage(ctx, passage);
      const result = await questionPage(ctx, passage, reading);
      session.usedPassages.add(passage.id);
      await betweenPassages(ctx, result);
      // The block may have ended during the wait: draw nothing over the next screen.
      if (blockOver) return 'ended';
      // Stress rating after each passage (and after the feedback in Block B).
      probeOpen = true;
      ctx.clock.pause();
      render('probe-wait', '<div class="feedback"><div></div></div>');
      await showProbe({ block, probe: ++passageProbes, scheduledMs: '', askFocus: true, focusQuestion: 'While reading the last passage, were you:' });
      ctx.clock.resume();
      probeOpen = false;
      if (blockOver) return 'ended';
    }
    return 'passages_done';
  };

  try {
    const reason = await step(Promise.race([runPassages(), blockEnd.promise]));
    log('block_end', { reason, probes_shown: nextProbe + passageProbes, probes_planned: schedule.length + passages.length }, block);
    log('gaze_stats', Gaze.stats(), block);
  } finally {
    blockOver = true;
    clearInterval(tick);
    ctx.page = null;
    ctx.deadline = null;
    await checkpoint();
  }
}

// One font size for the whole session, set by the longest passage, so nothing scrolls.
function fitReadingSize() {
  const longest = window.PASSAGES.reduce((a, b) => (b.wordCount > a.wordCount ? b : a));
  const ctx = { stressed: false, score: null };
  render('measuring', `<div class="task">${taskBar(ctx)}
    <div class="task-body" id="body">${passageHtml(longest)}</div>
    <div class="task-foot"><button class="primary" type="button">Done reading</button></div></div>`);
  let size = 22;
  for (; size > 14; size--) {
    document.documentElement.style.setProperty('--read-size', `${size}px`);
    if ($('body').scrollHeight <= $('body').clientHeight) break;
  }
  session.readSize = size;
  log('reading_size', { px: size, viewport: `${innerWidth}x${innerHeight}` });
}

/* ---------- End of session ---------- */

function postSessionScreen() {
  return new Promise((resolve) => {
    render('post', `<div class="page"><h1>Almost done</h1><form id="form">
      <label class="field">How mentally demanding was the session? (0 = not at all, 100 = extremely)
        <input id="demand" type="number" min="0" max="100" required></label>
      <label class="field">Did the pop-up questions affect your reading? How?
        <textarea id="popups" rows="3"></textarea></label>
      <label class="field">Anything else you noticed?<textarea id="other" rows="3"></textarea></label>
      <div class="actions"><button class="primary" type="submit">Continue</button></div>
    </form></div>`);
    const save = () => {
      session.postSession = { demand: $('demand').value, popups: $('popups').value, other: $('other').value };
      log('post_session_saved');
      resolve();
    };
    $('form').onsubmit = (event) => { event.preventDefault(); save(); };
    skipCurrent = save;
  });
}

function debriefScreen() {
  return new Promise((resolve) => {
    const total = session.answers.length;
    const correct = session.answers.filter((a) => a.correct).length;
    render('debrief', `<div class="page"><h1>Important: about your score</h1>
      <p><strong>The score bar and the "below average" messages were not real.</strong> They were set in advance and had nothing to do with how you did. The participant average was also made up.</p>
      <p>We used them to create mild stress, because the study looks at how stress changes eye movements. They say nothing about your ability.</p>
      ${total ? `<p>Your actual result: ${correct} of ${total} questions correct.</p>` : ''}
      <p>Please ask the researcher any questions you have.</p>
      <p class="note">Placeholder: replace or extend this with the IRB-approved debrief text.</p>
      <div class="actions"><button class="primary" id="go" type="button">Finish</button></div></div>`);
    const finish = () => { log('debrief_done'); resolve(); };
    $('go').onclick = finish;
    skipCurrent = finish;
  });
}

async function saveEverything() {
  render('saving', '<div class="page"><h1>Saving...</h1><p>Please keep this window open.</p></div>');
  let error = null;
  try {
    Gaze.stop();
    GazeCloud.stop();
    WebGazerTracker.stop();
    log('gaze_stats', Gaze.stats());
    await recorder.stop();
    session.finished = true;
    log('session_end');
    const files = dataFiles();
    if (store.folder) {
      for (const [name, data] of Object.entries(files)) await store.write(name, data);
    } else {
      for (const [name, data] of Object.entries(files)) { store.download(name, data); await sleep(400); }
    }
    await recorder.saveVideo();
  } catch (failure) {
    error = failure;
    log('save_failed', String(failure));
  }
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  $('stop').hidden = true;
  render('done', `<div class="page"><h1>${error ? 'Saving failed' : 'Session complete'}</h1>
    ${error
      ? `<p class="status bad">${escapeHtml(error.message)}. Do not close this window. Tell the researcher.</p>`
      : `<p>Thank you for taking part.</p><p class="note">${store.folder ? 'Data saved to the chosen folder.' : 'Data saved to the Downloads folder.'}</p>`}
    <p class="note">Reading passages and questions: OneStopQA (Berzak, Malmaud &amp; Levy, 2020), from the OneStopEnglish corpus, CC BY-SA 4.0. Excerpted and reformatted.</p>
  </div>`);
}

/* ---------- Main flow ---------- */

$('stop').onclick = () => {
  if (window.confirm('End the session now? There is no penalty for stopping.')) {
    log('participant_stopped');
    stopSignal.reject(STOP);
  }
};

async function main() {
  $('demo-tag').hidden = !(DEMO || DEV || SHOW_GAZE);
  $('demo-tag').textContent = [DEMO && 'DEMO', DEV && 'DEV (press → to skip)', SHOW_GAZE && 'GAZE DOT'].filter(Boolean).join(' + ');
  session.usedPassages = new Set();
  await startScreen();
  const agreed = await consentScreen();
  if (!agreed) {
    render('done', '<div class="page"><h1>Thank you</h1><p>You chose not to take part. No data was recorded.</p></div>');
    return;
  }
  $('stop').hidden = false;

  try {
    await step(backgroundScreen());
    await step(cameraScreen());
    recorder.start();
    fitReadingSize();
    const pool = window.PASSAGES.filter((p) => p.wordCount <= CONFIG.maxWords);
    const { A, B } = Logic.assignPassages(pool, CONFIG.passagesPerBlock);
    session.assignment = { A: A.map((p) => p.id), B: B.map((p) => p.id) };
    await checkpoint();

    await baseline();
    await calibration('A');
    await message('block-a-intro', 'Reading: part 1',
      '<p>You will read 3 short passages. Read each one at your own pace, then answer 3 questions. You cannot go back to the passage once you continue.</p><p>After each passage, a short question asks how you feel.</p><p>If you notice your mind has wandered, press "I got distracted" and carry on.</p>',
      'Start reading');
    await runBlock('A', A, false);

    await calibration('B');
    await message('block-b-intro', 'Reading: part 2',
      '<p>3 more passages. In this part, each passage has a time limit, and your speed and accuracy are scored and compared with other participants. Try to score as high as you can.</p><p>Everything else works the same way as before.</p>',
      'Start reading');
    await runBlock('B', B, true);

    await step(postSessionScreen());
  } catch (error) {
    if (error !== STOP) {
      log('session_error', String(error && error.stack || error));
      console.error(error);
    }
  }

  $('overlay').hidden = true;
  $('stop').hidden = true;
  await debriefScreen();
  await saveEverything();
}

main();
