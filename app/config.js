'use strict';

// ALL SETTINGS ARE HERE.
// Change a number here, save, and reload the page. Nothing else needs to change.
//
// Settings in the web address (add after "?", join with "&"):
//   demo=1      short session for practice (3 stories per part, short math)
//   showgaze=1  shows a red dot where the tracker thinks the eyes look. NEVER with participants.
//   mouse=1     no camera: the mouse position is used as fake gaze (for testing only)
//   skip=1      a "Skip" button on every page, for fast testing. NEVER with participants.
// Example: https://mollyyang751.github.io/adhd-eye-tracking/app/?demo=1&showgaze=1

const URL_PARAMS = new URLSearchParams(location.search);
const DEMO = URL_PARAMS.has('demo');

const CONFIG = {
  version: 'v5-one-line',

  // ---------- Stories ----------
  // Each story = 3 sentences (one per screen) + 1 question.
  storiesPerPart: DEMO ? 3 : 10,
  practiceStories: 1,
  // Which stories each part uses: 'easy' (STORIES) or 'hard' (HARD_STORIES), in stories.js.
  // If both parts use the same list, it is split in two, differently for each person.
  partAStories: 'hard',
  partBStories: 'hard',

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

  // One dot in the middle before each story. Fixes small drift of the tracker.
  driftDotMs: 1500,
  driftMaxPx: 250, // a bigger shift is not used (head moved too much)

  // ---------- Stress (Part B) ----------
  // Turn each stressor on (true) or off (false).
  stress: {
    // 1) Mental math before Part B (Trier / MIST style).
    math: false,
    mathMs: DEMO ? 40000 : 120000,
    mathStart: 1022,
    mathStep: 13,
    mathFirstLimitMs: 7000, // time for one answer at the start
    mathMinLimitMs: 3000, // it gets faster after each correct answer, down to this

    // 2) Countdown bar on each sentence and question.
    // Time limit = this fraction of the person's own Part A time.
    countdown: true,
    countdownFraction: 0.8,
    sentenceMinMs: 1500,
    questionMinMs: 3000,
    // Used only if Part A has no times (for example, skipped in testing).
    fallbackMsPerChar: 55,
    fallbackQuestionMs: 6000,

    // 3) Fake score bar: always shows the person below average.
    fakeScore: true,
    averageScore: 84,
    fakeScoreMax: 58, // the shown score is never higher than this

    // 4) Sounds: a buzz for "too slow" / wrong, and soft ticks in the last 2 s.
    sounds: false,

    // 5) Being judged: a message before Part B.
    evaluationMessage: false,
  },

  // ---------- Breaks ----------
  breakAfterPartAMs: DEMO ? 10000 : 30000,
};
