'use strict';

// THE STUDY, STEP BY STEP.
// main() at the bottom runs every step in order. Each step is one small function.
//
//   Welcome + consent -> About you -> Camera check -> Calibration
//   -> Stress rating (start) -> Practice
//   -> Part 1 calm (A1) -> Part 2 stress (B1) -> Part 3 calm (A2)
//   -> [calibration again] -> Part 4 stress (B2) -> Part 5 calm (A3)
//   (a stress rating after each part, a short break between parts)
//   -> Last questions -> Debrief -> Send / save data
//
// Calm and stress parts use the same kind of stories. The only difference is the
// stress: monitoring warning, time limit, answer feedback, block messages (see config.js).

const SHOW_GAZE = URL_PARAMS.has('showgaze');
const USE_MOUSE = URL_PARAMS.has('mouse');
const SKIP = URL_PARAMS.has('skip');

const screen = document.getElementById('screen');
const topbar = document.getElementById('topbar');

// Everything we save, apart from the gaze rows (those are in tracker.js).
const DATA = {
  version: CONFIG.version,
  started_at: new Date().toISOString(),
  url: location.href,
  screen: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
  participant: {},
  ratings: [], // stress 0-100
  distraction: [], // distraction 0-100, after each part
  calibrations: [],
  drift: [],
  sentences: [], // one row per sentence screen
  words: [], // one row per word: where it was on the screen (pixels)
  answers: [], // one row per question
  math: [],
  blocks: [], // stress part block results and which message was shown
  events: [],
  end_questions: {},
  config: CONFIG,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
const now = () => Math.round(performance.now() * 10) / 10;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function logEvent(name, extra = {}) { DATA.events.push({ t_ms: now(), event: name, ...extra }); }
function esc(text) { const d = document.createElement('div'); d.textContent = text; return d.innerHTML; }

// "End session" can be pressed at any time. It stops the steps and saves.
let stopRequested = false;
let wakeUp = null; // the step that is waiting now
class StopSession extends Error {}
function checkStop() { if (stopRequested) throw new StopSession(); }

// Wait until one of the given things happens. Returns what happened.
//   keys: e.g. [' '] for the space bar; clicks: CSS selector of buttons; timeoutMs.
function waitFor({ keys = [], clicks = null, timeoutMs = 0 } = {}) {
  checkStop();
  return new Promise((resolve, reject) => {
    let timer = null;
    const done = (result) => {
      document.removeEventListener('keydown', onKey);
      screen.removeEventListener('click', onClick);
      if (timer) clearTimeout(timer);
      wakeUp = null;
      resolve({ ...result, t_ms: now() });
    };
    const onKey = (e) => {
      if (keys.includes(e.key)) { e.preventDefault(); done({ type: 'key', key: e.key }); }
    };
    const onClick = (e) => {
      const b = clicks && e.target.closest(clicks);
      if (b && !b.disabled) done({ type: 'click', value: b.dataset.value, el: b });
      if (e.target.closest('.skip-btn')) done({ type: 'skip' });
    };
    document.addEventListener('keydown', onKey);
    screen.addEventListener('click', onClick);
    if (timeoutMs > 0) timer = setTimeout(() => done({ type: 'timeout' }), timeoutMs);
    wakeUp = () => {
      document.removeEventListener('keydown', onKey);
      screen.removeEventListener('click', onClick);
      if (timer) clearTimeout(timer);
      reject(new StopSession());
    };
  });
}
// A pause that "End session" can stop.
async function pause(ms) {
  checkStop();
  await Promise.race([wait(ms), new Promise((_, rej) => { wakeUp = () => rej(new StopSession()); })]);
  wakeUp = null;
}

const skipButton = () => (SKIP ? '<button class="skip-btn" type="button">Skip (test only)</button>' : '');
function show(html) { screen.innerHTML = html + skipButton(); screen.scrollTop = 0; }

// Simple page with a title, text and one button.
async function page(title, html, button = 'Next') {
  show(`<div class="page"><h1>${title}</h1>${html}<button class="btn" data-value="next">${button}</button></div>`);
  return waitFor({ clicks: '.btn', keys: [] });
}

// Monitoring notice before each stress part (Almazrouei et al., 2022): alone on the screen,
// big and red, and the button only works after monitoringNoticeMs, so nobody can skip it.
async function stepMonitoringNotice(part) {
  Tracker.setContext({ phase: 'monitoring_notice', part: part.code, story_id: '', sentence_n: '' });
  setTopbar({ visible: false });
  show(`<div class="monitor-notice"><div class="monitor-icon" aria-hidden="true">!</div>
    <h1>Your performance in ${part.label} is being<br>monitored and recorded.</h1>
    <ul class="monitor-list">
      <li>Your behavior will be <b>monitored by the researcher</b>.</li>
      <li>Your responses will be <b>recorded</b>.</li>
      <li>Your speed and your answers will be <b>checked</b>.</li>
    </ul>
    <button class="btn" id="notice-ok" disabled>I understand</button></div>`);
  const ok = document.getElementById('notice-ok');
  await pause(CONFIG.stress.monitoringNoticeMs);
  ok.disabled = false;
  await waitFor({ clicks: '#notice-ok' });
  logEvent('monitoring_notice', { part: part.code });
}

// The thin bar at the top. Same place in calm and stress parts, so the screen looks the same.
function setTopbar({ left = '', right = '', visible = true } = {}) {
  topbar.hidden = !visible;
  topbar.querySelector('.tb-left').textContent = left;
  topbar.querySelector('.tb-right').innerHTML = right;
}
// Countdown bar (stress parts). It shrinks from full to empty in ms milliseconds.
const countdownEl = document.getElementById('countdown');
function startCountdown(ms) {
  countdownEl.hidden = false;
  countdownEl.style.transition = 'none';
  countdownEl.style.transform = 'scaleX(1)';
  countdownEl.classList.remove('low');
  void countdownEl.offsetWidth; // restart the animation
  countdownEl.style.transition = `transform ${ms}ms linear`;
  countdownEl.style.transform = 'scaleX(0)';
  const lowTimer = setTimeout(() => countdownEl.classList.add('low'), Math.max(ms * 0.6, ms - 2000));
  const tickTimers = [];
  if (CONFIG.stress.sounds) for (let t = ms - 2000; t < ms; t += 500) if (t > 0) tickTimers.push(setTimeout(() => Sound.tick(), t));
  return () => { clearTimeout(lowTimer); tickTimers.forEach(clearTimeout); countdownEl.hidden = true; };
}

// Sounds made in the browser (no sound files needed).
const Sound = (function () {
  let ctx = null;
  function beep(freq, ms, type = 'square', volume = 0.08) {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type; o.frequency.value = freq; g.gain.value = volume;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + ms / 1000);
    } catch (e) { /* no sound */ }
  }
  return { buzz: () => beep(140, 300), tick: () => beep(1000, 25, 'sine', 0.05) };
})();

// Mix the order of a list (Fisher-Yates), with a seed so it can be repeated.
function seededRandom(seedText) {
  let h = 2166136261;
  for (const ch of String(seedText)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const median = (v) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return NaN; const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------
// If an earlier session on this computer did not finish, offer its data first.
async function stepRecover() {
  const left = await Backup.unfinished();
  for (const r of left) {
    const when = new Date(r.started_at).toLocaleString();
    show(`<div class="page"><h1>Unfinished session found</h1>
      <p class="warn-box">The session of <b>${esc(r.id)}</b> (started ${esc(when)}) did not finish. Its data is still saved on this computer.</p>
      <p>Please send it to the researcher, or download it.</p>
      <div class="row"><button class="btn" id="rec-send">Send to the researcher</button>
      <button class="btn secondary" id="rec-dl">Download the files</button>
      <button class="btn secondary" id="rec-skip">Skip</button></div>
      <p id="rec-msg" class="note"></p></div>`);
    const msg = document.getElementById('rec-msg');
    for (;;) {
      const c = await waitFor({ clicks: '#rec-send, #rec-dl, #rec-skip' });
      const id = c.el ? c.el.id : 'rec-skip';
      if (id === 'rec-skip') break;
      if (id === 'rec-dl') { await saveAll(r.files); Backup.remove(Backup.keyOf(r)); msg.textContent = 'Downloaded ✓ (check the Downloads folder). Click Skip to continue.'; continue; }
      msg.textContent = 'Sending...';
      const ok = await sendToDrive(r.files, `${r.id}_unfinished`);
      if (ok) { Backup.remove(Backup.keyOf(r)); msg.textContent = 'Sent ✓  Click Skip to continue.'; } else { msg.textContent = 'Could not send. Please download the files instead.'; }
    }
  }
}

async function stepWelcome() {
  await stepRecover();
  await page('Reading study', `
    <p>Thank you for helping with our class project.</p>
    <p>You will read short stories, one sentence at a time. After each story, you answer one question.</p>
    <p>The webcam follows where your eyes look on the screen. <b>The video is not saved and does not leave this computer.</b>
       We only save numbers: where you looked, how open your eyes were, and your answers.
       At the end, these numbers are sent to the researcher. A copy is also kept on this computer.</p>
    <p>It takes about 30 to 35 minutes. You can stop at any time with the <b>End session</b> button.</p>
    <p class="note">Consent text: replace this paragraph with your class consent text.</p>`, 'I agree, start');
}

// Participant ID, made automatically: P + 4 random letters/numbers, e.g. P7K3Q (D7K3Q in demo mode,
// so test data is easy to spot). Letters that look alike (0/O, 1/I/L) are not used.
// The researcher can still choose an ID with the address: ?id=P05
function makeParticipantId() {
  const fromUrl = (URL_PARAMS.get('id') || '').trim().replace(/[^\w-]/g, '');
  if (fromUrl) return fromUrl;
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const r = new Uint32Array(4);
  crypto.getRandomValues(r);
  return (DEMO ? 'D' : 'P') + [...r].map((x) => letters[x % letters.length]).join('');
}

async function stepAboutYou() {
  const pid = makeParticipantId();
  show(`<div class="page"><h1>About you</h1>
    <p>Your participant ID: <b id="pid">${esc(pid)}</b> <span class="note">(made automatically, nothing to do)</span></p>
    <p>Do you have ADHD?</p>
    <div class="choices" id="adhd">
      <button data-value="diagnosed" class="choice">Yes, diagnosed</button>
      <button data-value="not_diagnosed" class="choice">I think so, not diagnosed</button>
      <button data-value="no" class="choice">No</button></div>
    <p>Are you wearing glasses now?</p>
    <div class="choices" id="glasses">
      <button data-value="yes" class="choice">Yes</button>
      <button data-value="no" class="choice">No</button></div>
    <p class="error" id="err"></p>
    <button class="btn" id="go">Next</button></div>`);
  const picked = {};
  screen.querySelectorAll('.choices').forEach((group) => group.addEventListener('click', (e) => {
    const b = e.target.closest('.choice'); if (!b) return;
    group.querySelectorAll('.choice').forEach((x) => x.classList.toggle('selected', x === b));
    picked[group.id] = b.dataset.value;
  }));
  for (;;) {
    const r = await waitFor({ clicks: '#go' });
    if (r.type === 'skip' || (picked.adhd && picked.glasses)) {
      DATA.participant = { id: pid, id_source: URL_PARAMS.get('id') ? 'address' : 'automatic', adhd: picked.adhd || '', glasses: picked.glasses || '' };
      return;
    }
    document.getElementById('err').textContent = 'Please answer both questions.';
  }
}

async function stepCamera() {
  show(`<div class="page"><h1>Camera check</h1><p>Starting the eye tracker. Please allow the camera.</p>
    <p class="note">This can take up to 30 seconds the first time.</p></div>`);
  try {
    await Tracker.start({ useMouse: USE_MOUSE, showDot: SHOW_GAZE });
  } catch (error) {
    logEvent('tracker_failed', { error: String(error.message || error) });
    show(`<div class="page"><h1>The eye tracker did not start</h1><p>${esc(error.message || error)}</p>
      <p>Please check the internet and the camera, then reload the page.</p></div>`);
    await waitFor({}); // stays here
  }
  Tracker.setLogging(true);
  logEvent('tracker_started', Tracker.info());
  Tracker.showCamera(true);
  await page('Camera check', `
    <ul class="tips">
      <li>Sit about one arm away from the screen.</li>
      <li>Your face should be inside the box, and the box should be <b>green</b>.</li>
      <li>Light should be in front of you, not behind you.</li>
      <li>Try to keep your head still from now on.</li>
    </ul>`, 'My face is in the box');
  Tracker.showCamera(false);
}

// Calibration: look at dots. The tracker learns from the 9 dots, then 4 test
// dots measure how far off it is (in pixels).
async function stepCalibration(name, tryN = 1) {
  Tracker.setContext({ phase: `calibration_${name}`, part: '', story_id: '', sentence_n: '' });
  setTopbar({ visible: false });
  if (tryN === 1) {
    await page('Look at the dots', `<p>A dot will move around the screen. <b>Look at the middle of each dot</b> until it moves.</p>
      <p>Keep your head still. You don't need to click.</p>`, 'Start');
  }
  Tracker.resetCalibration();
  const W = window.innerWidth; const H = window.innerHeight;
  const runDot = async ([px, py], train) => {
    const x = (px / 100) * W; const y = (py / 100) * H;
    show(`<div class="dot" style="left:${x}px;top:${y}px"></div>`);
    await pause(CONFIG.dotSettleMs);
    Tracker.startDot(x, y, { train });
    await pause(CONFIG.dotMs - CONFIG.dotSettleMs);
    return { target: [x, y], samples: Tracker.stopDot() };
  };
  for (const d of CONFIG.calibrationDots) await runDot(d, true);
  const tests = [];
  for (const d of CONFIG.testDots) tests.push(await runDot(d, false));
  const errors = tests.map((t) => {
    if (t.samples.length < 3) return NaN;
    const c = Tracker.centre(t.samples);
    return Math.hypot(c[0] - t.target[0], c[1] - t.target[1]);
  });
  const errorPx = Math.round(median(errors));
  const target = CONFIG.calibrationTargetPx;
  const passed = Number.isFinite(errorPx) && errorPx <= target;
  const lastTry = tryN >= CONFIG.calibrationMaxTries;
  const result = {
    name, try: tryN, t_ms: now(), error_px: Number.isFinite(errorPx) ? errorPx : null, target_px: target,
    passed: passed ? 1 : 0, errors_px: errors.map(Math.round), points: tests.map((t) => t.samples.length),
  };
  DATA.calibrations.push(result);
  logEvent('calibration_done', result);
  const shown = Number.isFinite(errorPx) ? `${errorPx} pixels` : 'not measured (face not found)';
  if (passed) {
    DATA[`calibration_${name}_passed`] = true;
    await page('Calibration done ✓', `<p class="status ok"><b>Good!</b> Error: ${shown} (goal: ${target} or less).</p>
      <p>Please keep sitting the same way from now on.</p>`, 'Continue');
    return;
  }
  if (lastTry) {
    // Do not get stuck: continue, but save that the goal was not reached.
    DATA[`calibration_${name}_passed`] = false;
    logEvent('calibration_not_passed', { name, tries: tryN, error_px: result.error_px });
    await page('Calibration finished', `<p>Error: ${shown}. The goal was ${target} or less.</p>
      <p>That is OK. We will continue now.</p>`, 'Continue');
    return;
  }
  await page('Let\'s try again', `<p class="status bad">Error: <b>${shown}</b>. The goal is <b>${target} or less</b>.</p>
    <p>Tips that help most:</p>
    <ul class="tips">
      <li>Put a light <b>in front of you</b>, not behind you (no window behind you).</li>
      <li>Sit still. Rest your elbows on the desk.</li>
      <li>Keep your face in the middle of the screen, about one arm away.</li>
      <li>Look at the <b>small black center</b> of each dot until it moves.</li>
    </ul>
    <p class="note">Try ${tryN + 1} of ${CONFIG.calibrationMaxTries}.</p>`, 'Try again');
  return stepCalibration(name, tryN + 1);
}

// One 0-100% slider (VAS) on its own page. Returns the answer (null if not touched).
async function vasPage(phase, question, lowText, highText) {
  Tracker.setContext({ phase, part: '', story_id: '', sentence_n: '' });
  setTopbar({ visible: false });
  show(`<div class="page"><h1>${question}</h1>
    <input type="range" id="vas" class="vas untouched" min="0" max="100" step="1" value="50">
    <div class="scale-labels"><span>${lowText}</span><span>${highText}</span></div>
    <p class="note">Click on the line to answer.</p>
    <button class="btn" id="vas-next" disabled>Next</button></div>`);
  const vas = document.getElementById('vas');
  const next = document.getElementById('vas-next');
  vas.addEventListener('input', () => { vas.classList.remove('untouched'); next.disabled = false; });
  const r = await waitFor({ clicks: '#vas-next' });
  const touched = !vas.classList.contains('untouched');
  return { value: touched ? Number(vas.value) : null, t_ms: r.t_ms };
}

// Stress rating 0-100% (VAS), like Almazrouei et al. (2022).
// 'start' asks about now; after a part it asks "looking back" about that part, like the paper.
// After a part, a second page asks how distracted the person was (self-report of distraction).
async function stepStressRating(when, partName = '') {
  const question = partName
    ? `Looking back, how stressed did you feel while reading the stories in ${partName}?`
    : 'How stressed do you feel right now?';
  const r = await vasPage(`rating_${when}`, question, '0% = not stressed at all', '100% = extremely stressed');
  DATA.ratings.push({ when, stress: r.value, scale: '0-100', question, t_ms: r.t_ms });
  if (partName && CONFIG.distractionRating) {
    const dq = `Looking back, how distracted were you while reading the stories in ${partName}?`;
    const d = await vasPage(`distraction_${when}`, dq,
      '0% = fully focused on the stories', '100% = my mind was on other things all the time');
    DATA.distraction.push({ when, distraction: d.value, scale: '0-100', question: dq, t_ms: d.t_ms });
  }
}

// Place the sentence on one line, as big as possible.
function fitSentence(el) {
  let size = CONFIG.fontMaxPx;
  el.style.fontSize = `${size}px`;
  const maxW = window.innerWidth * CONFIG.lineWidthFraction;
  while (el.scrollWidth > maxW && size > CONFIG.fontMinPx) { size -= 2; el.style.fontSize = `${size}px`; }
  return size;
}

// One drift dot in the middle of the screen before each story.
async function driftCheck(part, story) {
  const x = window.innerWidth / 2; const y = window.innerHeight / 2;
  show(`<div class="dot" style="left:${x}px;top:${y}px"></div>`);
  Tracker.setContext({ phase: 'drift', part, story_id: story.id, sentence_n: '' });
  await pause(500);
  Tracker.startDot(x, y);
  await pause(CONFIG.driftDotMs - 500);
  const result = Tracker.applyDrift(Tracker.stopDot(), [x, y], CONFIG.driftMaxPx);
  DATA.drift.push({ part, story_id: story.id, t_ms: now(), ...result });
}

// Fake score: never above fakeScoreMax, so the person always looks below average.
function fakeScoreText(partAnswers, part) {
  const avg = CONFIG.stress.averageScore;
  let shown = null;
  if (partAnswers.length) {
    const real = (100 * partAnswers.filter((a) => a.correct).length) / partAnswers.length;
    const slow = partAnswers.filter((a) => a.timed_out).length + DATA.sentences.filter((s) => s.part === part && s.timed_out).length;
    shown = Math.round(Math.max(31, Math.min(real, CONFIG.stress.fakeScoreMax) - 3 * slow));
  }
  // Same score bar as the old version: red fill = you, black mark = average.
  return `<span class="score">Your score <strong>${shown === null ? '--' : `${shown}%`}</strong>
    <span class="score-track"><span class="score-fill" style="width:${shown || 0}%;display:block"></span>
    <span class="score-mark" style="left:${avg}%"></span></span>Average ${avg}%</span>`;
}

// Time limits for the stress parts, from this person's own speed in the calm parts before.
function partBLimits() {
  const s = CONFIG.stress;
  // Sentences faster than minMsPerChar were not really read (Space pressed by mistake), so they are left out.
  const a = DATA.sentences.filter((x) => x.part.startsWith('A') && !x.skipped && x.duration_ms / x.chars >= s.minMsPerChar);
  const q = DATA.answers.filter((x) => x.part.startsWith('A') && !x.skipped);
  const msPerChar = median(a.map((x) => x.duration_ms / x.chars));
  const qMs = median(q.map((x) => x.rt_ms));
  return {
    // Never faster than normal adult reading (minLimitMsPerChar), even if the calm parts were rushed.
    msPerChar: Math.max(s.minLimitMsPerChar, Number.isFinite(msPerChar) ? msPerChar : s.fallbackMsPerChar),
    own_msPerChar: Number.isFinite(msPerChar) ? msPerChar : null,
    questionMs: Math.max(s.questionMinMs, s.countdownFraction * (Number.isFinite(qMs) ? qMs : s.fallbackQuestionMs)),
  };
}

// One part: a list of stories. part = 'practice', 'A1'..'A3' (calm) or 'B1', 'B2' (stress).
async function runPart(part, stories, label = 'Practice') {
  const stressed = part.startsWith('B');
  const limits = stressed && CONFIG.stress.countdown ? partBLimits() : null;
  if (limits) logEvent('part_B_limits', limits);
  const partAnswers = [];
  const rightText = () => (stressed && CONFIG.stress.fakeScore ? fakeScoreText(partAnswers, part) : '');
  logEvent('part_start', { part });

  for (let i = 0; i < stories.length; i++) {
    const story = stories[i];
    setTopbar({ left: `${label} · Story ${i + 1} of ${stories.length}`, right: rightText() });
    await driftCheck(part, story);

    // The 3 sentences, one screen each.
    for (let n = 0; n < story.sentences.length; n++) {
      const text = story.sentences[n];
      // Each word is in its own <span>, so we can save where every word is on the screen.
      const words = text.split(' ');
      show(`<div class="sentence-wrap"><p class="sentence" id="sentence">${words.map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</p></div>
            <p class="hint">Press <kbd>Space</kbd> for the next sentence</p>`);
      const el = document.getElementById('sentence');
      const fontPx = fitSentence(el);
      const box = el.getBoundingClientRect(); // area of interest (AOI) for the analysis
      [...el.querySelectorAll('.w')].forEach((w, k) => {
        const b = w.getBoundingClientRect();
        DATA.words.push({ participant: DATA.participant.id, part, story_id: story.id, sentence_n: n + 1, word_n: k + 1, word: words[k],
          left: Math.round(b.left), top: Math.round(b.top), right: Math.round(b.right), bottom: Math.round(b.bottom) });
      });
      const limitMs = limits ? Math.max(CONFIG.stress.sentenceMinMs, CONFIG.stress.countdownFraction * limits.msPerChar * text.length) : 0;
      Tracker.setContext({ phase: 'sentence', part, story_id: story.id, sentence_n: n + 1 });
      const t0 = now();
      const stopBar = limitMs ? startCountdown(limitMs) : null;
      const r = await waitFor({ keys: [' '], timeoutMs: limitMs });
      if (stopBar) stopBar();
      const row = {
        participant: DATA.participant.id, part, story_id: story.id, sentence_n: n + 1, text, chars: text.length,
        t_start_ms: t0, t_end_ms: r.t_ms, duration_ms: Math.round(r.t_ms - t0), time_limit_ms: Math.round(limitMs),
        timed_out: r.type === 'timeout' ? 1 : 0, skipped: r.type === 'skip' ? 1 : 0, font_px: fontPx,
        box_left: Math.round(box.left), box_top: Math.round(box.top), box_right: Math.round(box.right), box_bottom: Math.round(box.bottom),
      };
      DATA.sentences.push(row);
      if (r.type === 'timeout') {
        if (CONFIG.stress.sounds) Sound.buzz();
        setTopbar({ left: `${label} · Story ${i + 1} of ${stories.length}`, right: `<span class="flag">Time out</span>${rightText()}` });
      }
    }

    // The question. The 3 answers are in a random order, in 3 big boxes.
    const rand = seededRandom(`${DATA.participant.id}-${story.id}`);
    const order = shuffle([0, 1, 2], rand);
    show(`<div class="question"><h2>What happens next?</h2><div class="options">
      ${order.map((k, pos) => `<button class="option" data-value="${k}" data-pos="${pos}">${esc(story.options[k])}</button>`).join('')}
      </div></div>`);
    const boxes = [...screen.querySelectorAll('.option')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; });
    Tracker.setContext({ phase: 'question', part, story_id: story.id, sentence_n: '' });
    const q0 = now();
    const qLimit = limits ? limits.questionMs : 0;
    const stopBar = qLimit ? startCountdown(qLimit) : null;
    const r = await waitFor({ clicks: '.option', timeoutMs: qLimit });
    if (stopBar) stopBar();
    const chosen = r.type === 'click' ? Number(r.value) : null;
    const ans = {
      participant: DATA.participant.id, part, story_id: story.id, chosen, correct: chosen === story.answer ? 1 : 0,
      correct_pos: order.indexOf(story.answer), chosen_pos: r.el ? Number(r.el.dataset.pos) : '',
      rt_ms: Math.round(r.t_ms - q0), time_limit_ms: Math.round(qLimit), timed_out: r.type === 'timeout' ? 1 : 0, skipped: r.type === 'skip' ? 1 : 0,
      option_boxes: JSON.stringify(boxes),
    };
    DATA.answers.push(ans);
    partAnswers.push(ans);

    // After each answer. Stress parts: feedback like Almazrouei et al. (2022): grey "OK", red "Wrong", red "Time out".
    Tracker.setContext({ phase: 'feedback', part, story_id: story.id, sentence_n: '' });
    setTopbar({ left: `${label} · Story ${i + 1} of ${stories.length}`, right: rightText() });
    if (stressed && CONFIG.stress.answerFeedback) {
      const fb = ans.timed_out ? ['Time out', 'fb-bad'] : ans.correct ? ['OK', 'fb-ok'] : ['Wrong', 'fb-bad'];
      if (fb[1] === 'fb-bad' && CONFIG.stress.sounds) Sound.buzz();
      show(`<div class="sentence-wrap"><p class="fb ${fb[1]}">${fb[0]}</p></div>`);
      await pause(CONFIG.stress.answerFeedbackMs);
    } else {
      show('<div class="sentence-wrap"><p class="next">Next story…</p></div>');
      await pause(1000);
    }

    Backup.save(); // safety copy in this browser, after every story

    // End of a block (stress parts only): compare with "other participants" if the score is low.
    const blockSize = CONFIG.stress.storiesPerBlock;
    const endOfBlock = (i + 1) % blockSize === 0 || i === stories.length - 1;
    if (stressed && CONFIG.stress.blockFeedback && endOfBlock) {
      const blockN = Math.ceil((i + 1) / blockSize);
      const blockAnswers = partAnswers.slice(-((i % blockSize) + 1));
      const nCorrect = blockAnswers.filter((a) => a.correct).length;
      const negative = nCorrect <= CONFIG.stress.negativeIfCorrectAtMost * blockAnswers.length;
      Tracker.setContext({ phase: 'block_message', part, story_id: '', sentence_n: '' });
      setTopbar({ visible: false });
      DATA.blocks.push({ part, block: blockN, correct: nCorrect, of: blockAnswers.length, negative_message: negative ? 1 : 0, t_ms: now() });
      show(negative
        ? `<div class="page center"><h1 class="fb-bad">Block ${blockN} finished</h1>
            <p class="big-msg">You answered ${nCorrect} of ${blockAnswers.length} correctly.</p>
            <p class="big-msg"><b>This is lower than most other participants.</b></p></div>`
        : `<div class="page center"><h1>Block ${blockN} finished</h1><p class="big-msg">Please continue with the next block.</p></div>`);
      await pause(CONFIG.stress.blockMessageMs);
    }
  }
  logEvent('part_end', { part });
}

// Mental math (Trier / MIST style). Only if CONFIG.stress.math is true.
async function stepMath() {
  const s = CONFIG.stress;
  Tracker.setContext({ phase: 'math', part: 'B', story_id: '', sentence_n: '' });
  setTopbar({ left: 'Math task', right: 'Most students reach 12 in a row' });
  await page('Math task', `<p>Start at <b>${s.mathStart}</b>. Take away <b>${s.mathStep}</b> again and again.</p>
    <p>Type each answer and press <kbd>Enter</kbd>. Be fast. If you are wrong, you start again from ${s.mathStart}.</p>`, 'Start');
  const end = now() + s.mathMs;
  let current = s.mathStart; let limit = s.mathFirstLimitMs; let streak = 0; let message = '';
  while (now() < end) {
    show(`<div class="page center"><p class="math-msg">${message}</p><p class="big">${current} − ${s.mathStep} = ?</p>
      <input id="math" class="math-input" inputmode="numeric" autocomplete="off"><p>Correct in a row: ${streak}</p></div>`);
    const input = document.getElementById('math'); input.focus();
    const t0 = now();
    const stopBar = startCountdown(limit);
    const r = await waitFor({ keys: ['Enter'], timeoutMs: Math.min(limit, Math.max(1, end - now())) });
    stopBar();
    const typed = input.value.trim();
    const right = r.type !== 'timeout' && Number(typed) === current - s.mathStep;
    DATA.math.push({ t_ms: t0, from: current, typed, correct: right ? 1 : 0, timed_out: r.type === 'timeout' ? 1 : 0, limit_ms: limit, rt_ms: Math.round(r.t_ms - t0) });
    if (r.type === 'skip') break;
    if (right) { current -= s.mathStep; streak++; limit = Math.max(s.mathMinLimitMs, limit - 400); message = ''; }
    else { if (s.sounds) Sound.buzz(); current = s.mathStart; streak = 0; message = `<b class="bad">${r.type === 'timeout' ? 'Too slow.' : 'Wrong.'} Start again from ${s.mathStart}.</b>`; }
  }
}

async function stepEndQuestions() {
  Tracker.setContext({ phase: 'end_questions', part: '', story_id: '', sentence_n: '' });
  setTopbar({ visible: false });
  show(`<div class="page"><h1>Last question</h1><p>In the parts with a time limit, did you believe the score bar was real?</p>
    <div class="choices"><button class="choice" data-value="yes">Yes</button><button class="choice" data-value="not_sure">Not sure</button>
    <button class="choice" data-value="no">No</button></div></div>`);
  const r = await waitFor({ clicks: '.choice' });
  DATA.end_questions.believed_score = r.value || '';
}

// ---------------------------------------------------------------------------
// Saving: the 5 files are sent to Google Drive. If that fails (or no uploadUrl), they are downloaded.
// ---------------------------------------------------------------------------
function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => (/[",\n]/.test(String(v ?? '')) ? `"${String(v).replace(/"/g, '""')}"` : (v ?? ''));
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}
function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
function files(prefix = '') {
  const id = (DATA.participant.id || 'NOID') + prefix;
  DATA.ended_at = new Date().toISOString();
  DATA.tracker = Tracker.info();
  return [
    [`${id}_gaze.csv`, Tracker.csv(), 'text/csv'],
    [`${id}_sentences.csv`, toCsv(DATA.sentences), 'text/csv'],
    [`${id}_answers.csv`, toCsv(DATA.answers), 'text/csv'],
    [`${id}_words.csv`, toCsv(DATA.words), 'text/csv'],
    [`${id}_session.json`, JSON.stringify({ ...DATA, words: undefined }, null, 1), 'application/json'],
  ];
}
async function saveAll(list = files()) {
  for (const [name, text, type] of list) { download(name, text, type); await wait(400); }
}

// ---------------------------------------------------------------------------
// Safety copy in this browser (IndexedDB). It is updated after every story.
// If the person closes the page early, the data is still here. The next time this
// study page is opened on this computer, the welcome page offers to download or send it.
// ---------------------------------------------------------------------------
const Backup = (function () {
  const DB = 'adhd-eye-tracking'; const STORE = 'sessions';
  const open = () => new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  async function run(mode, fn) {
    try {
      const db = await open();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const out = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(out && out.result);
        tx.onerror = () => reject(tx.error);
      });
    } catch (err) {
      console.warn('Backup not available:', err);
      return null;
    }
  }
  const key = () => `${DATA.participant.id || 'NOID'}_${DATA.started_at}`;
  return {
    // Saves the files now (named P01_unfinished_...). Removed when the session ends normally.
    save: () => run('readwrite', (st) => st.put({
      id: DATA.participant.id || 'NOID', started_at: DATA.started_at, saved_at: new Date().toISOString(),
      finished: false, files: files('_unfinished') }, key())),
    unfinished: async () => {
      const rows = await run('readonly', (st) => st.getAll());
      return (rows || []).filter((r) => !r.finished);
    },
    remove: (k = key()) => run('readwrite', (st) => st.delete(k)),
    keyOf: (r) => `${r.id}_${r.started_at}`,
  };
}());

// While the study runs, closing or reloading the page asks "Leave site?" first.
let sessionRunning = false;
window.addEventListener('beforeunload', (e) => {
  if (!sessionRunning) return;
  Backup.save();
  e.preventDefault();
  e.returnValue = '';
});

// Sends the 5 files to Google Drive (Apps Script web app). Returns true if Drive said "ok".
async function sendToDrive(list = files(), participant = DATA.participant.id || 'NOID') {
  if (!CONFIG.uploadUrl || URL_PARAMS.has('nosend')) return false;
  const body = JSON.stringify({
    key: CONFIG.uploadKey,
    participant,
    files: list.map(([name, content, type]) => ({ name, content, type })),
  });
  const stopper = new AbortController();
  const timer = setTimeout(() => stopper.abort(), CONFIG.uploadTimeoutMs);
  try {
    // text/plain: the browser sends it directly (no extra "preflight" request), which Apps Script needs.
    const res = await fetch(CONFIG.uploadUrl, {
      method: 'POST', body, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: stopper.signal,
    });
    const answer = await res.json();
    DATA.upload = { ok: !!answer.ok, folder: answer.folder || '', error: answer.error || '' };
    return !!answer.ok;
  } catch (err) {
    DATA.upload = { ok: false, error: String(err) };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function stepDebrief(stoppedEarly) {
  Tracker.stop();
  setTopbar({ visible: false });
  countdownEl.hidden = true;
  stopButton.hidden = true;
  logEvent('session_end', { stopped_early: stoppedEarly });
  DATA.stopped_early = stoppedEarly;
  const usedFake = CONFIG.stress.fakeScore;
  screen.innerHTML = `<div class="page"><h1>Thank you!</h1>
    ${usedFake ? `<p><b>Important:</b> the score in the parts with a time limit was <b>not real</b>. Everyone saw a score below average, on purpose.
      We wanted to see how reading changes under stress. Your real reading was fine.</p>` : ''}
    ${CONFIG.stress.blockFeedback ? `<p><b>Important:</b> in the parts with a time limit, the message "lower than most other participants" was <b>not a real comparison</b>.
      It was shown to everyone who got few answers right, on purpose.
      We wanted to see how reading changes under stress.</p>` : ''}
    ${CONFIG.stress.monitoringWarning ? `<p><b>Important:</b> the messages "your behavior will be monitored by the researcher" were part of the stress, on purpose.
      <b>Nobody watched you live.</b> Only the numbers (gaze points, times and answers) are saved, and the researcher looks at them later, without video.</p>` : ''}
    ${CONFIG.stress.countdown ? '<p>The time limits were also set to be a little too short, on purpose.</p>' : ''}
    <p>Please don't tell other people about this before they take part.</p>
    <p>Your participant ID: <b>${esc(DATA.participant.id || '')}</b>. Tell the researcher this ID if you have questions.</p>
    <p id="save-status" class="warn-box">Sending your data... Please do not close this page yet.</p>
    <button class="btn secondary" id="again" hidden>Download the files</button></div>`;
  const status = document.getElementById('save-status');
  const again = document.getElementById('again');
  again.onclick = () => saveAll(files());
  sessionRunning = false;
  const finalFiles = files();
  await Backup.remove(); // the session ended: the files are sent and/or downloaded now
  const sent = await sendToDrive(finalFiles);
  if (sent && !CONFIG.alwaysDownload) {
    status.className = 'ok-box';
    status.textContent = 'Data sent ✓  You can close this page now.';
    again.textContent = 'Download a copy (not needed)';
  } else if (sent) {
    status.className = 'ok-box';
    status.textContent = 'Data sent ✓  A copy of the 5 files is also downloading to this computer. You can close this page after that.';
    again.textContent = 'Download the copy again';
    await saveAll(finalFiles);
  } else {
    status.className = 'note';
    status.textContent = CONFIG.uploadUrl && !URL_PARAMS.has('nosend')
      ? 'The data could not be sent. 5 files are now downloading instead. Please send them to the researcher.'
      : 'For the researcher: 5 files are now downloading (gaze, sentences, answers, words, session). Check the Downloads folder.';
    again.textContent = 'Download the files again';
    await saveAll(finalFiles);
  }
  again.hidden = false;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
const stopButton = document.getElementById('stop');
stopButton.addEventListener('click', () => {
  if (!confirmStop()) return;
  stopRequested = true;
  if (wakeUp) wakeUp();
});
function confirmStop() {
  if (stopButton.dataset.armed) return true;
  stopButton.dataset.armed = '1';
  stopButton.textContent = 'Click again to end';
  setTimeout(() => { delete stopButton.dataset.armed; stopButton.textContent = 'End session'; }, 3000);
  return false;
}

async function main() {
  if (DEMO) document.getElementById('demo-tag').hidden = false;
  try {
    await stepWelcome();
    stopButton.hidden = false;
    sessionRunning = true;
    await stepAboutYou();
    logEvent('participant', DATA.participant);

    // Make the 5 parts. The story list is mixed differently for each person, so every
    // part is equally hard on average. Calm parts are A1, A2, A3. Stress parts are B1, B2.
    const rand = seededRandom(DATA.participant.id);
    const lists = { easy: STORIES, hard: HARD_STORIES };
    const mixed = shuffle(lists[CONFIG.storyList], rand);
    const n = CONFIG.storiesPerPart;
    const count = { calm: 0, stress: 0 };
    const parts = CONFIG.partOrder.map((type, k) => {
      count[type] += 1;
      return { type, code: (type === 'calm' ? 'A' : 'B') + count[type], label: `Part ${k + 1}`,
        stories: mixed.slice(k * n, (k + 1) * n) };
    });
    if (mixed.length < n * parts.length) console.warn('Not enough stories: some parts are shorter.');
    DATA.story_order = Object.fromEntries(parts.map((p) => [p.code, p.stories.map((x) => x.id)]));
    DATA.parts = parts.map((p) => ({ code: p.code, type: p.type, label: p.label }));

    await stepCamera();
    await stepCalibration('1');
    await stepStressRating('start');

    await page('How it works', `<p>You will read short stories. You see <b>one sentence at a time</b>.</p>
      <p>Read each sentence, then press <kbd>Space</kbd> for the next one.</p>
      <p>After 3 sentences, choose what happens next.</p>
      <p>Before each story, look at the dot in the middle.</p>
      <p>There are <b>${parts.length} parts</b>, with a short break after each part.</p>`, 'Try a practice story');
    await runPart('practice', PRACTICE_STORIES.slice(0, CONFIG.practiceStories));

    const s = CONFIG.stress;
    let firstStress = true;
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k];
      setTopbar({ visible: false });
      if (k > 0) {
        Tracker.setContext({ phase: 'break', part: '', story_id: '', sentence_n: '' });
        show(`<div class="page center"><h1>Short break</h1><p>Relax for a moment. Look away from the screen if you like.</p>
          <p class="note">Next: ${part.label} of ${parts.length}</p></div>`);
        await pause(CONFIG.breakBetweenPartsMs);
        if (k === CONFIG.recalibrateAfterPart) await stepCalibration('2');
      }
      if (part.type === 'stress') {
        let intro = `<p>In ${part.label}, you read more stories in the same way.</p>`;
        if (s.monitoringWarning) {
          await stepMonitoringNotice(part);
          intro = '<p class="warn-box"><b>Remember: your performance in this part is being monitored and recorded.</b></p>' + intro;
        }
        if (s.answerFeedback) intro += '<p>After each question, you will see if your answer was OK.</p>';
        const nBlocks = Math.ceil(part.stories.length / s.storiesPerBlock);
        if (s.blockFeedback) intro += `<p>This part has ${nBlocks} ${nBlocks === 1 ? 'block' : 'blocks'}. After each block, you will see your result.</p>`;
        if (s.countdown) intro += '<p><b>There is a time limit.</b> The bar at the top shows your time.</p>'
          + '<p>Press <kbd>Space</kbd> <b>as soon as</b> you finish a sentence. If the bar ends first, the sentence counts as <b>too slow</b>.</p>';
        if (s.fakeScore) intro += '<p>Your score is shown at the top, next to the average score of other students.</p>';
        if (s.evaluationMessage) intro += '<p><b>Your results will be compared with the other students in this study.</b></p>';
        await page(`${part.label} of ${parts.length}`, intro, `Start ${part.label}`);
        if (s.math && firstStress) await stepMath();
        firstStress = false;
      } else {
        const intro = k === 0
          ? '<p>Now the real stories start. Take your time and read normally.</p>'
          : `<p><b>There is no time limit and no score in this part.</b></p><p>Take your time and read normally, like in Part 1.</p>`;
        await page(`${part.label} of ${parts.length}`, intro, `Start ${part.label}`);
      }
      await runPart(part.code, part.stories, part.label);
      await stepStressRating(`after_${part.code}`, part.label);
    }
    await stepEndQuestions();
    await stepDebrief(false);
  } catch (error) {
    if (!(error instanceof StopSession)) {
      console.error(error);
      logEvent('error', { message: String(error && error.message || error) });
    }
    await stepDebrief(true);
  }
}

main();
