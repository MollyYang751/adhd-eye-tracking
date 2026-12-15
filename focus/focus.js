'use strict';

// FOCUS TIMER PROTOTYPE
// ----------------------------------------------------------------------------
// Idea (from our study): a little time pressure helped people focus.
// So: the webcam watches the eyes. When the AI thinks you are distracted,
// a short "focus sprint" starts: a countdown bar on the next few sentences.
//
// Steps:
//   1. Camera + calibration (same as the study app).
//   2. Training, part 1: read a few stories normally  -> examples of "focused".
//   3. Training, part 2: look away / daydream on purpose -> examples of "distracted".
//   4. The AI (ai.js) learns YOUR pattern and shows how good it is.
//   5. Focus session: read. If the AI sees distraction for a few seconds -> focus sprint.
//   6. Summary + download the data.
//
// Settings in the web address (join with "&"):
//   demo=1      short version for practice and for the class demo
//   mouse=1     no camera: the mouse is the fake gaze (move it off the text to "be distracted")
//   showgaze=1  red dot where the tracker thinks you look
//   nudge=0     "control" mode: the AI still detects and saves, but no sprint is shown
//   meter=0     hide the live "Focus AI" meter
// Example: .../focus/?demo=1&mouse=1

const P = new URLSearchParams(location.search);
const DEMO = P.has('demo');
const USE_MOUSE = P.has('mouse');
const SHOW_GAZE = P.has('showgaze');
const NUDGE = P.get('nudge') !== '0';
const SHOW_METER = P.get('meter') !== '0';

// ALL SETTINGS ARE HERE.
const SETTINGS = {
  version: 'focus-v1',
  // The AI looks at the last 3 seconds of eye data, once every second.
  windowMs: 3000,
  stepMs: 1000,
  // Training
  trainStories: DEMO ? 2 : 4, // part 1: stories read normally (3 sentences each)
  distractParts: [
    {
      key: 'look_away', ms: DEMO ? 12000 : 20000, title: 'Look away',
      text: 'Look <b>away from the text</b>: around the room, out of the window, or at your phone. Move your eyes and head like you do when you get distracted.',
      hint: 'Look away from the text now. A sound will play when it is over.',
    },
    {
      key: 'mind_wander', ms: DEMO ? 12000 : 20000, title: 'Daydream',
      text: 'Keep your eyes <b>on the screen</b>, but do <b>not</b> read. Think about something else (your weekend, food, a song). Let your eyes go where they want.',
      hint: 'Do not read. Think about something else. A sound will play when it is over.',
    },
  ],
  distractSentenceMs: 4000, // in part 2, the sentence changes by itself
  // Focus session
  sessionMinutes: DEMO ? 2 : 10,
  threshold: 0.6, // smoothed chance of "distracted" above this = distracted
  smoothing: 0.35, // 0-1. Higher = reacts faster, but jumpier
  triggerSeconds: DEMO ? 3 : 4, // distracted this many checks in a row -> sprint
  cooldownMs: DEMO ? 20000 : 45000, // no new sprint for this long after one
  // Focus sprint = the "mild pressure". Uses the same time limit idea as the study (stress parts).
  sprintSentences: 3,
  sprintFraction: 1.15, // time limit = 115% of your own normal reading speed (from training)
  sentenceMinMs: 2500,
  minLimitMsPerChar: 40,
  fallbackMsPerChar: 55,
  feedbackTimeoutMs: 8000, // the "was the AI right?" question closes by itself
  // Calibration (same as the study)
  calibrationDots: [[10, 12], [50, 12], [90, 12], [10, 50], [50, 50], [90, 50], [10, 88], [50, 88], [90, 88]],
  testDots: [[30, 30], [70, 30], [30, 70], [70, 70]],
  dotMs: 1800,
  dotSettleMs: 600,
  calibrationTargetPx: 150,
  calibrationMaxTries: 3,
  fontMaxPx: 56,
  fontMinPx: 28,
  lineWidthFraction: 0.9,
};

const screen = document.getElementById('screen');
const countdownEl = document.getElementById('countdown');
const meterEl = document.getElementById('meter');
const bannerEl = document.getElementById('sprint-banner');

const DATA = {
  id: `F${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
  started_at: new Date().toISOString(),
  nudge: NUDGE,
  demo: DEMO,
  mouse: USE_MOUSE,
  settings: SETTINGS,
  calibrations: [],
  windows: [], // one row per second: features + label (training) or AI score (session)
  events: [],
  sentences: [],
  answers: [],
  feedback: [],
  model: null,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const now = () => Math.round(performance.now() * 10) / 10;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const median = FocusAI.median;
const r3 = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : '');
function logEvent(name, extra = {}) { DATA.events.push({ t_ms: now(), event: name, ...extra }); }
function esc(text) { const d = document.createElement('div'); d.textContent = text; return d.innerHTML; }
function show(html) { screen.innerHTML = html; screen.scrollTop = 0; }

let stopRequested = false;
class StopSession extends Error {}
let cancelWait = null; // stops the step that is waiting now
let kick = null; // lets the AI interrupt a waiting sentence (to start a sprint)

// Wait for a key, a click, a timeout, or a "kick" from the AI.
function waitFor({ keys = [], clicks = null, timeoutMs = 0, kickable = false } = {}) {
  if (stopRequested) return Promise.reject(new StopSession());
  return new Promise((resolve, reject) => {
    let timer = null;
    const clean = () => {
      document.removeEventListener('keydown', onKey);
      screen.removeEventListener('click', onClick);
      if (timer) clearTimeout(timer);
      cancelWait = null;
      if (kickable) kick = null;
    };
    const done = (result) => { clean(); resolve({ ...result, t_ms: now() }); };
    const onKey = (e) => { if (keys.includes(e.key)) { e.preventDefault(); done({ type: 'key' }); } };
    const onClick = (e) => {
      const b = clicks && e.target.closest(clicks);
      if (b && !b.disabled) done({ type: 'click', value: b.dataset.value });
    };
    document.addEventListener('keydown', onKey);
    screen.addEventListener('click', onClick);
    if (timeoutMs > 0) timer = setTimeout(() => done({ type: 'timeout' }), timeoutMs);
    if (kickable) kick = () => done({ type: 'kick' });
    cancelWait = () => { clean(); reject(new StopSession()); };
  });
}
async function pause(ms) { if (ms >= 1) await waitFor({ timeoutMs: ms }); else if (stopRequested) throw new StopSession(); }
async function page(title, html, button = 'Next') {
  show(`<div class="page"><h1>${title}</h1>${html}<button class="btn" data-value="next">${button}</button></div>`);
  return waitFor({ clicks: '.btn' });
}
function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 660; g.gain.value = 0.15;
    o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.35);
  } catch (e) { /* no sound */ }
}

// Countdown bar at the top. Shrinks from full to empty in ms.
function startCountdown(ms) {
  countdownEl.hidden = false;
  countdownEl.classList.remove('low');
  countdownEl.style.transition = 'none';
  countdownEl.style.transform = 'scaleX(1)';
  void countdownEl.offsetWidth;
  countdownEl.style.transition = `transform ${ms}ms linear`;
  countdownEl.style.transform = 'scaleX(0)';
  const lowTimer = setTimeout(() => countdownEl.classList.add('low'), ms * 0.7);
  return () => { clearTimeout(lowTimer); countdownEl.hidden = true; };
}

// One sentence, big, on one line, in the middle (same look as the study).
function showSentence(text, hint = 'Press <kbd>Space</kbd> to go on') {
  show(`<div class="sentence-wrap"><p class="sentence" id="sentence">${esc(text)}</p></div><p class="hint">${hint}</p>`);
  const el = document.getElementById('sentence');
  let size = SETTINGS.fontMaxPx;
  el.style.fontSize = `${size}px`;
  const maxW = window.innerWidth * SETTINGS.lineWidthFraction;
  while (el.scrollWidth > maxW && size > SETTINGS.fontMinPx) { size -= 2; el.style.fontSize = `${size}px`; }
  return el;
}
function textBox() {
  const el = document.getElementById('sentence');
  if (!el) return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

// ---------------------------------------------------------------------------
// The AI loop: every second, make features from the last 3 s of eye data.
// In training it saves them with a label. In the session it asks the model.
// ---------------------------------------------------------------------------
const AI = {
  active: false,
  phase: '',
  label: '',
  since: 0, // when this phase started (the first 3 s are not used: old data in the window)
  ema: 0, // smoothed chance of "distracted"
  over: 0, // how many checks in a row were over the threshold
  cooldownUntil: 0,
  sprint: null, // the running focus sprint, or null
  sprintPending: false,
  context: {},
};
function setAI(on, phase = '', label = '') {
  AI.active = on;
  if (phase !== AI.phase) AI.since = performance.now();
  AI.phase = phase;
  AI.label = label;
  Tracker.setContext({ phase, part: '', story_id: '', sentence_n: '' });
}

function aiTick() {
  if (!AI.active || performance.now() - AI.since < SETTINGS.windowMs) return;
  const rows = Tracker.recentRows(SETTINGS.windowMs);
  const f = FocusAI.windowFeatures(rows, textBox(), { w: window.innerWidth, h: window.innerHeight });
  if (!f) return;
  const row = { t_ms: now(), phase: AI.phase, label: AI.label, ...AI.context };
  for (const k of FocusAI.KEYS) row[k] = r3(f[k]);
  if (AI.phase === 'session' && DATA.model) {
    const p = FocusAI.score(DATA.model, f);
    AI.ema = AI.ema * (1 - SETTINGS.smoothing) + p * SETTINGS.smoothing;
    row.p_distracted = r3(p);
    row.p_smooth = r3(AI.ema);
    row.in_sprint = AI.sprint ? 1 : 0;
    updateMeter();
    decide(row);
  }
  DATA.windows.push(row);
}

// Decide when to start a sprint.
function decide(row) {
  const t = performance.now();
  if (AI.sprint || AI.sprintPending || t < AI.cooldownUntil) { AI.over = 0; return; }
  AI.over = AI.ema >= SETTINGS.threshold ? AI.over + 1 : 0;
  if (AI.over < SETTINGS.triggerSeconds) return;
  AI.over = 0;
  row.detected = 1;
  logEvent('distraction_detected', { p_smooth: row.p_smooth, nudge: NUDGE ? 1 : 0 });
  if (NUDGE) {
    AI.sprintPending = true;
    if (kick) kick(); // interrupt the sentence now
  } else {
    AI.cooldownUntil = t + SETTINGS.cooldownMs; // control mode: only save it
  }
}

function updateMeter() {
  if (!SHOW_METER) return;
  meterEl.hidden = false;
  meterEl.classList.toggle('mid', AI.ema >= 0.35 && AI.ema < SETTINGS.threshold);
  meterEl.classList.toggle('high', AI.ema >= SETTINGS.threshold);
  meterEl.querySelector('.meter-fill').style.width = `${Math.round(AI.ema * 100)}%`;
  const left = Math.max(0, SESSION.endAt - performance.now());
  const m = Math.floor(left / 60000); const s = Math.floor((left % 60000) / 1000);
  meterEl.querySelector('.meter-text').textContent = `Focus AI · ${m}:${String(s).padStart(2, '0')} left`;
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
async function stepWelcome() {
  show(`<div class="page"><h1>Focus Timer <span class="note">(prototype)</span></h1>
    <p>This tool watches your eyes with the webcam while you read.
    When it thinks you are <b>distracted</b>, it starts a short <b>focus sprint</b>: a timer on the next few sentences.</p>
    <p>Why? In our study, a little time pressure helped people stay focused.</p>
    <p><b>Steps (about ${DEMO ? 5 : 15} minutes):</b></p>
    <ol class="tips">
      <li>Camera and calibration (look at dots).</li>
      <li>Teach the AI: read normally for about a minute, then look away and daydream on purpose.</li>
      <li>Focus session: read for ${SETTINGS.sessionMinutes} minutes.</li>
    </ol>
    <p class="note">The video stays on your computer. Only numbers (gaze points) are saved, and only if you download them at the end.
    ${NUDGE ? '' : '<br><b>Control mode:</b> the AI only watches and saves. No timer is shown.'}</p>
    <label>Session length (minutes)<input id="minutes" type="number" min="1" max="60" value="${SETTINGS.sessionMinutes}"></label>
    <button class="btn" data-value="start">Start</button></div>`);
  await waitFor({ clicks: '.btn' });
  const m = Number(document.getElementById('minutes').value);
  if (m >= 1 && m <= 60) SETTINGS.sessionMinutes = m;
  logEvent('welcome', { minutes: SETTINGS.sessionMinutes });
}

async function stepCamera() {
  show(`<div class="page"><h1>Camera check</h1><p>Starting the eye tracker. Please allow the camera.</p>
    <p class="note">This can take up to 30 seconds the first time.</p></div>`);
  try {
    await Tracker.start({ useMouse: USE_MOUSE, showDot: SHOW_GAZE });
  } catch (error) {
    show(`<div class="page"><h1>The eye tracker did not start</h1><p>${esc(error.message || error)}</p>
      <p>Please check the internet and the camera, then reload the page.</p></div>`);
    await new Promise(() => {}); // stays here
  }
  Tracker.setLogging(true);
  logEvent('tracker_started', Tracker.info());
  Tracker.showCamera(true);
  await page('Camera check', `<ul class="tips">
      <li>Sit about one arm away from the screen.</li>
      <li>Your face should be inside the box, and the box should be <b>green</b>.</li>
      <li>Light should be in front of you, not behind you.</li>
    </ul>`, 'My face is in the box');
  Tracker.showCamera(false);
}

async function stepCalibration(tryN = 1) {
  setAI(false, 'calibration');
  if (tryN === 1) {
    await page('Look at the dots', `<p>A dot will move around the screen. <b>Look at the middle of each dot</b> until it moves.</p>
      <p>Keep your head still. You don't need to click.</p>`, 'Start');
  }
  Tracker.resetCalibration();
  const W = window.innerWidth; const H = window.innerHeight;
  const runDot = async ([px, py], train) => {
    const x = (px / 100) * W; const y = (py / 100) * H;
    show(`<div class="dot" style="left:${x}px;top:${y}px"></div>`);
    await pause(SETTINGS.dotSettleMs);
    Tracker.startDot(x, y, { train });
    await pause(SETTINGS.dotMs - SETTINGS.dotSettleMs);
    return { target: [x, y], samples: Tracker.stopDot() };
  };
  for (const d of SETTINGS.calibrationDots) await runDot(d, true);
  const tests = [];
  for (const d of SETTINGS.testDots) tests.push(await runDot(d, false));
  const errors = tests.map((t) => {
    if (t.samples.length < 3) return NaN;
    const c = Tracker.centre(t.samples);
    return Math.hypot(c[0] - t.target[0], c[1] - t.target[1]);
  });
  const errorPx = Math.round(median(errors));
  const passed = Number.isFinite(errorPx) && errorPx <= SETTINGS.calibrationTargetPx;
  DATA.calibrations.push({ try: tryN, error_px: Number.isFinite(errorPx) ? errorPx : null, passed });
  logEvent('calibration_done', { try: tryN, error_px: errorPx, passed: passed ? 1 : 0 });
  const shown = Number.isFinite(errorPx) ? `${errorPx} pixels` : 'not measured (face not found)';
  if (passed || tryN >= SETTINGS.calibrationMaxTries) {
    await page(passed ? 'Calibration done ✓' : 'Calibration finished',
      `<p>Error: ${shown} (goal: ${SETTINGS.calibrationTargetPx} or less).</p><p>Please keep sitting the same way from now on.</p>`, 'Continue');
    return;
  }
  await page('Let\'s try again', `<p>Error: <b>${shown}</b>. The goal is <b>${SETTINGS.calibrationTargetPx} or less</b>.</p>
    <ul class="tips"><li>Light in front of you, not behind you.</li><li>Sit still, face in the middle.</li>
    <li>Look at the small black center of each dot.</li></ul>`, 'Try again');
  return stepCalibration(tryN + 1);
}

// Training part 1: read normally = "focused" examples. Also measures your reading speed.
async function trainFocused(stories) {
  await page('Teach the AI (1 of 2): read normally', `<p>Read ${stories.length} short stories, one sentence at a time, like you normally do.</p>
    <p>Press <kbd>Space</kbd> after each sentence. Please really read: the AI learns what <b>your focused eyes</b> look like.</p>`, 'Start reading');
  setAI(true, 'train_focused', 0);
  for (const story of stories) {
    for (let i = 0; i < story.sentences.length; i += 1) {
      AI.context = { story_id: story.id, sentence_n: i + 1 };
      const text = story.sentences[i];
      showSentence(text);
      const t0 = now();
      const r = await waitFor({ keys: [' '] });
      DATA.sentences.push({ phase: 'train_focused', story_id: story.id, sentence_n: i + 1, chars: text.length, ms: Math.round(r.t_ms - t0), limit_ms: '', in_time: '' });
    }
  }
  setAI(false, 'break');
}

// Training part 2: look away / daydream on purpose = "distracted" examples.
async function trainDistracted(stories) {
  const sentences = stories.flatMap((s) => s.sentences);
  let k = 0;
  for (const [n, part] of SETTINGS.distractParts.entries()) {
    await page(`Teach the AI (2 of 2): ${part.title}`, `<p>${part.text}</p>
      <p>This takes ${Math.round(part.ms / 1000)} seconds. Sentences will show and change by themselves. A sound plays at the end.</p>
      <p class="note">Part ${n + 1} of ${SETTINGS.distractParts.length}.</p>`, 'Start');
    setAI(true, `train_${part.key}`, 1);
    const end = performance.now() + part.ms;
    while (performance.now() < end) {
      AI.context = { story_id: 'distract', sentence_n: k + 1 };
      showSentence(sentences[k % sentences.length], part.hint);
      k += 1;
      await pause(Math.min(SETTINGS.distractSentenceMs, Math.max(0, end - performance.now())));
    }
    setAI(false, 'break');
    beep();
  }
}

// Train the AI and show how good it is.
async function stepTrain() {
  const rows = DATA.windows.filter((w) => w.label === 0 || w.label === 1)
    .map((w) => { const o = { label: w.label }; for (const k of FocusAI.KEYS) o[k] = w[k] === '' ? NaN : w[k]; return o; });
  const n0 = rows.filter((r) => r.label === 0).length;
  const n1 = rows.filter((r) => r.label === 1).length;
  if (n0 < 5 || n1 < 5) {
    await page('Not enough data', `<p>The AI needs more examples (focused: ${n0}, distracted: ${n1}). Let's record again.</p>`, 'Record again');
    return false;
  }
  DATA.model = FocusAI.fit(rows);
  logEvent('model_trained', { auc: DATA.model.check.auc, accuracy: DATA.model.check.accuracy, n_focused: n0, n_distracted: n1 });
  const c = DATA.model.check;
  const pct = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)}%` : '–');
  const maxW = Math.max(...DATA.model.importance.map((f) => f.weight), 1e-6);
  const bars = DATA.model.importance.map((f) => {
    const w = Math.round((f.weight / maxW) * 100);
    const dir = f.direction > 0 ? 'higher' : f.direction < 0 ? 'lower' : 'same';
    return `<div class="wrow"><span>${esc(f.label)}</span><span class="wtrack"><span class="wbar ${f.direction >= 0 ? 'pos' : 'neg'}" style="width:${w}%"></span></span><span>${Math.round(f.weight * 100)}%</span></div>
      <div class="wrow note"><span></span><span>when distracted: ${dir}</span><span></span></div>`;
  }).join('');
  const weak = !(c.auc >= 0.7);
  show(`<div class="page"><h1>Your AI model is ready</h1>
    <div class="stats">
      <div><p class="big-num">${pct(c.accuracy)}</p><p class="note">accuracy on data it did not see</p></div>
      <div><p class="big-num">${Number.isFinite(c.auc) ? c.auc.toFixed(2) : '–'}</p><p class="note">AUC (0.5 = guessing, 1 = perfect)</p></div>
      <div><p class="big-num">${n0} / ${n1}</p><p class="note">seconds focused / distracted</p></div>
    </div>
    <p class="note">Model: random forest, eye gaze features only. For comparison, logistic regression AUC:
    ${Number.isFinite(DATA.model.check_logistic.auc) ? DATA.model.check_logistic.auc.toFixed(2) : '–'}.</p>
    <p><b>What the AI learned</b> (random forest feature importance):<br>
    <span class="note">Longer bar = more important. Red = the value goes up when you are distracted. Blue = it goes down.</span></p>
    <div class="weights">${bars}</div>
    ${weak ? '<p class="warn-box">The model is weak (AUC under 0.7). You can record the training again: look away more clearly, and read more carefully.</p>' : ''}
    <div class="row"><button class="btn" data-value="go">Start focus session</button>
    <button class="btn secondary" data-value="again">Record training again</button></div></div>`);
  const r = await waitFor({ clicks: '.btn' });
  return r.value === 'go';
}

// Time limit for one sentence in a sprint: 115% of YOUR normal speed (like the study's stress parts).
function sprintLimit(chars) {
  const speeds = DATA.sentences.filter((s) => s.phase === 'train_focused' && s.ms > 0).map((s) => s.ms / s.chars).filter((v) => v >= 20);
  const msPerChar = speeds.length ? Math.max(median(speeds), SETTINGS.minLimitMsPerChar) : SETTINGS.fallbackMsPerChar;
  return Math.max(SETTINGS.sentenceMinMs, Math.round(SETTINGS.sprintFraction * msPerChar * chars));
}

function startSprint() {
  AI.sprintPending = false;
  AI.sprint = { total: SETTINGS.sprintSentences, left: SETTINGS.sprintSentences, inTime: 0, started: now(), p_smooth: r3(AI.ema) };
  bannerEl.textContent = `⏱ Focus sprint! Read the next ${SETTINGS.sprintSentences} sentences before the bar runs out.`;
  bannerEl.hidden = false;
  logEvent('sprint_start', { p_smooth: AI.sprint.p_smooth });
}

async function endSprint() {
  const s = AI.sprint;
  bannerEl.hidden = true;
  setAI(false, 'sprint_feedback');
  logEvent('sprint_end', { in_time: s.inTime, total: s.total });
  show(`<div class="sentence-wrap"><p class="sentence big-msg">Sprint done: ${s.inTime} of ${s.total} in time. ${s.inTime === s.total ? 'Great focus! 🎉' : 'Nice try, keep going!'}</p></div>`);
  await pause(1800);
  // Quick check: was the AI right? (This gives real labels to test the AI later.)
  show(`<div class="feedback-q"><h2>Quick question</h2><p class="big-msg">Just before the timer started, were you distracted?</p>
    <div class="row"><button class="btn" data-value="yes">Yes</button><button class="btn" data-value="no">No</button>
    <button class="btn secondary" data-value="unsure">Not sure</button></div><p class="note">This closes by itself.</p></div>`);
  const r = await waitFor({ clicks: '.btn', timeoutMs: SETTINGS.feedbackTimeoutMs });
  DATA.feedback.push({ t_ms: now(), sprint_started_ms: s.started, p_smooth: s.p_smooth, answer: r.value || 'no_answer', in_time: s.inTime, total: s.total });
  AI.sprint = null;
  AI.cooldownUntil = performance.now() + SETTINGS.cooldownMs;
  AI.ema = 0;
}

const SESSION = { endAt: 0 };

async function stepSession(stories) {
  await page('Focus session', `<p>Now read for <b>${SETTINGS.sessionMinutes} minutes</b>. After each story there is one question.</p>
    ${NUDGE ? `<p>If the AI thinks you are distracted, a <b>focus sprint</b> starts: a yellow note at the top and a timer bar on the next ${SETTINGS.sprintSentences} sentences. Just try to read them in time.</p>` : '<p>The AI only watches in this mode.</p>'}
    <p class="note">The small meter in the top-left corner shows what the AI thinks right now (green = focused, red = distracted).</p>`, 'Start');
  SESSION.endAt = performance.now() + SETTINGS.sessionMinutes * 60000;
  AI.ema = 0; AI.over = 0; AI.cooldownUntil = performance.now() + SETTINGS.windowMs;
  logEvent('session_start', { minutes: SETTINGS.sessionMinutes, nudge: NUDGE ? 1 : 0 });
  let si = 0;
  while (performance.now() < SESSION.endAt && si < stories.length) {
    const story = stories[si]; si += 1;
    for (let i = 0; i < story.sentences.length; i += 1) {
      AI.context = { story_id: story.id, sentence_n: i + 1 };
      setAI(true, 'session', '');
      const text = story.sentences[i];
      showSentence(text);
      const t0 = now();
      let stopBar = null; let barStart = 0; let limit = 0; let inSprint = false; let r;
      for (;;) {
        if (AI.sprintPending) startSprint();
        if (AI.sprint && !stopBar) { limit = sprintLimit(text.length); stopBar = startCountdown(limit); barStart = now(); inSprint = true; }
        const timeout = stopBar ? Math.max(1, limit - (now() - barStart)) : 0;
        r = await waitFor({ keys: [' '], timeoutMs: timeout, kickable: !AI.sprint });
        if (r.type !== 'kick') break;
      }
      if (stopBar) stopBar();
      const inTime = inSprint ? (r.type === 'key' ? 1 : 0) : '';
      DATA.sentences.push({ phase: 'session', story_id: story.id, sentence_n: i + 1, chars: text.length, ms: Math.round(r.t_ms - t0), limit_ms: inSprint ? limit : '', bar_ms: inSprint ? Math.round(r.t_ms - barStart) : '', in_time: inTime });
      if (inSprint && AI.sprint) {
        AI.sprint.left -= 1;
        AI.sprint.inTime += inTime;
        if (r.type === 'timeout') { show('<div class="sentence-wrap"><p class="fb fb-bad">Time!</p></div>'); await pause(700); }
        if (AI.sprint.left <= 0) await endSprint();
      }
    }
    // Question (not timed, AI paused)
    setAI(false, 'question');
    const opts = shuffle(story.options.map((text, idx) => ({ text, idx })));
    show(`<div class="question"><h2>What happens next?</h2><div class="options">${opts.map((o) => `<button class="option" data-value="${o.idx}">${esc(o.text)}</button>`).join('')}</div></div>`);
    const t0 = now();
    const r = await waitFor({ clicks: '.option' });
    DATA.answers.push({ story_id: story.id, correct: Number(r.value) === story.answer ? 1 : 0, ms: Math.round(r.t_ms - t0), during_sprint: AI.sprint ? 1 : 0 });
  }
  setAI(false, 'end');
  bannerEl.hidden = true;
  countdownEl.hidden = true;
  logEvent('session_end', {});
}

// ---------------------------------------------------------------------------
// Summary and files
// ---------------------------------------------------------------------------
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : (v ?? ''));
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}
function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function saveAll() {
  const id = DATA.id;
  DATA.ended_at = new Date().toISOString();
  const { windows, ...rest } = DATA;
  download(`${id}_focus_windows.csv`, toCsv(DATA.windows));
  download(`${id}_focus_sentences.csv`, toCsv(DATA.sentences));
  download(`${id}_focus_answers.csv`, toCsv(DATA.answers));
  download(`${id}_focus_feedback.csv`, toCsv(DATA.feedback));
  download(`${id}_focus_events.csv`, toCsv(DATA.events));
  download(`${id}_focus_gaze.csv`, Tracker.csv());
  download(`${id}_focus_session.json`, JSON.stringify(rest, null, 2), 'application/json');
}

function drawTimeline(canvas) {
  const rows = DATA.windows.filter((w) => w.phase === 'session' && w.p_smooth !== '');
  const ctx = canvas.getContext('2d');
  const W = canvas.width = canvas.clientWidth * 2; const H = canvas.height = canvas.clientHeight * 2;
  ctx.clearRect(0, 0, W, H);
  if (rows.length < 2) return;
  const t0 = rows[0].t_ms; const t1 = rows[rows.length - 1].t_ms;
  const X = (t) => ((t - t0) / Math.max(1, t1 - t0)) * (W - 20) + 10;
  const Y = (p) => H - 10 - p * (H - 20);
  // sprints (yellow areas)
  ctx.fillStyle = 'rgba(224,161,0,0.25)';
  let start = null;
  rows.forEach((r) => {
    if (r.in_sprint && start === null) start = r.t_ms;
    if (!r.in_sprint && start !== null) { ctx.fillRect(X(start), 0, X(r.t_ms) - X(start), H); start = null; }
  });
  if (start !== null) ctx.fillRect(X(start), 0, X(t1) - X(start), H);
  // threshold
  ctx.strokeStyle = '#b3261e'; ctx.setLineDash([8, 8]); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(10, Y(SETTINGS.threshold)); ctx.lineTo(W - 10, Y(SETTINGS.threshold)); ctx.stroke();
  ctx.setLineDash([]);
  // AI score
  ctx.strokeStyle = '#2458a6'; ctx.lineWidth = 3;
  ctx.beginPath();
  // A gap of more than 3 s (question pages, the AI was paused) = a break in the line.
  rows.forEach((r, i) => (i && r.t_ms - rows[i - 1].t_ms < 3000 ? ctx.lineTo(X(r.t_ms), Y(r.p_smooth)) : ctx.moveTo(X(r.t_ms), Y(r.p_smooth))));
  ctx.stroke();
}

async function stepSummary() {
  const s = DATA.windows.filter((w) => w.phase === 'session' && w.p_smooth !== '');
  const distractedPct = s.length ? Math.round((s.filter((w) => w.p_smooth >= SETTINGS.threshold).length / s.length) * 100) : 0;
  const sprints = DATA.events.filter((e) => e.event === 'sprint_start').length;
  const detected = DATA.events.filter((e) => e.event === 'distraction_detected').length;
  const correct = DATA.answers.filter((a) => a.correct).length;
  const fb = DATA.feedback;
  const yes = fb.filter((f) => f.answer === 'yes').length;
  const no = fb.filter((f) => f.answer === 'no').length;
  show(`<div class="page"><h1>Session done</h1>
    <div class="stats">
      <div><p class="big-num">${100 - distractedPct}%</p><p class="note">of the time the AI saw you focused</p></div>
      <div><p class="big-num">${NUDGE ? sprints : detected}</p><p class="note">${NUDGE ? 'focus sprints' : 'distractions detected (no timer: control mode)'}</p></div>
      <div><p class="big-num">${correct}/${DATA.answers.length}</p><p class="note">questions correct</p></div>
      ${NUDGE ? `<div><p class="big-num">${yes}/${yes + no}</p><p class="note">times you said "yes, I was distracted"</p></div>` : ''}
    </div>
    <canvas class="timeline" id="tl"></canvas>
    <p class="legend">Blue line = AI's chance of "distracted" (smoothed). Red dashes = threshold. Yellow = focus sprint.</p>
    <p>Download your data to analyze it (see <code>focus/GUIDE.md</code>). Nothing was sent anywhere.</p>
    <button class="btn" data-value="save">Download data</button></div>`);
  drawTimeline(document.getElementById('tl'));
  for (;;) { await waitFor({ clicks: '.btn' }); saveAll(); }
}

// ---------------------------------------------------------------------------
async function main() {
  setInterval(aiTick, SETTINGS.stepMs);
  const stopButton = document.getElementById('stop');
  stopButton.addEventListener('click', () => { stopRequested = true; if (cancelWait) cancelWait(); });
  const all = shuffle(typeof HARD_STORIES !== 'undefined' ? HARD_STORIES : STORIES);
  const trainStories = all.slice(0, SETTINGS.trainStories);
  const sessionStories = all.slice(SETTINGS.trainStories);
  try {
    await stepWelcome();
    await stepCamera();
    if (!USE_MOUSE) await stepCalibration(); // mouse mode = test mode, no calibration needed
    stopButton.hidden = false;
    for (;;) {
      await trainFocused(trainStories);
      await trainDistracted(trainStories);
      if (await stepTrain()) break;
      DATA.windows = DATA.windows.filter((w) => w.label !== 0 && w.label !== 1); // start the training data again
      DATA.sentences = [];
    }
    await stepSession(sessionStories);
  } catch (e) {
    if (!(e instanceof StopSession)) { console.error(e); logEvent('error', { message: String(e.message || e) }); }
    logEvent('stopped_early', {});
  }
  stopRequested = false;
  stopButton.hidden = true;
  setAI(false, 'end');
  bannerEl.hidden = true;
  countdownEl.hidden = true;
  meterEl.hidden = true;
  Tracker.stop();
  await stepSummary();
}

if (typeof window !== 'undefined') window.FOCUS = { DATA, SETTINGS, AI };
main();
