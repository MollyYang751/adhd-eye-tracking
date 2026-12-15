# 8. Focus Timer prototype (Dec 15, 2026)

**Goal:** step 2 of the original idea: not only detect distraction, but **help** the person focus.

**Why:** in the study, mild stress (a countdown) seemed to keep people on task. Pomodoro timers are easy to ignore.

**How it works** (see [`focus/GUIDE.md`](../focus/GUIDE.md))
1. Training (per person): read 4 stories = "focused". Look away and daydream = "distracted".
2. 7 gaze-only features every 3 seconds. A **random forest** runs in the browser (logistic regression for comparison).
3. Focus session: if the distraction score stays high for 4 seconds, a short **sprint** starts (3 sentences with a gentle timer).
   Then it asks "Were you distracted?" to check the AI.

Screenshots: [model page](../images/focus-timer-model.png), [sprint](../images/focus-timer-sprint.png).

**Result:** [`focus/`](../focus/), live at https://mollyyang751.github.io/adhd-eye-tracking/focus/ (PR 15, merged).
Tested with a mouse as fake gaze; not yet tested with a real webcam.
