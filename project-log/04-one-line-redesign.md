# 4. Redesign as a one-line reading test (Dec 4-6, 2026)

**Goal:** a cleaner, less chaotic study. Webcam gaze is not exact enough for paragraphs.

**Key idea:** show **one sentence at a time, in big letters** (like Hutt et al., 2023). Webcam error is ~150 px; a text line is ~30 px.

**Versions (each one was a pull request, all merged)**

| PR | Version | Change |
|---|---|---|
| 1 | v5 | One-line test, WebGazer only, short original stories, "What happens next?" question |
| 2 | v5.1 | Old look back, harder (TOEFL-style) stories in both parts |
| 3 | v5.2 | Stress part follows Almazrouei, Morgan & Dror (2022): monitoring warning, OK / Wrong / Time out, block messages, 0-100 stress rating. Fake score bar off |
| 4 | v5.3 | Calm Part C after stress (tiredness check), longer timer, exclusion rule: calibration error over 200 px |
| 5 | v5.4 | Calibration repeats until error is 150 px or less (max 5 tries) |
| 6 | v5.5 | Longer session (12 + 12 + 3 stories); timer = 115% of own calm speed |
| 7 | v5.6 | Data files sent to Google Drive automatically (Apps Script, see [`google-drive/`](../google-drive/)) |
| 9 | v6 | **5 parts: calm, stress, calm, stress, calm**, 12 stories each, rating after every part |
| 10 | v6.1 | Distraction rating (0-100) after each part |
| 11 | v6.2 / v6.3 | Big red monitoring notice; word positions file (words.csv) |
| 12 | v6.4 | Safety copy in the browser if someone closes the tab early |
| 13 | v6.5 | Automatic random participant IDs |
| 14 | v6.6 | Minimum time per sentence (~3 s), because fast clickers made the timer too short |

**Decisions by Xinyi:** hard stories in both parts; no thought probes; 5 alternating parts (like the MIST design).

**Result:** the live study app in [`app/`](../app/).

Screenshots: [monitoring notice](../images/monitoring-notice.png), [unfinished session page](../images/unfinished-session.png).
