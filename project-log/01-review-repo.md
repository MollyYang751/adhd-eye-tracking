# 1. Review the first project repo (Nov 26-27, 2026)

**Goal:** understand the class project plan and the first app, and see what is missing.

**Starting point**
- Class: Mobile Health Sensing and AI. Team: Xinyi (MollyYang751) and partner (rd3224).
- Idea: webcam eye tracking while people read. Part A calm, Part B stressed (countdown + fake "below average" score).
  Stress measured with self-ratings (VAS 0-100) instead of a heart sensor (professor's advice).
- The first app had reading passages, but no live gaze.

**What we did**
- Added live eye tracking in the browser (MediaPipe face mesh, iris points, a simple gaze model trained on calibration dots, then test dots to measure the error).
- Learned: professor said no IRB is needed for a class project, and about 5 people is OK.
- Plan: about 3 weeks in total.

**Result:** first working gaze version (later replaced). Not tested on a real person yet.
