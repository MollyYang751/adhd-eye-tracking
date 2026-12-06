"""
Makes FAKE data in the same format as the app, to practice the analysis.
NEVER report results from fake data.

Use:
    python make_fake_data.py fake_data --people 6
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

W, H = 1440, 900


def one_person(pid, rng, folder):
    gaze, sents, words, t = [], [], [], 1000.0
    stress_effect = rng.uniform(0.3, 1.0)  # how much stress changes this person
    for part in ["A1", "B1", "A2", "B2", "A3"]:
        stressed = part.startswith("B")
        s_eff = stress_effect if stressed else 0.0
        for k in range(12):
            story = f"{part}{k:02d}"
            for n in (1, 2, 3):
                chars = int(rng.integers(30, 52))
                width = chars * 25
                box = [W / 2 - width / 2, H / 2 - 36, W / 2 + width / 2, H / 2 + 36]
                dur = chars * rng.normal(70, 10) * (0.75 if stressed else 1.0)
                t0 = t
                n_pts = int(dur / 33)
                for i in range(n_pts):
                    prog = i / max(1, n_pts - 1)
                    look_away = rng.random() < 0.05 + 0.10 * s_eff  # stress: more looking away
                    if look_away:
                        x, y = rng.uniform(0, W), rng.uniform(0, H)
                    else:
                        x = box[0] + prog * width + rng.normal(0, 90)
                        y = H / 2 + rng.normal(0, 70 + 40 * s_eff)
                    blink = rng.random() < (0.012 + 0.012 * s_eff)
                    gaze.append({"t_ms": round(t, 1), "phase": "sentence", "part": part, "story_id": story, "sentence_n": n,
                                 "face": 1, "x": x, "y": y, "gx": round(x, 1), "gy": round(y, 1),
                                 "eye_open": 0.1 if blink else round(rng.normal(0.38, 0.02), 3),
                                 "face_x": 320 + rng.normal(0, 3 + 4 * s_eff), "face_y": 240 + rng.normal(0, 3 + 4 * s_eff), "face_w": 160})
                    t += 33
                sents.append({"participant": pid, "part": part, "story_id": story, "sentence_n": n, "text": "fake", "chars": chars,
                              "t_start_ms": round(t0, 1), "t_end_ms": round(t, 1), "duration_ms": round(t - t0), "time_limit_ms": 0,
                              "timed_out": 0, "skipped": 0, "font_px": 56,
                              "box_left": round(box[0]), "box_top": round(box[1]), "box_right": round(box[2]), "box_bottom": round(box[3])})
                n_words = max(3, chars // 6)
                for k in range(n_words):  # fake words: equal pieces of the sentence box
                    left = box[0] + k * width / n_words
                    words.append({"participant": pid, "part": part, "story_id": story, "sentence_n": n, "word_n": k + 1,
                                  "word": f"w{k + 1}", "left": round(left), "top": round(box[1]),
                                  "right": round(left + width / n_words - 10), "bottom": round(box[3])})
                t += 200
            t += 3000
    a = int(rng.integers(10, 35))  # 0-100 stress scale
    session = {"participant": {"id": pid, "adhd": "diagnosed"}, "screen": {"width": W, "height": H},
               "ratings": [{"when": "start", "stress": a}] + [
                   {"when": f"after_{p}", "stress": a + (int(rng.integers(15, 45)) if p.startswith("B") else int(rng.integers(-5, 6)))}
                   for p in ["A1", "B1", "A2", "B2", "A3"]],
               "distraction": [{"when": f"after_{p}", "distraction": int(rng.integers(30, 70) if p.startswith("B") else rng.integers(10, 40))}
                               for p in ["A1", "B1", "A2", "B2", "A3"]],
               "calibrations": [{"name": "1", "error_px": int(rng.integers(80, 180))}, {"name": "2", "error_px": int(rng.integers(80, 180))}],
               "fake_data": True}
    pd.DataFrame(gaze).to_csv(folder / f"{pid}_gaze.csv", index=False)
    pd.DataFrame(sents).to_csv(folder / f"{pid}_sentences.csv", index=False)
    pd.DataFrame(words).to_csv(folder / f"{pid}_words.csv", index=False)
    (folder / f"{pid}_session.json").write_text(json.dumps(session))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("folder")
    ap.add_argument("--people", type=int, default=6)
    args = ap.parse_args()
    folder = Path(args.folder)
    folder.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(1)
    for i in range(1, args.people + 1):
        one_person(f"F{i:02d}", rng, folder)
    print(f"Made {args.people} fake people in {folder}. FAKE DATA: practice only.")


if __name__ == "__main__":
    main()
