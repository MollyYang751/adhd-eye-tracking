# How to train the stress model (beginner guide)

You do not need any experience with AI to run this. One command does everything.

## 1. Install (once)

You need Python 3.9 or newer. Open a terminal in this `analysis` folder and run:

```
pip install -r requirements.txt
```

## 2. Try it on fake data first

This makes 5 fake participants, so you can see what the output looks like.

```
python make_fake_data.py fake_data --people 5
python train.py fake_data
```

**Never report results from fake data.** It is only for practice.

## 3. Put your real data in one folder

Make one folder per participant. Put that person's files inside.

```
my_data/
  P01/   gaze.csv  events.csv  probes.csv  session.json  ...
  P02/   ...
  P03/   ...
```

The files can also have the ID in front, like `P01_gaze.csv`. That is fine.

If `gazecloud.csv` is there (GazeRecorder), the gaze features use it. Blink and head features always use `gaze.csv` (MediaPipe). The script prints which one it used.

## 4. Run the model

```
python train.py my_data
```

The results are printed, and saved in the folder `results/`.

## 5. What each step does

| Step | What happens | Simple words |
|---|---|---|
| Windows | Reading and question time is cut into 20-second pieces. Probe pop-ups, feedback screens and calibration are removed. | Each piece is one "example" for the model. |
| Features | For each piece: blink rate, blink length, eye openness, fixation rate and length, saccade rate and size, how spread out the gaze is, time off screen, head movement. | Numbers that describe the eyes in that minute. |
| Labels | Block A pieces = calm (0). Block B pieces = stress (1). The stress slider (0–100) is kept too. | The "right answer" the model learns. |
| Per-person scaling | Each feature is compared with the same person's own average. | People blink differently. We look at *changes* in each person. |
| Model | Logistic regression (a simple weighted sum) and random forest (many small decision trees). | Two common, simple models. |
| Testing (LOPO) | Train on 4 people, test on the 5th. Repeat 5 times. | Shows if it works for a **new** person. |
| Permutation test | Swap the labels on purpose and train again. | Checks if the result could be luck. |

## 6. How to read the results

- **Block B minus Block A:** for each feature, did it go up or down under stress, and for how many people. "Higher in B for 5 of 5 people" is a strong sign.
- **Accuracy:** share of windows the model got right. **0.50 = guessing.**
- **Balanced accuracy:** the same, but fair when there are more calm than stress windows.
- **AUC:** 0.5 = guessing, 1.0 = perfect. Above 0.7 is good for this kind of study.
- **Spearman r with VAS:** does the model's stress score go up when people *say* they are more stressed? Positive r is good.
- **Permutation p:** below 0.05 means "probably not luck".
  **Important:** with only 5 people, the smallest possible p is 0.0625. So with 5 people this test can never go below 0.05. With 6 people it can (0.031). This is a reason to test 6 people if you can.
- **Most useful features:** which eye features the random forest used most.

## 7. Files in `results/`

- `lopo_results.csv`: accuracy and AUC for each held-out person.
- `windows_with_predictions.csv`: every window, its features, and the model's stress score.
- `feature_importance.csv`: the most useful features.

## 8. Optional extra: a foundation model (MOMENT)

This is **not needed** for the class. Try it only if you have time.

MOMENT is a pretrained model for time series. We keep it frozen. It turns each minute of eye signals into a list of numbers (an "embedding"), and a small logistic regression learns from those.

It needs PyTorch and is easiest in Google Colab:

```
pip install momentfm
python train.py my_data --moment
```

Note: this part was written but not tested yet, because the model could not be downloaded in our test setup. If it fails, skip it. The main results do not depend on it.

## 9. Change the settings

At the top of `features.py`:

- `WINDOW_S = 20`: window length in seconds. Each block is only about 5 minutes, so 20 s gives about 10 to 15 windows per block. Try 30 for less noisy (but fewer) examples.
- `FIX_DISPERSION = 0.07`: how still the gaze must be to count as a fixation (share of screen width). Webcam gaze is noisy, so this is larger than for lab eye trackers.
- `BLINK_REL = 0.65`: a blink is when the eye is less than 65% as open as usual.
