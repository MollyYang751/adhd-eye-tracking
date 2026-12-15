# ADHD, stress and eye movements: a webcam eye-tracking study

Class project for **Mobile Health: Sensing, AI, and Human-Centered Design** (Columbia, Fall 2026).

**Question:** when people feel stressed while reading, do their eyes move differently?
And can a simple AI tell calm reading from stressed reading, using only a normal webcam?

**Short answer (5 people):** stress changed posture more than the eyes. People leaned closer to the screen.
The eyes were a little **slower and more fixed**, not more chaotic. An AI with all features was a bit better
than guessing (AUC 0.69). With eye features only, it was close to guessing. See [`results/`](results/).

## What is in this repo

| Folder | What it is |
|---|---|
| [`app/`](app/) | The study website (webcam eye tracking, 5 parts: calm, stress, calm, stress, calm). Live: https://mollyyang751.github.io/adhd-eye-tracking/app/ |
| [`focus/`](focus/) | **Focus Timer prototype**: AI notices distraction from your gaze and starts a short focus sprint. Live: https://mollyyang751.github.io/adhd-eye-tracking/focus/ |
| [`analysis/`](analysis/) | Python code + Google Colab notebook: features, AI models, beginner guide ([GUIDE.md](analysis/GUIDE.md)) |
| [`results/`](results/) | Group results and charts from the final presentation (no raw data) |
| [`project-log/`](project-log/) | Short summaries of every work session: what we tried, what we decided, and why |
| [`google-drive/`](google-drive/) | Script that saves study data to the researcher's Google Drive |
| [`images/`](images/) | Screenshots of the apps and the recruiting picture |
| [`old-v4/`](old-v4/) | Older version of the app (paragraph reading, before the redesign) |

Older app versions are also in this repo's branches and pull requests (PR 1 to PR 15).

## Privacy

- **No raw data** (gaze files, session files) and no per-person tables are in this repo.
- Participants were anonymous (random IDs like `P7K3Q`). No names, no video. Video stays on the participant's computer.
- Reference papers are cited, not uploaded (copyright).

## AI use

We used Claude (an AI assistant by Anthropic) to help write code, analysis scripts and the project-log summaries.
The study design decisions were made by the team. See [`project-log/`](project-log/) for details.

---

# Study app details (v6, one-line version)

A website for our class project. People read short stories **one sentence at a time, in big letters**.
The webcam follows their eyes. There are **5 parts: calm, stress, calm, stress, calm**. We compare the calm parts with the stress parts.

- Live site: https://mollyyang751.github.io/adhd-eye-tracking/app/
- Practice run: https://mollyyang751.github.io/adhd-eye-tracking/app/?demo=1
- The old version (v4) is still in `old-v4/` and at `/old-v4/demo/`.
- **New: Focus Timer prototype** (eye tracking + AI detects distraction, then a short timer helps you focus): https://mollyyang751.github.io/adhd-eye-tracking/focus/ . See `focus/GUIDE.md`.

## Why one line and big letters?

Webcam eye trackers are not exact. WebGazer is off by about 4 degrees
(Papoutsaki et al., 2016), which is about **150 pixels** on a laptop. A normal line of text is
only about 30 pixels tall. So with a paragraph, we cannot tell which line someone reads.

With **one short sentence in the middle, in big letters**, we only ask:
"Is the gaze on the sentence or not, and how does it move?"
Hutt et al. (2023, *Behavior Research Methods*) used the same idea: one sentence per screen,
big areas, and simple gaze features.

## The session (about 30 to 35 minutes)

| Step | What happens |
|---|---|
| 1. Welcome | Consent text (put your class text in `app/app.js`, `stepWelcome`) |
| 2. About you | ID is made **automatically** (P + 4 random letters/numbers, e.g. `P7K3Q`; `D…` in demo mode), shown here and at the end. ADHD (yes / think so / no), glasses. To choose an ID yourself, add `id=P05` to the address. |
| 3. Camera check | Face in the green box |
| 4. Calibration | Look at 9 dots, then 4 test dots measure the error. **Repeats until the error is 150 px or less** (up to 5 tries) |
| 5. Stress rating | "How stressed do you feel right now?" 0–100% |
| 6. Practice | 1 story |
| 7. **Part 1 (calm, A1)** | 12 stories. No time limit. No feedback. |
| 8. **Part 2 (stress, B1)** | 12 other stories in 4 blocks: warning, countdown, answer feedback, block messages |
| 9. **Part 3 (calm, A2)** | 12 stories, like Part 1 |
| 10. Calibration again | The dots again, in the middle of the session |
| 11. **Part 4 (stress, B2)** | 12 stories, like Part 2 |
| 12. **Part 5 (calm, A3)** | 12 stories, like Part 1 |
| After each part | "Looking back, how stressed did you feel…?" 0–100%, then "Looking back, how distracted were you…?" 0–100% (0 = fully focused, 100 = mind on other things all the time), then a 20 s break |
| 13. Last question | "Did you believe the score?" |
| 14. Debrief | Tells the truth: the comparison was not real. **The 5 data files are sent to your Google Drive** (if that fails, they download). |

Time per part (from the first real test): a calm story takes about 13–20 s and a stress story about 20 s,
so one part is about 3–5 minutes. All 60 stories are used (5 parts × 12). Change `storiesPerPart`,
`partOrder`, `breakBetweenPartsMs` and `recalibrateAfterPart` in `app/config.js`.

**Why 5 alternating parts?** If stress always came after calm (A then B), a change in the eyes could be
stress **or** just tiredness (order effect). With calm–stress–calm–stress–calm, every stress part has a calm part
before and after it, and calm parts are spread over the whole session. Similar designs alternate rest and stress
blocks of a few minutes, for example the MIST (Dedovic et al., 2005).

Each story: a dot in the middle (fixes tracker drift) → 3 sentences (press **Space** for the next) →
"What happens next?" with 3 big answer boxes.

**The stress parts follow a published method:** Almazrouei, Morgan & Dror (2022), *A method to induce stress
in human subjects in online research environments*, Behavior Research Methods 55(5), 2575–2582.
In their study, the stress group felt much more stressed than the calm group (stress rating 73% vs 31%).

| Their stress group | Our stress parts (Parts 2 and 4) |
|---|---|
| Warning: performance is being monitored | Same, made hard to miss: before each stress part, a big red screen alone: "Your performance in Part N is being monitored and recorded", plus "Your behavior will be monitored by the researcher", "Your responses will be recorded", "Your speed and your answers will be checked". The button works only after 4 s (`monitoringNoticeMs`). The debrief says nobody watched live. |
| Questions with a time limit | Countdown bar on each sentence (115% of the person's own median reading speed in the calm parts before: tight, but most sentences fit) and question (at least 6 s) |
| Feedback after each answer: grey "OK", red "wrong", red "time out" | Same: grey **OK**, red **Wrong**, red **Time out** |
| 3 blocks of 8 questions | 4 blocks of 3 stories in each stress part |
| After each block: 3 of 8 or fewer correct → a message comparing them with other participants; else a neutral message | Same rule (37.5% or fewer correct): "This is lower than most other participants." Else: "Please continue with the next block." |
| Calm group: same kind of questions, no time limit, no feedback | Our calm parts (Parts 1, 3, 5) |
| Stress rating 0–100%: "Looking back, how stressed did you feel…?" | Same, after every part (plus one at the start) |

Differences from the paper (say these in the report): their study compared two different groups of people;
we compare calm and stress parts in the same person. Their tasks were math and general knowledge questions; ours are
reading stories. They also used the STAI anxiety questionnaire; we left it out because it is copyrighted.
The exact wording of their messages is in their supplementary file; our wording is close, but not copied.

Extra stressors that are **not** in the paper are ready but turned off in `app/config.js`:
a fake score bar, mental math, sounds, and a "your results will be compared" message.

There are two story lists in `app/stories.js`: **easy** (`STORIES`, 20) and **hard** (`HARD_STORIES`, 60,
TOEFL-style words, longer sentences, and 3 answers that all sound possible at first).
`storyList` in `app/config.js` chooses the list. It is mixed differently for each person (by their ID)
and split into the 5 parts, so the parts are equally hard on average.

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

## Data files (5 per person, sent to your Google Drive)

At the end, the app sends the 5 files to the folder **"ADHD eye tracking data"** in your Google Drive
(one folder per session). Setup: **[google-drive/SETUP.md](google-drive/SETUP.md)** (one time, about 5 minutes).
If sending fails, or `uploadUrl` in `app/config.js` is empty, the files download on the participant's computer instead.
For your own tests, add `nosend=1` to the address.

**Local copy and safety copy:**
- At the end, the 5 files are **also downloaded** on the participant's computer, even when sending worked
  (`alwaysDownload` in `app/config.js`).
- During the study, the data is saved **in the browser** after every story (IndexedDB).
  Closing or reloading the page first asks "Leave site?".
- If someone closes the page early anyway, the next time the study page is opened **on the same computer and browser**,
  it shows "Unfinished session found" with **Send to the researcher** / **Download the files**.
  These files are named `P01_unfinished_...`.
- A web page cannot download files by itself at the moment the page is closed (browsers block this),
  so the unfinished data is only recovered when the page is opened again on that computer.


| File | One row = | Main columns |
|---|---|---|
| `P01_gaze.csv` | one gaze point (~30 per second) | `t_ms`, `phase`, `part`, `story_id`, `sentence_n`, `gx`, `gy` (gaze, drift-fixed), `eye_open`, `face_x`, `face_y`, `face_w` |
| `P01_sentences.csv` | one sentence | `part` (A1, B1, A2, B2, A3; A = calm, B = stress), `duration_ms`, `time_limit_ms`, `timed_out`, `box_left/top/right/bottom` (where the sentence was) |
| `P01_answers.csv` | one question | `correct`, `rt_ms`, `timed_out` |
| `P01_words.csv` | one word on one sentence screen | `part`, `story_id`, `sentence_n`, `word_n`, `word`, `left`, `top`, `right`, `bottom` (where the word was, in screen pixels, the same pixels as `gx`, `gy` in the gaze file) |
| `P01_session.json` | the whole session | stress ratings (0–100: start, after_A1, after_B1, after_A2, after_B2, after_A3), distraction ratings (`distraction`: after each part, 0–100), stress part block results (`blocks`), `parts`, `story_order`, calibration error, drift checks, settings |

The webcam video is **not** saved. Everything runs in the browser.

## Eye tracker

[WebGazer](https://webgazer.cs.brown.edu/) 3.5.3, the same as in Hutt et al. (2023). Free, no sign-up,
no video leaves the computer. It needs the website address (https), not a file opened on the laptop.
Blinks and head movement come from the same face model inside WebGazer.

## What is tested

- The whole session runs from start to end with mouse gaze (`?mouse=1`), and all 5 files download.
- WebGazer starts, finds the face, and saves gaze, eye openness and head data, tested with the DEMO01 video
  as a fake camera.
- **Not yet tested with a real person looking at the dots.** Please do one practice run yourself first
  (with `?demo=1&showgaze=1`) and check the calibration error.
- The analysis runs on fake data (`make_fake_data.py`) and on one test session.

## How the analysis uses the 5 parts

- **Self-report:** stress and distraction ratings after each part, stress parts vs calm parts.
- **Calm vs stress:** all calm parts (A1, A2, A3) against both stress parts (B1, B2).
- **Recovery:** B1 vs A2 and B2 vs A3. If the eyes go **back to normal** in the next calm part, the change was probably **stress**.
- **Tiredness:** A1 vs A3 (both calm, start and end). If they are similar, tiredness did not change the eyes much.

## Calibration goal

Each calibration repeats until the error is **150 px or less** (about 4 degrees, the usual WebGazer accuracy).
Between tries, the participant sees simple tips (light in front, sit still, look at the dot center).
After 5 tries the study continues anyway, so nobody gets stuck, and `calibration_1_passed` /
`calibration_2_passed` = false is saved in `session.json`. Change the numbers in `app/config.js`
(`calibrationTargetPx`, `calibrationMaxTries`).

## Exclusion rule (decided before data collection)

A person is **removed from the analysis** if the final calibration error is **above 200 px**
in any calibration round (the last try of round 1 and of round 2 counts; round 2 is before Part 4).
`analysis/features.py` applies this rule and lists removed people in `excluded.csv`.
Write this rule in your report as decided **before** looking at the results. Do not change it later.

## Limits to write in the report

- The order is always the same (calm first). Alternating parts reduce the order effect, but stress may carry over a little into the next calm part (the 20 s break and the rating help).
- **The timer changes reading itself.** Rushing changes eye movements even without stress. So reading time,
  and maybe some eye features, change partly because of the time limit. The analysis has an
  "eye features only" model, but this limit stays.
- The countdown bar is at the top of the screen and may pull the eyes a little in the stress parts.
- People do the study at home alone, so light and posture are not controlled (see the exclusion rule).
- With 5 people, the smallest possible p value (Wilcoxon) is 0.0625. 6 or more people are better.
- The stress method is adapted from Almazrouei et al. (2022), not copied (see the table above).
- The distraction rating is a simple self-made question ("Looking back, how distracted were you…?"), not a validated scale. People may not notice all of their mind wandering.

## References

- Almazrouei, M. A., Morgan, R. M., & Dror, I. E. (2022). A method to induce stress in human subjects in online
  research environments. *Behavior Research Methods, 55*(5), 2575–2582. https://doi.org/10.3758/s13428-022-01915-3

- Hutt, S., Wong, A., Papoutsaki, A., Baker, R. S., Gold, J. I., & Mills, C. (2023). Webcam-based eye tracking
  to detect mind wandering and comprehension errors. *Behavior Research Methods, 56*, 1–17.
- Papoutsaki, A., et al. (2016). WebGazer: Scalable webcam eye tracking using user interactions. *IJCAI*.
- Dedovic, K., et al. (2005). The Montreal Imaging Stress Task (MIST). *J Psychiatry Neurosci, 30*(5).
