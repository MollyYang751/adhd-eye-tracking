# 6. Check the data and run the analysis (Dec 12-15, 2026)

**Goal:** check if the data in Google Drive is good, then run the AI analysis.

**What we did**
- Checked each new session: finished or not, calibration error, reading speed, ratings.
- Left out: demo runs, empty runs, one run where the person clicked through without reading, and two fake (synthetic) test files that were not real people.
- Made a **Google Colab notebook** ([analysis/adhd_analysis_colab.ipynb](../analysis/adhd_analysis_colab.ipynb)): no install, upload the Drive zip, press Run all, get `results.zip`.
  It also writes a quality table and an exclusion list.
- Added **eye-only features** ([analysis/eye_features.py](../analysis/eye_features.py)): fixations and saccades, no face size.
- Ran the analysis again as more people came: 2, 3, 4, then 5 people.

**What we learned**
- The model with all features worked a little (AUC about 0.7), but mostly because of **face size**: people lean in during stress.
- With eye features only, the model was close to guessing (AUC about 0.5).
- In stress parts, gaze was **slower** and fixations **longer**, not more chaotic.

**Result:** group results in [`results/`](../results/). Raw data and per-person tables are not in this repo.
