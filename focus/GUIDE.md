# Focus Timer prototype: guide

**The idea:** the webcam watches your eyes while you read. When the AI thinks you are
**distracted**, a short **focus sprint** starts: a timer bar on the next 3 sentences.
A little time pressure helped focus in our study, so the sprint adds mild pressure.

- Try it (fake gaze with the mouse, no camera): https://mollyyang751.github.io/adhd-eye-tracking/focus/?demo=1&mouse=1
- Real use (webcam): https://mollyyang751.github.io/adhd-eye-tracking/focus/
- Short demo for class (webcam, 2 min session): https://mollyyang751.github.io/adhd-eye-tracking/focus/?demo=1

(The links work after the code is merged into `main`. GitHub Pages can take ~10 minutes to update.)

## 1. Steps in the app

| Step | What happens | Time |
|---|---|---|
| 1. Camera + calibration | Same as the study: 9 dots, then 4 test dots | 1 min |
| 2. Teach the AI (1 of 2) | Read 4 stories normally (Space after each sentence). = **"focused"** examples. Also measures your normal reading speed. | ~1.5 min |
| 3. Teach the AI (2 of 2) | 20 s **look away** (room, phone) + 20 s **daydream** (eyes on screen, do not read). = **"distracted"** examples. A sound plays at the end. | 40 s |
| 4. Model result | Accuracy and AUC on data the model did not see, and which features matter most. You can record the training again. | |
| 5. Focus session | Read stories for 10 minutes (you can change this). A small **meter** (top left) shows the AI's opinion live. If the AI sees distraction for 4 seconds in a row → **focus sprint**. After the sprint: "Were you distracted?" Yes / No. | 10 min |
| 6. Summary | % of time focused, number of sprints, questions correct, a timeline chart. **Download data** button. | |

Nothing is sent anywhere. Data is only saved if you press "Download data".

## 2. The AI part (what to explain in class)

1. **Features** (`focus/ai.js`, `windowFeatures`). Every second, the app looks at the last
   3 seconds of gaze points and makes 7 numbers. **Eye gaze only** (no face size, no head):

   | Feature | Meaning |
   |---|---|
   | gaze_lost | part of the time with no gaze (eyes not found, e.g. looking away) |
   | off_text | part of the gaze points outside the sentence (+120 px margin) |
   | off_screen | part of the gaze points outside the screen |
   | gaze_speed | median eye movement speed (px/s) |
   | x_spread, y_spread | how spread out the gaze is (standard deviation) |
   | reading_steps | part of the eye steps that are small and go left → right (reading) |

2. **Per-person baseline.** Each feature is turned into a z-score with **your own focused data**
   (0 = "like my normal focused self"). Why per person? In our study, a model trained on other
   people did not work on a new person, but a model for one person worked much better.

3. **Model: random forest** (60 small decision trees, depth 5), trained in the browser in about
   1 second. Logistic regression is also tested, only to compare.

4. **Check:** 5-fold cross-validation **in time blocks** (not random rows, because windows next to
   each other are almost the same). Shows accuracy and AUC.

5. **Decision rule:** the model's score is smoothed (`smoothing: 0.35`). If the smoothed score is
   over `threshold: 0.6` for `triggerSeconds: 4` checks in a row → sprint. After a sprint, no new
   sprint for 45 s (`cooldownMs`).

6. **The sprint (mild pressure):** time limit per sentence = **115% of your own normal reading
   speed** (from step 2), at least 2.5 s. Same rule as the stress parts in our study.

All settings are at the top of `focus/focus.js` (`SETTINGS`).

## 3. Settings in the web address

| Add | What it does |
|---|---|
| `?demo=1` | short version (2 training stories, 12 s distraction parts, 2 min session) |
| `?mouse=1` | no camera: the mouse is the fake gaze. Move it off the text to "be distracted". For testing only. |
| `?nudge=0` | **control mode**: the AI detects and saves, but no sprint is shown |
| `?showgaze=1` | red dot where the tracker thinks you look |
| `?meter=0` | hide the live meter |

Join them with `&`, e.g. `?demo=1&mouse=1`.

## 4. How to test it (a small experiment, if you have time)

1. Each person does **two sessions** (for example 5 minutes each): one normal, one with `?nudge=0`.
   Change the order for half of the people.
2. Press **Download data** at the end of each session. Put all files in one folder.
3. Run the check script (on your computer or in Colab):
   ```
   pip install pandas scikit-learn
   python focus/analysis/evaluate.py MY_DATA_FOLDER --out results
   ```
4. It makes these tables:
   - `model_check.csv`: AUC of the per-person model (random forest and logistic), also split
     into "look away" and "daydream". (Daydreaming with eyes on the screen is probably much
     harder to see than looking away.)
   - `new_person.csv`: a model trained on the other people (needs 2+ people).
   - `sessions.csv`: % time distracted, sprints, sprint sentences in time, reading speed in and
     out of sprints, questions correct, and how often the user said "yes, I was distracted"
     (`ai_right_pct` = how often the AI's alarm was right, by the user's own answer).
   - `nudge_vs_control.csv`: sessions with the timer vs without.

## 5. Limits (good to say honestly)

- The "distracted" training examples are **acted** (we ask people to look away or daydream).
  Real distraction can look different.
- Webcam gaze is off by about 150 px, so the app can tell "on the sentence or not", not which word.
- The "were you distracted?" answers come **after** the sprint, so people may not remember well.
- `?mouse=1` is only for testing the app. It does not test the AI on real eyes.

## 6. Files

| File | What |
|---|---|
| `focus/index.html`, `focus/focus.css` | the page (uses the study's `app/style.css`, `app/tracker.js`, `app/stories.js`) |
| `focus/focus.js` | the steps, the sprint timer, the summary, saving |
| `focus/ai.js` | **the AI**: features, random forest, logistic regression, cross-validation |
| `focus/tests/test_ai.js` | tests for the AI (`node focus/tests/test_ai.js`) |
| `focus/analysis/evaluate.py` | checks the downloaded data |

Downloaded files (`ID` = F + 4 letters): `ID_focus_windows.csv` (one row per second: features,
label or AI score), `_sentences.csv`, `_answers.csv`, `_feedback.csv`, `_events.csv`,
`_gaze.csv` (raw gaze), `_session.json` (settings + trained model).

**AI use note:** the code in `focus/` was written with Claude (AI). Per the course policy, say
this in your acknowledgment. The report text and the results (from your own runs) should be yours.
