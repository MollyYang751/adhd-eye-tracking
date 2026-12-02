# adhd-eye-tracking

A browser-based reading test for our study of eye movement and stress in ADHD. It takes a participant through a calm reading block and a stressed reading block while recording webcam video and logging stress ratings, answers, and timestamps.

The site also tracks the eyes live. GazeRecorder (an online eye-tracking service) estimates where on the screen the participant is looking. A pretrained face model (MediaPipe Face Landmarker) finds blinks and head pose in each video frame. If GazeRecorder fails to load, the site falls back to its own MediaPipe gaze model. Window features and statistics still happen later, in the offline analysis.

> **Status: partly tested.** Version 4 uses GazeRecorder (GazeCloudAPI) for the gaze point, and MediaPipe for blinks and head movement. The GazeRecorder part was tested only with a fake stand-in for its API, because the real service cannot be reached from our test machine: calibration, test dots, the drift check, `gazecloud.csv`, and the fall-back to MediaPipe all worked. Nobody has yet run the real GazeRecorder with a real face. The MediaPipe part was tested with Chrome's fake camera and with one real self-test (DEMO01). The consent and debrief text are placeholders. Our professor said no IRB is needed for this class project, but the consent text must still say that GazeRecorder is a third-party service.

## Try the demo

Open this in Chrome, with the repository's `demo/` path adjusted to where you saved it:

```
file:///D:/path/to/adhd-eye-tracking/demo/index.html?demo=1
```

If GitHub Pages is enabled for this repository, you can use this address instead:

```
https://mollyyang751.github.io/adhd-eye-tracking/demo/?demo=1
```

**Keep `?demo=1` for a demo.** Without it, the site runs the full-length session.

Allow camera access when Chrome asks. The eye tracker needs an internet connection to download the face model (about 4 MB) at the start. Without it, the session still runs and records video, and gaze can be computed offline from the video.

Two more settings for the address:

- `showgaze=1` shows a red dot where the gaze model thinks the participant is looking, and a calibration report after each calibration. Use it to demo or check the tracker. **Never use it with participants.**
- `gaze=off` turns live tracking off, for a computer that is too slow for it. The video is still recorded.

### Developer mode

Add `dev=1` to skip through the session quickly, for example `index.html?demo=1&dev=1`. The corner of the screen then shows `DEV (press → to skip)`.

- **Right arrow key (→):** skips the current page or probe. On calibration, one press skips the remaining dots.
- **Skip questions (dev):** a button on each question page that does the same as →.

Skipped pages are marked in the data: `dev_skip` in `events.csv`, `probe_skipped` for probes, `skipped` in `reading_end`, and `skipped = 1` in `answers.csv`. Skipped reading and question pages do not count towards the Block A pace, so Block B falls back to the default time limits if every calm page was skipped.

While developer mode is on, the right arrow key cannot be used to move a text cursor or the stress slider. Never use developer mode with participants.

## Session flow

```
Start -> Consent -> Background -> Camera check -> Baseline (1 min)
      -> Calibration -> Block A (calm, 3 passages) -> Calibration -> Block B (stressed, 3 passages)
      -> Post-session questions -> Debrief -> Save
```

The whole session is designed to take **under 20 minutes**:

| Part | About |
|---|---|
| Consent and background | 2 min |
| Camera check | 0.5 min |
| Baseline rest | 1 min |
| Calibration (x2) | 0.6 min each |
| Block A: 3 passages, no time limit | 7 min |
| Block B: 3 passages, 75% time limits | 5.5 min |
| Post-session questions and debrief | 2 min |
| **Total** | **about 19 to 20 min** |

The reading times assume about 200 words per minute and 45 s for 3 questions. Time your own pilot session and adjust `maxWords` or `baselineMs` if it runs over.

Video recording starts when the participant leaves the camera check. The participant can use **End session** at any time after consent. This skips to the debrief and saves what has been collected so far.

| Setting | Full session | Demo |
|---|---|---|
| Baseline rest | 1 min | 20 s |
| Passages per block | 3 | 3 |
| Longest passage used | 300 words | 300 words |
| Safety time limit per block | 10 min | 4 min |
| Time per calibration dot | 1.5 s | 1 s |
| Head-movement step | 5 s | 4 s |
| Pause between passages | 4 s | 3 s |

All of these values are in `CONFIG` at the top of `demo/app.js`.

## GazeRecorder for gaze, MediaPipe for blinks and head

Since v4 the site uses two trackers at the same time:

| What | Tracker | File |
|---|---|---|
| Gaze points (where on the screen) | **GazeRecorder** web API (GazeCloudAPI) | `gazecloud.csv` |
| Blinks, eye openness, head movement, iris position | **MediaPipe** Face Landmarker | `gaze.csv` |

Both use the same clock (`t_ms`), so they line up with each other and with `events.csv`.

**Set-up before GazeRecorder works**

1. Host the site at a web address, for example GitHub Pages (`https://mollyyang751.github.io/adhd-eye-tracking/demo/`). GazeRecorder does not work from a file opened on the laptop.
2. Register that address at https://api.gazerecorder.com/register/
3. Open the site. The camera check shows "GazeRecorder loaded" when it works.
4. Check the network traffic once (Chrome DevTools, Network tab) to see if camera images go to GazeRecorder's servers. If they do, say so in the consent form.

**How it runs in a session**

- Calibration: GazeRecorder's own moving dot, then our 5 test dots measure its error (`gaze_validation` with `source: gazerecorder`).
- Drift check before each passage: corrects GazeRecorder's points the same way (`drift_check` with `source: gazerecorder`). Two big drifts in a row → GazeRecorder calibrates again.
- If GazeRecorder cannot load or fails (no internet, address not registered), the site uses the MediaPipe gaze model instead and logs `gazerecorder_failed`.

**Settings in the address**

- `gazesource=webgazer`: use WebGazer for the gaze points instead of GazeRecorder (see below).
- `gazesource=mediapipe`: do not use GazeRecorder; MediaPipe does the gaze too (as before v4).
- `compare=1` (pilot only): run **all three** gaze trackers in one session (GazeRecorder, WebGazer, and the MediaPipe gaze model) and measure them on the same test dots. The researcher report (with `showgaze=1`) shows all three errors. `gazesource` still picks the main one. Adds about 20 s per calibration, and needs a fast computer.

`gazecloud.csv` columns: `t_ms` (shared clock), `gc_time` (GazeRecorder's own time), `state` (0 = valid, -1 = face lost, 1 = not calibrated), `x`, `y` (raw, CSS px), `gaze_x`, `gaze_y` (drift-corrected), `gaze_sx`, `gaze_sy` (drift-corrected and smoothed; use these).

GazeRecorder says its accuracy is about 1 degree. This is the company's own claim. Our test dots measure it for each person.

## WebGazer (option, since v4.1)

[WebGazer](https://webgazer.cs.brown.edu/) is a free, open source eye tracker from Brown University. It runs fully in the browser: no camera images leave the computer, and no sign-up or address registration is needed. It still needs a hosted site (https, e.g. GitHub Pages, or `localhost`), not a file opened on the laptop.

- Use it as the main tracker: `index.html?gazesource=webgazer`
- Compare it with GazeRecorder and MediaPipe: `index.html?compare=1&showgaze=1` (a blue dot is WebGazer, a red dot is the main tracker)

How it is set up (`demo/webgazer-tracker.js`):

- It uses the same camera stream as the rest of the site, so the camera opens only once.
- It learns only from our 13 calibration dots and the head-movement dot (8 points per dot). Its normal learning from mouse clicks is turned off, so every participant gets the same calibration.
- Its own smoothing is off; the same One Euro smoothing as for GazeRecorder is used, so the two are compared fairly.
- Test dots (`gaze_validation` with `source: webgazer`) and drift checks (`drift_check` with `source: webgazer`) work like for the other trackers.
- If WebGazer cannot load, the site logs `webgazer_failed` and uses the MediaPipe gaze model.

`webgazer.csv` columns: `t_ms` (shared clock), `state` (0 = valid, 1 = no point), `x`, `y` (raw, CSS px), `gaze_x`, `gaze_y` (drift-corrected), `gaze_sx`, `gaze_sy` (drift-corrected and smoothed; use these).

Tested only with a recorded video as a fake camera (the person in the video was not looking at the dots, so the error numbers from that test mean nothing). WebGazer's own paper reports errors of about 4 degrees, so expect it to be less accurate than GazeRecorder claims. Measure it on yourself with `compare=1` before choosing.

## Eye tracking (MediaPipe)

### What runs live

- **Face model:** MediaPipe Face Landmarker (pretrained, version 0.10.14) runs in a background worker, so a slow computer skips tracked frames instead of slowing down the page. If the worker cannot start, it runs on the page instead (`mode` in `session.json`).
- **Per frame:** iris position inside each eye, eye openness, MediaPipe's blink scores, and head pose (yaw, pitch, roll, and position). These go to `gaze.csv`.
- **Gaze model:** a regression from the eye and head features to a screen point. It is trained on each calibration, so there is one model per calibration (`setup`, `A`, `B`, and `A_re`/`B_re` after a recalibration). Frames with closed eyes are not used.

No video or face data leaves the computer. Only the model files are downloaded.

### How the gaze is made more accurate

Webcam gaze will never be as good as a lab eye tracker. These steps make it as good as we can:

| Step | What it does |
|---|---|
| Set-up guide | The camera check shows live ticks for distance, face position, head angle and light. Fix every red line before you continue. |
| 13 calibration dots | A 3 x 3 grid plus 4 dots in between (was 9). Each dot shrinks to a small centre, which pulls the eyes to its middle. |
| Head-movement step | After the dots (5 s), the participant looks at the middle dot and slowly moves their head. This gives the model frames with the head in slightly different places, so small head movements matter less. It helped in both the simulation and the first real test. |
| Outlier removal | Frames where the eyes were not on the dot (a glance away, a half blink) are dropped before training. |
| Model choice per person | A linear and a curved (quadratic) model of the iris position in both eyes, each with 3 penalty values, are compared by leave-one-dot-out cross-validation. The best one is used. Head pose and eye openness are not used: in the first real test they made the gaze drift (see below). |
| Test dots | 5 new dots measure the error: **accuracy** (offset) and **precision** (jitter), in px, % of screen width and degrees. |
| Drift check | Before each passage, one dot in the middle (1.5 s). The offset is corrected. If the offset is too big twice in a row, the participant calibrates again; the task clock stops meanwhile. |
| Smoothing | A One Euro filter smooths jitter during fixations but follows fast eye jumps. Saved as `gaze_sx`, `gaze_sy`. |
| Head shift | Each frame logs how far the head turned and moved since calibration (`head_turn_deg`, `head_dist_change`), so the analysis can drop bad frames. |

**First real test (DEMO01, 2026-11-29, one person with glasses, 1710 px wide screen):** test-dot errors were 4.5% to 9.4% of the screen width (2.1 to 4.5 degrees). But the drift check failed 14 of 19 times, and the session recalibrated 6 times. Re-fitting the same data showed why: models that used head pose and eye openness fitted the dots well, then drifted by 300 to 900 px within a minute. Models that use only the iris position did not. With the iris-only model, the drift dots in that session had a median error of 89 px (5.2% of the width), and only 2 of 19 were over the limit. To check a change on a recorded session: `node demo/tools/replay_session.js <session folder>`.

`demo/tools/simulate_gaze.js` compares the old and new pipeline on simulated data. On 30 simulated people the mean error dropped from about 11% to about 7% of the screen width, also after the head moved (with the drift check). **This is a simulation, not a measurement with people.**

### Calibration and test dots

Each calibration has three parts:

1. **Training:** 13 dots. Frames from the first 0.6 s of each dot are dropped, because the eyes are still moving to it.
2. **Head movement:** 5 s at the middle dot while slowly moving the head.
3. **Test:** 5 new dots that the model has not seen. The result is logged as `gaze_validation` in `events.csv`.

If the error is above 12% of the screen width, the calibration repeats once. With `showgaze=1` or `dev=1`, a researcher report shows the numbers and a map of the test dots (circles) and the predicted gaze (crosses). All of these values are in `CONFIG.gaze` in `demo/app.js`.

### Speed

The camera check shows the camera frame rate and the eye-tracker rate. Aim for 15 tracked frames per second or more. In our headless test without a graphics card, the tracker managed about 9 per second, while the camera log stayed at 30. On a normal laptop it should be faster, but check this on the computer you will use. `gaze_stats` in `events.csv` records the rate for each block.

### Make the gaze error smaller

- Same room, lamp, and laptop for everyone. Light from the front, not from a window behind.
- Sit 50 to 60 cm away. The set-up guide checks this.
- Raise the laptop so the camera is at eye level, or put it on books.
- Ask the participant to keep their head still. A chin rest, or a chair with a headrest, helps the most.
- Close other programs, so the tracker gets 15 or more frames per second.
- Webcam gaze is coarse: expect errors of several lines of text. Use it for where on the page someone looks (text, timer, score bar, off-screen), not for single words.

## The two blocks

Both blocks use the same reading task, page layout, and font size. Each passage is shown on one page, followed by three multiple-choice questions on the next. Participants cannot go back to the passage.

| | Block A: calm | Block B: stressed |
|---|---|---|
| Passage difficulty | Elementary | Elementary |
| Countdown | None | Separate limits for reading and questions |
| Score bar | Hidden | Visible, always below average once it appears |
| Between passages | "Next passage coming up..." | Score and a "below average" message |

The block ends as soon as its time is up, even in the middle of a passage.

### Countdown

The limits come from each participant's own pace in Block A:

- **Reading limit:** 75% of their median reading time per word, multiplied by the passage length. It is at least 30 s (15 s in the demo).
- **Question limit:** 75% of their median time per question, multiplied by 3. It is at least 30 s.

If there is no Block A data, for example after a very short demo block, the limits are based on 250 ms per word and 20 s per question.

When the reading time runs out, the questions open automatically. When the question time runs out, unanswered questions count as incorrect.

### Scripted score

The score shown in Block B has nothing to do with real performance:

- It shows `--` during the first passage, then starts at 57%.
- It drops by 2 to 4 points after each passage, plus 3 more if the participant ran out of time.
- It never goes below 42%. The "participant average" is always 72%.

Right and wrong answers are never revealed during the session. The debrief explains that the score, messages, and average were not real, then shows the participant's actual number of correct answers.

### Probes

A probe pauses the task and asks two questions:

1. "How stressed do you feel right now?" (a slider from 0 to 100)
2. "Just before this question, were you focused on the task, thinking about something else, or not sure?"

A probe comes **after each passage**, once the questions (and, in Block B, the score message) are done. So there are 3 per block. The second question then reads "While reading the last passage, were you...". Timed pop-ups during reading are still possible (`probesPerBlock` in `CONFIG`) but are off, because the blocks are short.

The slider has no visible handle until it is touched, so its starting position cannot influence the answer. All task timers stop while a probe is open.

The baseline ends with the stress slider only.

Participants can also press **I got distracted** on any reading page.

## Reading materials

`demo/passages.js` contains 26 passages from [OneStopQA](https://github.com/berzak/onestop-qa). Each one is the first three paragraphs of an article at the **Elementary** level, between 214 and 385 words (mean 293), with one question per paragraph. OneStopQA writes every article at three levels with the same questions. We first used the Advanced level, but in the first test session it felt too hard and boring, so we switched to the easiest level. To go back, rebuild with `-Level Adv` (or `Int` for the middle level).

Only passages of 300 words or fewer are used (15 of 26, mean 255 words). They are sorted by length into neighbouring pairs, 3 pairs are picked at random, and each pair is split at random between the blocks. So Block A and Block B get 3 passages each, with similar lengths. `block_start` in `events.csv` lists them.

In the source data, option `a` is always correct, so the site shuffles the options and logs the order shown.

Four articles were excluded because their topics could affect mood or relate directly to participants:

- `Love-hormone-helps-autistic-children-bond-with-others`
- `Bangladeshi-organization-delivers-a-lesson-on-ending-child-labor`
- `Hundreds-hurt-after-meteorite-falls-to-earth`
- `Japan-calls-time-on-long-hours-work-culture`

To rebuild the file, run this in PowerShell, listing the articles to leave out after `-Exclude`:

```powershell
.\demo\tools\build_passages.ps1 -RawDir "<download folder>" -Level Ele -Exclude "article-id-1","article-id-2"
```

## Saved data

Choose a save folder on the start screen when you can. The site then saves logs at each probe and block end, and writes video in 30-second parts that are merged at the end. Without a folder, everything downloads when the session ends, and **a crash loses the session**.

| File | Contents |
|---|---|
| `video.webm` | Webcam recording |
| `frames.csv` | Timestamp of each video frame |
| `gaze.csv` | Eye tracker output for each tracked frame (see below) |
| `events.csv` | Everything that happened, including calibration dots, page changes, screen regions, messages, and button presses |
| `probes.csv` | Stress rating and focus answer for each probe, with open and close times |
| `answers.csv` | Each answer, display order, reading and answer times, limits, and the score shown |
| `session.json` | Settings, background answers, post-session answers, passage assignment, screen size, and the eye tracker's settings and gaze models |

Timestamps in `frames.csv`, `gaze.csv`, `events.csv`, and `probes.csv` share one clock, `performance.now()`, in milliseconds.

In `gaze.csv`:

- `face` is 1 when a face was found. The other columns are blank when it is 0.
- `r_iris_x`, `r_iris_y`, `l_iris_x`, `l_iris_y`: iris position inside the right and left eye (the participant's own sides), in eye widths from the eye's centre. Positive `x` is towards the right of the camera image, positive `y` is down.
- `r_open`, `l_open`: eye height divided by eye width. It drops during a blink.
- `blink_left`, `blink_right`: MediaPipe's blink scores, from 0 to 1, with MediaPipe's own left and right.
- `yaw`, `pitch`, `roll` in degrees, and `tx`, `ty`, `tz`: head position in MediaPipe's units (about cm).
- `r_iris_px_x` and the other `_px_` columns: iris centres in camera pixels.
- `face_w`: distance between the outer eye corners as a share of the image width (larger = closer).
- `gaze_raw_x`, `gaze_raw_y`: estimated gaze on the screen in CSS pixels, from the model named in `model`, before drift correction. Blank before the first calibration and when the eyes are closed.
- `gaze_x`, `gaze_y`: the same after drift correction.
- `gaze_sx`, `gaze_sy`: drift-corrected and smoothed. **Use these for fixations and areas of interest.**
- `head_turn_deg`, `head_dist_change`: how far the head turned (degrees) and how much its distance changed (share) since the last calibration.
- `detect_ms`: how long the face model took for this frame.

In `answers.csv`:

- `chosen` uses the original option letters: `a` is correct, `b` misreads the key sentence, `c` refers to a different part of the text, and `d` has no support in the text. It is blank if unanswered.
- `timed_out` refers to the question page. To see whether reading timed out, use `reading_end` in `events.csv`.
- `skipped` is 1 when the question page was skipped in developer mode.

### For the analysis

- Remove probe and between-passage time from the windows. `probe_open`, `probe_close`, `feedback_shown`, and `between_passages` mark these periods.
- `page_regions` gives the screen position of the text, timer, and score bar. Use it with `gaze_sx` and `gaze_sy` from `gazecloud.csv` (or `gaze.csv` without GazeRecorder) to measure time on the text, the timer, the score bar, and off-screen.
- Blink rate can come from `r_open` and `l_open` or from the blink scores. Both are in `gaze.csv`.
- Also remove drift-check time (`calibration_dot` with `phase` `drift`) and any recalibration (`recalibration` event).
- To try a better gaze model later, refit it from the raw features in `gaze.csv` and the dot positions in `calibration_dot` events (`phase` is `train`, `head`, `test` or `drift`). The fitted models are also saved in `session.json`.
- `analysis/` has the stress model: eye features per 20-second window, and a classifier tested with leave-one-participant-out. See `analysis/GUIDE.md`.

**Do not commit participant data.** Keep videos and CSV files outside this repository.

## Differences from the protocol

The site differs from `Eye_tracking_stress.pdf` in these ways:

| Protocol document | This site | Reason |
|---|---|---|
| About 4 probes per block | 8 per block | Matches the stated timing of one every 2–3 min |
| Mentions a recovery phase | No recovery block | Team decision |
| Harder questions in Block B | Same question source in both blocks | OneStopQA has no easy or hard labels, so stress comes from the countdown and false feedback |
| About 300-word passages | 214–385 words (Elementary level) | Whole paragraphs are kept |

## Before running participants

- [ ] Run the full session and fix any problems found
- [ ] Confirm saving to a folder works, and that the merged video opens in the analysis tools
- [ ] Check the eye tracker with a real face: note the gaze error from the test dots and the tracked frames per second on the study laptop
- [ ] Replace the consent and debrief placeholders with the IRB-approved text
- [ ] Add the Block B messages and false feedback to the IRB materials
- [ ] Decide how to collect the ASRS (the site only stores a score entered by the researcher)
- [ ] Decide whether to add NASA-TLX (not included)
- [ ] Pilot the countdown and confirm Block B stress ratings are clearly higher than Block A

## Files

```
demo/
  index.html              Page shell
  style.css               Layout, shared by both blocks
  app.js                  Session flow, screens, recording, saving, and CONFIG
  gaze.js                 MediaPipe tracking (blinks, head, iris), its gaze model, set-up guide, gaze.csv
  gazecloud.js            GazeRecorder gaze points (GazeCloudAPI), gazecloud.csv
  webgazer-tracker.js     WebGazer gaze points (option), webgazer.csv
  logic.js                Passage assignment, probe timing, time limits, score, CSV,
                          eye features, head pose, gaze model fitting, smoothing
  tests/logic.test.js     Tests for logic.js
  tools/simulate_gaze.js  Old vs new gaze pipeline on simulated data
  tools/replay_session.js Re-fits the gaze model on a recorded session (test and drift dots)
analysis/
  GUIDE.md                Beginner guide to the stress model
  features.py             Eye features per window
  train.py                Trains and tests the stress model (one command)
  make_fake_data.py       Fake sessions, to practise
  passages.js             Reading passages and questions
  tools/build_passages.ps1  Rebuilds passages.js from OneStopQA
```

## Tests

The study logic and the eye-tracking math have tests. With Node.js 18 or newer:

```
node --test demo/tests/logic.test.js
```

## Credits and license

Reading passages and questions come from OneStopQA (Berzak, Malmaud & Levy, 2020, "STARC: Structured Annotations for Reading Comprehension", ACL), based on the OneStopEnglish corpus (Vajjala & Lučić, 2018) of Guardian articles. They are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

We excerpted the passages, removed the annotation tags, and selected one question per paragraph. `demo/passages.js` is shared under the same license.

Gaze points use [GazeRecorder](https://gazerecorder.com/gazecloudapi/) (GazeCloudAPI, free for non-commercial use, loaded from api.gazerecorder.com). The WebGazer option uses [WebGazer.js](https://webgazer.cs.brown.edu/) 3.5.3 (Papoutsaki et al., 2016, IJCAI; GPLv3, LGPLv3 for small users), loaded from cdn.jsdelivr.net at run time and not changed. Eye tracking uses [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker) (Google, Apache License 2.0), loaded from a CDN at run time.

The repository has no license for the rest of the code yet.
