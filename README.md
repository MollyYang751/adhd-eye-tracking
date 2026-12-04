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

## The session (about 15 to 20 minutes)

| Step | What happens |
|---|---|
| 1. Welcome | Consent text (put your class text in `app/app.js`, `stepWelcome`) |
| 2. About you | ID, ADHD (yes / think so / no), glasses |
| 3. Camera check | Face in the green box |
| 4. Calibration | Look at 9 dots, then 4 test dots measure the error |
| 5. Stress rating 1 | "How stressed do you feel? 0 to 10" |
| 6. Practice | 1 story |
| 7. **Part A (calm)** | 10 stories. No time limit. No score. |
| 8. Stress rating 2 | 0 to 10 |
| 9. Break + calibration | 30 s rest, then the dots again |
| 10. **Part B (stress)** | 10 other stories, with a **countdown bar** and a **fake score bar** |
| 11. Stress rating 3 | 0 to 10 |
| 12. Last question | "Did you believe the score?" |
| 13. Debrief | Tells the truth about the fake score. **4 data files download.** |

Each story: a dot in the middle (fixes tracker drift) → 3 sentences (press **Space** for the next) →
"What happens next?" with 3 big answer boxes.

**Part B stress:**
- **Countdown bar** at the top. The time limit is 80% of the person's *own* Part A speed, so it always feels tight.
  When time runs out, the next sentence comes, and the top bar says "Too slow!".
- **Fake score bar**: "Your score: 52% · Average: 84%". The score is never above 58%, on purpose.
- More stressors are ready but turned off: mental math, sounds, "your results will be compared".
  Turn them on in `app/config.js` (`math: true`, `sounds: true`, `evaluationMessage: true`).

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

## Data files (4 per person, in the Downloads folder)

| File | One row = | Main columns |
|---|---|---|
| `P01_gaze.csv` | one gaze point (~30 per second) | `t_ms`, `phase`, `part`, `story_id`, `sentence_n`, `gx`, `gy` (gaze, drift-fixed), `eye_open`, `face_x`, `face_y`, `face_w` |
| `P01_sentences.csv` | one sentence | `part`, `duration_ms`, `time_limit_ms`, `timed_out`, `box_left/top/right/bottom` (where the sentence was) |
| `P01_answers.csv` | one question | `correct`, `rt_ms`, `timed_out` |
| `P01_session.json` | the whole session | stress ratings, calibration error, drift checks, settings |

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

## Limits to write in the report

- Part B always comes after Part A, so tiredness can also change Part B.
- The countdown makes Part B reading shorter. So reading time is not a fair stress sign by itself;
  the analysis has an "eye features only" model for this.
- The countdown bar is at the top of the screen and may pull the eyes a little in Part B.
- With 5 people, the smallest possible p value (Wilcoxon) is 0.0625.

## References

- Hutt, S., Wong, A., Papoutsaki, A., Baker, R. S., Gold, J. I., & Mills, C. (2023). Webcam-based eye tracking
  to detect mind wandering and comprehension errors. *Behavior Research Methods, 56*, 1–17.
- Papoutsaki, A., et al. (2016). WebGazer: Scalable webcam eye tracking using user interactions. *IJCAI*.
- Dedovic, K., et al. (2005). The Montreal Imaging Stress Task (MIST). *J Psychiatry Neurosci, 30*(5).
