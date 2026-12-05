# ADHD reading and stress study (v5, one-line version)

A website for our class project. People read short stories **one sentence at a time, in big letters**.
The webcam follows their eyes. We compare **Part A (calm)** with **Part B (stress)**.

- Live site: https://mollyyang751.github.io/adhd-eye-tracking/app/
- Practice run: https://mollyyang751.github.io/adhd-eye-tracking/app/?demo=1
- The old version (v4) is still in `old-v4/` and at `/old-v4/demo/`.

## Why one line and big letters?

Webcam eye trackers are not exact. WebGazer is off by about 4 degrees
(Papoutsaki et al., 2016), which is about **150 pixels** on a laptop. A normal line of text is
only about 30 pixels tall. So with a paragraph, we cannot tell which line someone reads.

With **one short sentence in the middle, in big letters**, we only ask:
"Is the gaze on the sentence or not, and how does it move?"
Hutt et al. (2023, *Behavior Research Methods*) used the same idea: one sentence per screen,
big areas, and simple gaze features.

## The session (about 20 to 25 minutes)

| Step | What happens |
|---|---|
| 1. Welcome | Consent text (put your class text in `app/app.js`, `stepWelcome`) |
| 2. About you | ID, ADHD (yes / think so / no), glasses |
| 3. Camera check | Face in the green box |
| 4. Calibration | Look at 9 dots, then 4 test dots measure the error. **Repeats until the error is 150 px or less** (up to 5 tries) |
| 5. Stress rating 1 | "How stressed do you feel right now?" 0–100% |
| 6. Practice | 1 story |
| 7. **Part A (calm)** | 12 stories. No time limit. No feedback. |
| 8. Stress rating 2 | "Looking back…" about Part A, 0–100% |
| 9. Break + calibration | 30 s rest, then the dots again |
| 10. **Part B (stress)** | 12 other stories in 4 blocks: warning, countdown, answer feedback, block messages |
| 11. Stress rating 3 | "Looking back…" about Part B, 0–100% |
| 11b. **Part C (calm again)** | 3 more stories, no time limit, no feedback (checks tiredness) |
| 11c. Stress rating 4 | "Looking back…" about Part C, 0–100% |
| 12. Last question | "Did you believe the score?" |
| 13. Debrief | Tells the truth: the comparison was not real. **The 4 data files are sent to your Google Drive** (if that fails, they download). |

Each story: a dot in the middle (fixes tracker drift) → 3 sentences (press **Space** for the next) →
"What happens next?" with 3 big answer boxes.

**Part B stress follows a published method:** Almazrouei, Morgan & Dror (2022), *A method to induce stress
in human subjects in online research environments*, Behavior Research Methods 55(5), 2575–2582.
In their study, the stress group felt much more stressed than the calm group (stress rating 73% vs 31%).

| Their stress group | Our Part B |
|---|---|
| Warning: performance is being monitored | Same: "your performance in this part is being monitored and recorded" |
| Questions with a time limit | Countdown bar on each sentence (115% of the person's own median Part A reading speed: tight, but most sentences fit) and question (at least 6 s) |
| Feedback after each answer: grey "OK", red "wrong", red "time out" | Same: grey **OK**, red **Wrong**, red **Time out** |
| 3 blocks of 8 questions | 4 blocks of 3 stories |
| After each block: 3 of 8 or fewer correct → a message comparing them with other participants; else a neutral message | Same rule (37.5% or fewer correct): "This is lower than most other participants." Else: "Please continue with the next block." |
| Calm group: same kind of questions, no time limit, no feedback | Our Part A |
| Stress rating 0–100%: "Looking back, how stressed did you feel…?" | Same, after Part A and after Part B (plus one at the start) |

Differences from the paper (say these in the report): their study compared two different groups of people;
we compare Part A and Part B in the same person. Their tasks were math and general knowledge questions; ours are
reading stories. They also used the STAI anxiety questionnaire; we left it out because it is copyrighted.
The exact wording of their messages is in their supplementary file; our wording is close, but not copied.

Extra stressors that are **not** in the paper are ready but turned off in `app/config.js`:
a fake score bar, mental math, sounds, and a "your results will be compared" message.

There are two story lists in `app/stories.js`: **easy** (`STORIES`) and **hard** (`HARD_STORIES`,
TOEFL-style words, longer sentences, and 3 answers that all sound possible at first).
`partAStories` and `partBStories` in `app/config.js` choose the list for each part.
When both parts use the same list, it is split in two differently for each person (mixed by their ID),
so the two parts are equally hard on average.

## Settings in the address

Add them after `?`, and join them with `&`. Example: `app/?demo=1&showgaze=1`

| Setting | What it does |
|---|---|
| `demo=1` | Short run: 3 stories per part |
| `showgaze=1` | Red dot where the tracker thinks you look. **Never with participants.** |
| `mouse=1` | No camera. The mouse is the fake gaze. For testing only. |
| `skip=1` | A "Skip" button on each page. For testing only. |

All other settings (number of stories, font size, time limits, stressors) are in **`app/config.js`**.

## Files

```
app/
  index.html   the page
  config.js    ALL settings
  stories.js   the stories (write new ones here)
  tracker.js   eye tracker (WebGazer) + blinks + head
  app.js       the study steps, in order
  style.css    the look
analysis/
  GUIDE.md     how to run the analysis (start here)
  features.py  step 1: raw files -> features.csv
  train.py     step 2: compare A vs B, and the AI model
  make_fake_data.py  fake data for practice
```

## Data files (4 per person, sent to your Google Drive)

At the end, the app sends the 4 files to the folder **"ADHD eye tracking data"** in your Google Drive
(one folder per session). Setup: **[google-drive/SETUP.md](google-drive/SETUP.md)** (one time, about 5 minutes).
If sending fails, or `uploadUrl` in `app/config.js` is empty, the files download on the participant's computer instead.
For your own tests, add `nosend=1` to the address.


| File | One row = | Main columns |
|---|---|---|
| `P01_gaze.csv` | one gaze point (~30 per second) | `t_ms`, `phase`, `part`, `story_id`, `sentence_n`, `gx`, `gy` (gaze, drift-fixed), `eye_open`, `face_x`, `face_y`, `face_w` |
| `P01_sentences.csv` | one sentence | `part`, `duration_ms`, `time_limit_ms`, `timed_out`, `box_left/top/right/bottom` (where the sentence was) |
| `P01_answers.csv` | one question | `correct`, `rt_ms`, `timed_out` |
| `P01_session.json` | the whole session | stress ratings (0–100: start, after A, B, C), Part B block results (`blocks`), calibration error, drift checks, settings |

The webcam video is **not** saved. Everything runs in the browser.

## Eye tracker

[WebGazer](https://webgazer.cs.brown.edu/) 3.5.3, the same as in Hutt et al. (2023). Free, no sign-up,
no video leaves the computer. It needs the website address (https), not a file opened on the laptop.
Blinks and head movement come from the same face model inside WebGazer.

## What is tested

- The whole session runs from start to end with mouse gaze (`?mouse=1`), and all 4 files download.
- WebGazer starts, finds the face, and saves gaze, eye openness and head data, tested with the DEMO01 video
  as a fake camera.
- **Not yet tested with a real person looking at the dots.** Please do one practice run yourself first
  (with `?demo=1&showgaze=1`) and check the calibration error.
- The analysis runs on fake data (`make_fake_data.py`) and on one test session.

## Why Part C?

Part B always comes after Part A. So if the eyes change in Part B, a professor can ask:
"Was it stress, or were they just tired?" Part C answers this. It is calm again, like Part A.
- The eyes go **back to normal** in C → the Part B change was probably **stress**.
- The eyes **stay changed** in C → it was probably **tiredness**.

## Calibration goal

Each calibration repeats until the error is **150 px or less** (about 4 degrees, the usual WebGazer accuracy).
Between tries, the participant sees simple tips (light in front, sit still, look at the dot center).
After 5 tries the study continues anyway, so nobody gets stuck, and `calibration_1_passed` /
`calibration_2_passed` = false is saved in `session.json`. Change the numbers in `app/config.js`
(`calibrationTargetPx`, `calibrationMaxTries`).

## Exclusion rule (decided before data collection)

A person is **removed from the analysis** if the final calibration error is **above 200 px**
in any calibration round (the last try of round 1 and of round 2 counts).
`analysis/features.py` applies this rule and lists removed people in `excluded.csv`.
Write this rule in your report as decided **before** looking at the results. Do not change it later.

## Limits to write in the report

- Part B always comes after Part A. Part C (calm again) helps check tiredness, but does not fully remove the order effect.
- **The timer changes reading itself.** Rushing changes eye movements even without stress. So reading time,
  and maybe some eye features, change partly because of the time limit. The analysis has an
  "eye features only" model, but this limit stays.
- The countdown bar is at the top of the screen and may pull the eyes a little in Part B.
- People do the study at home alone, so light and posture are not controlled (see the exclusion rule).
- With 5 people, the smallest possible p value (Wilcoxon) is 0.0625. 6 or more people are better.
- The stress method is adapted from Almazrouei et al. (2022), not copied (see the table above).

## References

- Almazrouei, M. A., Morgan, R. M., & Dror, I. E. (2022). A method to induce stress in human subjects in online
  research environments. *Behavior Research Methods, 55*(5), 2575–2582. https://doi.org/10.3758/s13428-022-01915-3

- Hutt, S., Wong, A., Papoutsaki, A., Baker, R. S., Gold, J. I., & Mills, C. (2023). Webcam-based eye tracking
  to detect mind wandering and comprehension errors. *Behavior Research Methods, 56*, 1–17.
- Papoutsaki, A., et al. (2016). WebGazer: Scalable webcam eye tracking using user interactions. *IJCAI*.
- Dedovic, K., et al. (2005). The Montreal Imaging Stress Task (MIST). *J Psychiatry Neurosci, 30*(5).
