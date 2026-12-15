# Project log: how we built this

We worked on this project with **Claude** (an AI assistant) in many small chats ("threads").
Each file below is a short summary of one thread: what we asked, what we decided, and what came out.
These summaries were written by Claude, from the thread messages and project notes.

| # | Dates (2026) | Thread | Main result |
|---|---|---|---|
| 1 | Nov 26-27 | [Review the first project repo](01-review-repo.md) | First look at the plan and app; live webcam gaze added |
| 2 | Nov 29 - Dec 1 | [Finish experiment design, better gaze](02-experiment-design.md) | v3 / v3.1 / v3.2 / v4 app, tracker choice |
| 3 | Dec 1-2 | [Put the study app in my GitHub repo](03-github-pages.md) | This repo + GitHub Pages website |
| 4 | Dec 4-6 | [Redesign as a one-line reading test](04-one-line-redesign.md) | v5 and v6 app (PR 1 to PR 14) |
| 5 | Dec 12-14 | [Find participants on RedNote](05-recruiting.md) | Recruiting post (Chinese) |
| 6 | Dec 12-15 | [Check the data and run the analysis](06-data-and-results.md) | Colab notebook, results for 3, 4, 5 people |
| 7 | Dec 15 | [Final presentation slides](07-final-slides.md) | 10-slide deck and charts |
| 8 | Dec 15 | [Focus Timer prototype](08-focus-timer.md) | `focus/` app (PR 15) |
| 9 | Dec 15 | Put the whole project on GitHub | This folder, `results/`, new README |

## Big decisions, in order

1. Webcam only (no special eye-tracker hardware). Tobii Eye Tracker 5 was checked and dropped: storing its gaze data needs a special license, and it works only on Windows.
2. One sentence at a time, big letters, because webcam gaze error (~150 px) is bigger than a normal text line (~30 px).
3. Stress method from a published paper (Almazrouei, Morgan & Dror, 2022): monitoring warning, countdown, red "Wrong / Time out" feedback, a negative comparison message.
4. 5 parts: calm, stress, calm, stress, calm. This separates stress from tiredness.
5. Simple AI: hand-made features + logistic regression / random forest, tested leave-one-person-out. No foundation model needed.
6. Data goes to the researcher's Google Drive automatically. Raw data is **not** in this repo.
