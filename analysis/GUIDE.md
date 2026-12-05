# Analysis guide (for beginners)

Two commands do everything. You do not need AI experience.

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

1. After each session, find the 4 files in the Downloads folder (for example `P01_gaze.csv`,
   `P01_sentences.csv`, `P01_answers.csv`, `P01_session.json`).
2. Put the files of **all** people into **one** folder, for example `my_data`.
3. Run:

```
python features.py my_data
python train.py my_data
```

The results are in `my_data/results/results.md`.

## 4. What the results mean

**Part 1, stress check.** Did people feel more stressed after Part B than after Part A? (Ratings are 0–100%, like Almazrouei et al., 2022.)
If not, the stress did not work, and the other results are hard to explain.

**Part 2, A vs B.** For each feature, the average in Part A and Part B.
"B>A people" = how many people had a higher value in Part B. Examples:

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

**Part 3, AI model.** Can the eye features tell Part A from Part B?
- *Leave-one-person-out*: the model learns from all people but one, then guesses for that one new person.
  This is repeated for every person.
- *AUC*: 0.5 = guessing, 1.0 = perfect. Always compare with the "chance" line.
- "eye features only" is the fair model. "eye + reading time" is easier, because the countdown makes Part B shorter.

**Part 4.** Which features the random forest used most.

## 5. Each feature is made relative to the person

Before the model, every feature is changed to "higher or lower than this person's own average".
People are very different (glasses, light, camera). This step removes those differences.
