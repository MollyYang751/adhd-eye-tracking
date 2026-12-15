# Analysis guide (for beginners)

Two commands do everything. You do not need AI experience.

## 0. Easiest way: Google Colab (no install, reads your Drive)

1. Go to **https://colab.research.google.com**
2. Click **File → Upload notebook**. Choose `adhd_analysis_colab.ipynb`.
3. Press ▶ on each box, from top to bottom. (Or **Runtime → Run all**.)
4. When it asks, allow access to your Google Drive.
5. At the end, a `results.zip` downloads. Open `results.md`.

The notebook only **copies** your Drive files. It does not change your Drive.
When more people finish, run it again. New people are found automatically.

To leave out a person (for example a test run), write the ID in Step 2: `LEAVE_OUT = 'P1234'`.

The rest of this guide is for running on your own computer.

## 1. Install (only once)

Install Python 3.9 or newer. Open a terminal in this `analysis` folder and type:

```
pip install -r requirements.txt
```

## 2. Practice with fake data

```
python make_fake_data.py fake_data --people 6
python features.py fake_data
python train.py fake_data
```

**Never report results from fake data.** The fake data is made to be easy, so the scores look too good.

## 3. Your real data

1. After each session, find the 5 files in your Google Drive (folder "ADHD eye tracking data") or in the Downloads folder (for example `P01_gaze.csv`,
   `P01_sentences.csv`, `P01_answers.csv`, `P01_words.csv`, `P01_session.json`).
2. Put the files of **all** people into **one** folder, for example `my_data`.
3. Run:

```
python features.py my_data
python train.py my_data
```

The results are in `my_data/results/results.md`.

## 4. What the results mean

**Part 1, stress check.** Did people feel more stressed after the stress parts (B1, B2) than after the calm parts (A1, A2, A3)? (Ratings are 0–100%, like Almazrouei et al., 2022.)
If not, the stress did not work, and the other results are hard to explain.

**Part 1b, distraction check.** After each part, people said how distracted they were (0–100%).
Did they feel more distracted in the stress parts? This also helps explain the eye features: for example,
less time on the sentence together with a high distraction rating.

**Exclusion rule (first).** `features.py` removes anyone whose final calibration error is above
200 px. The removed people are listed in `my_data/excluded.csv` and at the top of the results.
This rule was set before data collection. Do not change it after you see the results.

**Part 2, calm vs stress.** For each feature, the average in all calm parts and in all stress parts.
"people stress higher" = how many people had a higher value in the stress parts. Examples:

| Feature | Meaning |
|---|---|
| `on_sentence` | part of the time the gaze is on the sentence (with a big margin) |
| `off_screen` | part of the time the gaze is off the screen |
| `dist_from_line_y` | how far above or below the line the gaze is |
| `dispersion` | how spread out the gaze is |
| `left_to_right` | 1 = the gaze moves smoothly left to right, like reading |
| `big_jumps_per_s` | big, fast gaze jumps per second |
| `blinks_per_min` | blinks per minute |
| `head_move` | how much the head moves |
| `words_reached` | part of the words in the sentence that got at least one gaze point (from `P01_words.csv`) |
| `last_word_reached` | 1 = the eyes got to the last word |
| `on_words` | part of the time the gaze is on or near a word |

Word features are coarse: webcam gaze is off by about 150 px, which is 1–2 words.

**Part 2b and 2c, recovery (B1 vs A2, B2 vs A3).** After each stress part comes a calm part. If a feature
changed in the stress part and goes **back** in the next calm part, the change was probably stress, not tiredness.

**Part 2d, A1 vs A3 (tiredness check).** Both are calm (start and end). If they are similar, tiredness did not change the eyes much.

**Quality check (`quality.csv`).** One row per person: minutes, calibration error, reading speed
(words per minute), how many stress sentences timed out, % correct, and the stress ratings.
The `warnings` column flags strange data, for example "reads too fast to be real reading".
You decide if that person stays in. Write your reason in the report.

**Part 3b, easier test inside each person.** Works with only 1 person. The model hides some stories
and guesses them for the same person. Good to show early, but report Part 3 as the main result.

**Part 3, AI model.** (Uses all 5 parts.) Can the eye features tell calm parts from stress parts?
- *Leave-one-person-out*: the model learns from all people but one, then guesses for that one new person.
  This is repeated for every person.
- *AUC*: 0.5 = guessing, 1.0 = perfect. Always compare with the "chance" line.
- "eye features only" is the fair model. "eye + reading time" is easier, because the countdown makes the stress parts shorter.

**Part 4.** Which features the random forest used most.

## 5. Each feature is made relative to the person

Before the model, every feature is changed to "higher or lower than this person's own average".
People are very different (glasses, light, camera). This step removes those differences.

## 6. Eye-only features (added 2026-12-14)

`eye_features.py` makes features from the **eyes only** (no face size, no head movement).
It finds fixations (the eyes stay still for 100 ms or more) and saccades (jumps between fixations).

```
python eye_features.py my_data
```

It writes `my_data/eye_features.csv`: gaze speed, fixation length, fixations per second,
saccade size, backward jumps, up-down jumps, distance from the sentence, and time on the sentence.
We used this because the first model mostly used face size (people lean in when stressed),
and we wanted to know what the **eyes** do.
