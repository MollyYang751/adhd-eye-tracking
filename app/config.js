'use strict';

// ALL SETTINGS ARE HERE.
// Change a number here, save, and reload the page. Nothing else needs to change.
//
// Settings in the web address (add after "?", join with "&"):
//   demo=1      short session for practice (2 stories per part, short math)
//   showgaze=1  shows a red dot where the tracker thinks the eyes look. NEVER with participants.
//   mouse=1     no camera: the mouse position is used as fake gaze (for testing only)
//   skip=1      a "Skip" button on every page, for fast testing. NEVER with participants.
//   id=P05      use this participant ID (otherwise a random ID like P7K3Q is made automatically)
//   nosend=1    do not send the data to Google Drive (only download). Use it for your own tests.
// Example: https://mollyyang751.github.io/adhd-eye-tracking/app/?demo=1&showgaze=1

const URL_PARAMS = new URLSearchParams(location.search);
const DEMO = URL_PARAMS.has('demo');

const CONFIG = {
  version: 'v6.6-timer-floor',

  // ---------- Stories ----------
  // Each story = 3 sentences (one per screen) + 1 question.
  // The 5 parts alternate: calm, stress, calm, stress, calm (about 4-6 minutes each).
  // Calm parts are saved as A1, A2, A3. Stress parts are saved as B1, B2.
  partOrder: ['calm', 'stress', 'calm', 'stress', 'calm'],
  storiesPerPart: DEMO ? 2 : 12, // stress parts: 4 blocks of 3
  practiceStories: 1,
  // Which story list: 'easy' (STORIES, 20) or 'hard' (HARD_STORIES, 60), in stories.js.
  // The list is mixed differently for each person and split into the parts.
  storyList: 'hard',
  // A short break after each part (not after the last). Lets stress from a stress part go down.
  breakBetweenPartsMs: DEMO ? 5000 : 20000,
  // After each part, also ask "how distracted were you?" (0-100%), on its own page after the stress rating.
  distractionRating: true,
  // Calibrate again after this part (in the middle of the session). 0 = never.
  recalibrateAfterPart: 3,

  // ---------- Text ----------
  // The sentence is one line, in the middle of the screen.
  // The font is as big as possible, between these two sizes (CSS pixels).
  fontMaxPx: 56,
  fontMinPx: 28,
  // The sentence may use this part of the screen width.
  lineWidthFraction: 0.9,

  // ---------- Calibration ----------
  // Positions in % of the screen [x, y]. 9 training dots + 4 test dots.
  calibrationDots: [[10, 12], [50, 12], [90, 12], [10, 50], [50, 50], [90, 50], [10, 88], [50, 88], [90, 88]],
  testDots: [[30, 30], [70, 30], [30, 70], [70, 70]],
  dotMs: 1800, // time on each dot
  dotSettleMs: 600, // first part of each dot is not used (eyes still moving)
  // Calibration must reach this error (median of the 4 test dots, in pixels), or it repeats.
  // 150 px ≈ 4 degrees on a laptop, the usual WebGazer accuracy (Papoutsaki et al., 2016).
  // The analysis removes people above 200 px, so 150 px leaves a safety margin.
  calibrationTargetPx: 150,
  // After this many tries the study continues anyway (so nobody gets stuck), and
  // calibration_passed = false is saved. The analysis rule (200 px) still applies.
  calibrationMaxTries: 5,

  // One dot in the middle before each story. Fixes small drift of the tracker.
  driftDotMs: 1500,
  driftMaxPx: 250, // a bigger shift is not used (head moved too much)

  // ---------- Stress (Part B) ----------
  // Part B follows the online stress method of Almazrouei, Morgan & Dror (2022),
  // Behavior Research Methods 55(5), 2575-2582, https://doi.org/10.3758/s13428-022-01915-3
  //   Stress group (our Part B): a warning that performance is monitored, a time limit,
  //   feedback after every answer (grey "OK", red "Wrong", red "Time out"), and after
  //   each block a message that compares the person with other participants if the
  //   score is low (else a neutral message).
  //   Control group (our Part A): the same kind of items, no time limit, no feedback.
  // Turn each stressor on (true) or off (false).
  stress: {
    // Almazrouei 1) Warning before Part B: "your performance is being monitored".
    monitoringWarning: true,
    monitoringNoticeMs: 4000, // the notice is shown alone; the button works after this time
    // Almazrouei 2) Feedback after every answer.
    answerFeedback: true,
    answerFeedbackMs: 1500,
    // Almazrouei 3) Blocks with a message at the end of each block.
    // The paper: 3 blocks x 8 questions, negative message if 3 or fewer correct (3/8 = 37.5%).
    // Here: blocks of 3 stories, negative message if this part of the answers or fewer is correct.
    storiesPerBlock: 3,
    blockFeedback: true,
    negativeIfCorrectAtMost: 0.375,
    blockMessageMs: 4000,

    // EXTRA (not in Almazrouei): mental math before Part B (Trier / MIST style).
    math: false,
    mathMs: DEMO ? 40000 : 120000,
    mathStart: 1022,
    mathStep: 13,
    mathFirstLimitMs: 7000, // time for one answer at the start
    mathMinLimitMs: 3000, // it gets faster after each correct answer, down to this

    // Almazrouei 4) Time limit: a countdown bar on each sentence and question.
    // Time limit = this fraction of the person's own Part A time.
    countdown: true,
    countdownFraction: 1.15,
    // 1.0 = exactly the person's normal (median) Part A speed, so about half the sentences
    // would still run out. 1.15 = a little more than normal: tight, but most sentences fit.
    sentenceMinMs: 2500,
    // Part A sentences faster than this (ms per letter) are not used for the time limit:
    // nobody can read that fast, so Space was pressed without reading. 20 ms/letter ≈ 1.3 s for a 65-letter sentence.
    minMsPerChar: 20,
    // The time limit is never based on a speed faster than this (ms per letter). About 40 ms per letter
    // is normal adult reading (about 250 words per minute). So a 65-letter sentence always gets at
    // least 1.15 x 40 x 65 = 3.0 s, even if the person rushed through the calm parts.
    minLimitMsPerChar: 40,
    questionMinMs: 6000, // a question always gets at least 6 seconds
    // Used only if Part A has no times (for example, skipped in testing).
    fallbackMsPerChar: 55,
    fallbackQuestionMs: 6000,

    // EXTRA (not in Almazrouei): fake score bar, always below average. Off, to follow the paper.
    fakeScore: false,
    averageScore: 84,
    fakeScoreMax: 58, // the shown score is never higher than this

    // EXTRA: sounds: a buzz for "too slow" / wrong, and soft ticks in the last 2 s.
    sounds: false,

    // EXTRA: "your results will be compared with the other students" before Part B.
    evaluationMessage: false,
  },

  // ---------- Sending the data ----------
  // At the end, the 4 files are sent to your Google Drive (see google-drive/SETUP.md).
  // Paste your Apps Script web app address here (it ends with /exec).
  // Empty '' = no sending: the files are only downloaded on the participant's computer.
  uploadUrl: 'https://script.google.com/macros/s/AKfycbztY3ru3QBAx2k0EVQhVOKzoqDniZiPw1JNMH661sEglxVSvM0HPkb44iZRe2DLBMN8-g/exec',
  uploadKey: 'adhd-study-2026', // must be the same as UPLOAD_KEY in google-drive/Code.gs
  uploadTimeoutMs: 90000,
  // Also download the 5 files on the participant's computer at the end, even when sending worked.
  alwaysDownload: true,

};
