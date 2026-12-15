# 2. Finish experiment design and improve gaze accuracy (Nov 29 - Dec 1, 2026)

**Goal:** finish the study design and make the gaze more exact.

**What we did**
- **v3:** 13 calibration dots, a head-movement step, outlier removal, smoothing, a drift dot before each passage.
  First analysis code: features + random forest / logistic regression, leave-one-person-out, a beginner guide, fake data for practice.
- **Self-test (Nov 29):** 30 frames per second, but drift checks failed often. Cause: head-pose features. **v3.1** uses iris-only gaze: much better.
  Passages changed to easier (Elementary) level because the hard ones were boring.
- **v3.2:** 3 passages per block, whole session under 20 minutes.
- **Tracker choice (Dec 1):**
  - GazeRecorder (GazeCloudAPI) for gaze + MediaPipe for blinks and head (**v4**). Needs the app online, so we needed GitHub Pages.
  - Tobii Eye Tracker 5 was checked the same day and **dropped**: research use needs a special Tobii license, and it is Windows only.
- **AI decision:** a foundation model is not required. Keep it simple: hand-made features + random forest. Leave-one-person-out test.
- **Stats note:** with 5 people, the smallest possible p value is 0.0625. A calm block after the stress block helps with order effects.

**Result:** v4 app. The old v4 is still in [`old-v4/`](../old-v4/).
