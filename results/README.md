# Results (group level, 5 people)

These are the results we used for the final presentation (December 2026).
**Only group numbers are here.** There is no raw data and no table for each person,
to protect the people who took part.

- 5 people finished the whole session (about 30 to 45 minutes each). About 900 sentences in total.
- People who did not really read, demo runs, test runs and fake (synthetic) test files were left out.
- Each session: 5 parts, calm, stress, calm, stress, calm.

## 1. Did the stress parts feel stressful?

A little. The average stress rating (0 to 100) went up after the first stress part,
then went down over the session.

| Start | Part 1 calm | Part 2 STRESS | Part 3 calm | Part 4 STRESS | Part 5 calm |
|---|---|---|---|---|---|
| 34 | 38 | 46 | 28 | 27 | 16 |

- 3 of 5 people felt more stress in the stress parts than in the calm parts.
- With 5 people this is **not** a significant result (Wilcoxon p = 0.63).

Chart: [charts/stress_timeline.png](charts/stress_timeline.png)

## 2. What changed in the eyes and face?

Stress parts compared with calm parts ([calm_vs_stress.csv](calm_vs_stress.csv)):

- **Face size went up for 5 of 5 people.** People leaned closer to the screen in the stress parts.
- **Fixations were longer** for 4 of 5 people (eyes stop longer on one spot).
- **Gaze was slower** for 4 of 5 people.
- **Time per letter went down** for 4 of 5 people (the countdown made people read faster).

Our first idea was "stress = chaotic, jumpy eyes". The data mostly does **not** support this.
The eyes were slower and more fixed in the stress parts.

Note: with 5 people, the smallest possible p value is 0.0625. So no single result is "significant".
Look at "how many people changed in the same direction" instead.

Chart: [charts/eye_changes.png](charts/eye_changes.png)

Other checks (same files, same idea):
- [recovery_B1_vs_A2.csv](recovery_B1_vs_A2.csv), [recovery_B2_vs_A3.csv](recovery_B2_vs_A3.csv): does the calm part after a stress part go back to normal?
- [tiredness_A1_vs_A3.csv](tiredness_A1_vs_A3.csv): first calm part vs last calm part. People read faster at the end (practice or tiredness).

## 3. Can AI tell calm from stress? (leave-one-person-out)

The model learns from 4 people and guesses for the 5th person. This is repeated for every person.
AUC: 0.5 = guessing, 1.0 = perfect.

| Features | Logistic regression AUC | Random forest AUC |
|---|---|---|
| Chance | 0.50 | 0.50 |
| All tracker features (gaze + face size + head) | **0.69** | 0.65 |
| Eyes only (no face size, no head) | 0.53 | about 0.5 |

- The model works a little, but mostly because of **face size** (leaning in), not the eyes.
- With eye features only, it is close to guessing.

Files: [model_scores.csv](model_scores.csv), [feature_importance.csv](feature_importance.csv) (all features),
[feature_importance_eye_only.csv](feature_importance_eye_only.csv) (eyes only).
Charts: [charts/model_auc.png](charts/model_auc.png), [charts/rf_importance.png](charts/rf_importance.png), [charts/rf_gaze_importance.png](charts/rf_gaze_importance.png).

## 4. Why one sentence in big letters?

[charts/error_vs_text.png](charts/error_vs_text.png) compares webcam eye-tracker error (about 150 px)
with the size of normal text (about 30 px per line). This is why the app shows one big sentence at a time.

## Limits

- Only 5 people, so the results are weak.
- Webcam eye tracking is not exact.
- Face size can change for many reasons (posture, tiredness), not only stress.
- The countdown changes reading speed, so "time" features are not fair for the model.

## How to make these results again

Use the notebook in [../analysis/](../analysis/) (`adhd_analysis_colab.ipynb`) with your own data files.
See [../analysis/GUIDE.md](../analysis/GUIDE.md).
