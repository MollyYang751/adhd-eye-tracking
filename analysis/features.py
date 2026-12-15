"""
STEP 1: Turn the raw files into one table of features.

One row = one sentence that a person read.
Columns = numbers that describe the eyes during that sentence (the "features"),
plus the label: stress = 0 (calm part: A1, A2, A3) or 1 (stress part: B1, B2).
(Older sessions used parts A, B, C: A and C are calm, B is stress.)

Use:
    python features.py my_data
This reads every  P??_gaze.csv / P??_sentences.csv / P??_session.json  in my_data
(also inside sub-folders, like the Google Drive folders) and writes
  my_data/features.csv   (the table for train.py)
  my_data/quality.csv    (simple checks: reading speed, calibration, ratings)
  my_data/excluded.csv   (people who were left out, and why)
Demo runs (ID starts with D), NOID runs and unfinished runs are skipped.
To leave someone out yourself:  python features.py my_data --leave-out P1234

Ideas from Hutt et al. (2023): webcam gaze is not exact, so we use simple,
"coarse" features: how many gaze points, how spread out they are, and how much
time the gaze is on the sentence (with a big margin around it).
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

# The sentence area (AOI) is made bigger by these margins, because the tracker is not exact.
MARGIN_X = 150  # pixels left and right
MARGIN_Y = 120  # pixels above and below
# A blink = eye openness below this part of the person's normal openness.
BLINK_LEVEL = 0.65
# Word level: a word counts as "reached" if a gaze point falls inside the word box, made bigger by
# WORD_MARGIN_X left and right (and MARGIN_Y above and below). Webcam gaze is off by about 150 px,
# so this is coarse: about 1-2 words. Use it for "how much of the sentence did the eyes cover".
WORD_MARGIN_X = 40
# EXCLUSION RULE (decided BEFORE looking at results):
# a person is removed if the final calibration error is above this, in any calibration round.
MAX_CALIBRATION_ERROR_PX = 200


def calibration_check(session):
    """Returns (ok, worst error). Uses the LAST try of each calibration round ('1', '2')."""
    last = {}
    for c in session.get("calibrations", []):
        last[c["name"]] = c.get("error_px")
    errors = [e for e in last.values() if e is not None]
    if not errors:
        return False, None
    worst = max(errors)
    return worst <= MAX_CALIBRATION_ERROR_PX, worst


warnings.filterwarnings("ignore")  # hide noisy library warnings


def blink_count(eye_open, normal):
    """Count how many times the eyes close (a drop below BLINK_LEVEL * normal)."""
    v = pd.to_numeric(eye_open, errors="coerce").dropna().to_numpy()
    if len(v) == 0 or not np.isfinite(normal) or normal <= 0:
        return np.nan
    closed = v < BLINK_LEVEL * normal
    # a blink starts where "closed" changes from False to True
    return int(np.sum(closed[1:] & ~closed[:-1]) + (1 if closed[0] else 0))


def sentence_features(g, s, screen_w, screen_h, normal_eye, words=None):
    """Features for one sentence. g = gaze rows during the sentence, s = the sentence row."""
    f = {}
    f["duration_s"] = s["duration_ms"] / 1000
    f["ms_per_char"] = s["duration_ms"] / max(1, s["chars"])
    f["n_points"] = len(g)
    ok = g[g["face"] == 1].dropna(subset=["gx", "gy"])
    f["face_found"] = len(ok) / len(g) if len(g) else np.nan
    if len(ok) < 3:
        return f  # not enough gaze; other features stay empty
    x = ok["gx"].to_numpy()
    y = ok["gy"].to_numpy()
    t = ok["t_ms"].to_numpy()

    # 1) Where is the gaze?
    on_line = ((x > s["box_left"] - MARGIN_X) & (x < s["box_right"] + MARGIN_X)
               & (y > s["box_top"] - MARGIN_Y) & (y < s["box_bottom"] + MARGIN_Y))
    f["on_sentence"] = on_line.mean()  # part of the time the gaze is on the sentence
    off = (x < 0) | (x > screen_w) | (y < 0) | (y > screen_h)
    f["off_screen"] = off.mean()  # part of the time the gaze is off the screen
    centre_y = (s["box_top"] + s["box_bottom"]) / 2
    f["dist_from_line_y"] = np.median(np.abs(y - centre_y))  # how far above/below the line

    # 2) How does the gaze move?
    f["dispersion"] = np.sqrt(np.mean((x - x.mean()) ** 2 + (y - y.mean()) ** 2))  # spread
    f["unique_points"] = len(set(zip((x // 40).astype(int), (y // 40).astype(int))))  # 40 px squares visited
    f["spread_x"] = np.std(x)
    f["spread_y"] = np.std(y)
    # Reading goes left -> right. This is 1 when x grows steadily with time, 0 when random.
    f["left_to_right"] = np.corrcoef(t, x)[0, 1] if np.std(x) > 0 else 0
    steps = np.hypot(np.diff(x), np.diff(y))
    f["jump_size"] = np.median(steps) if len(steps) else np.nan
    f["big_jumps_per_s"] = np.sum(steps > 300) / max(0.2, f["duration_s"])

    # 2b) Words (only if the words file exists): compare the words with where the eyes look.
    if words is not None and len(words):
        reached, on_word = [], np.zeros(len(x), dtype=bool)
        for _, w in words.iterrows():
            inside = ((x > w["left"] - WORD_MARGIN_X) & (x < w["right"] + WORD_MARGIN_X)
                      & (y > w["top"] - MARGIN_Y) & (y < w["bottom"] + MARGIN_Y))
            reached.append(inside.any())
            on_word |= inside
        f["words_reached"] = np.mean(reached)  # part of the words that got at least one gaze point
        f["last_word_reached"] = float(reached[-1])  # 1 = the eyes got to the end of the sentence
        f["on_words"] = on_word.mean()  # part of the time the gaze is on (or near) a word

    # 3) Eyes and head (from the same face model)
    eye = pd.to_numeric(g["eye_open"], errors="coerce")
    f["eye_open"] = eye.mean() / normal_eye if normal_eye else np.nan  # 1 = normal for this person
    f["blinks_per_min"] = blink_count(eye, normal_eye) / max(0.2, f["duration_s"]) * 60
    fx = pd.to_numeric(g["face_x"], errors="coerce")
    fy = pd.to_numeric(g["face_y"], errors="coerce")
    f["head_move"] = np.nanstd(fx) + np.nanstd(fy)
    f["face_size"] = pd.to_numeric(g["face_w"], errors="coerce").mean()  # bigger = closer to the screen
    return f


def person_features(folder, pid):
    gaze = pd.read_csv(folder / f"{pid}_gaze.csv")
    sent = pd.read_csv(folder / f"{pid}_sentences.csv")
    session = json.loads((folder / f"{pid}_session.json").read_text())
    screen_w = session["screen"]["width"]
    screen_h = session["screen"]["height"]
    info = session.get("participant", {})
    ratings = {r["when"]: r["stress"] for r in session.get("ratings", [])}
    distraction = {d["when"]: d["distraction"] for d in session.get("distraction", [])}
    # The person's normal eye openness (median over the whole session)
    normal_eye = pd.to_numeric(gaze["eye_open"], errors="coerce").median()

    words_file = folder / f"{pid}_words.csv"
    all_words = pd.read_csv(words_file) if words_file.exists() else None
    rows = []
    real_parts = sent["part"].astype(str).str.match(r"^[ABC]\d?$")  # leaves out "practice"
    for _, s in sent[real_parts].iterrows():
        if s.get("skipped", 0) == 1:
            continue
        g = gaze[(gaze["t_ms"] >= s["t_start_ms"]) & (gaze["t_ms"] <= s["t_end_ms"])]
        g = g[g["phase"] == "sentence"]
        row = {
            "participant": pid, "adhd": info.get("adhd", ""), "part": s["part"],
            "condition": "stress" if str(s["part"]).startswith("B") else "calm",
            "stress": 1 if str(s["part"]).startswith("B") else 0,
            "story_id": s["story_id"], "sentence_n": s["sentence_n"], "timed_out": s["timed_out"],
        }
        # One column per stress rating: rating_start, rating_after_A1, rating_after_B1, ...
        row.update({f"rating_{when}": value for when, value in ratings.items()})
        # One column per distraction rating: distraction_after_A1, distraction_after_B1, ...
        row.update({f"distraction_{when}": value for when, value in distraction.items()})
        w = None
        if all_words is not None:
            w = all_words[(all_words["part"] == s["part"]) & (all_words["story_id"] == s["story_id"])
                          & (all_words["sentence_n"] == s["sentence_n"])].sort_values("word_n")
        row.update(sentence_features(g, s, screen_w, screen_h, normal_eye, w))
        rows.append(row)
    return rows


def find_sessions(folder):
    """Find every *_session.json in the folder AND in its sub-folders
    (Google Drive makes one sub-folder per session, for example P1234_2026-12-08_05-49-51)."""
    found = {}
    for f in sorted(folder.rglob("*_session.json")):
        pid = f.name.replace("_session.json", "")
        try:
            session = json.loads(f.read_text())
        except Exception:
            print(f"  {pid}: session file cannot be read, skipped")
            continue
        # Skip test runs and broken runs
        if pid.startswith("D") or pid == "NOID":
            print(f"  {pid}: demo / test run, skipped")
            continue
        if session.get("stopped_early"):
            print(f"  {pid}: stopped early (not finished), skipped")
            continue
        # Same person twice? Keep the newest finished session.
        if pid in found and found[pid][1].get("started_at", "") > session.get("started_at", ""):
            continue
        found[pid] = (f.parent, session)
    return found


def quality_row(folder, pid, session):
    """Simple quality numbers for one person, to help YOU decide if the data is real reading."""
    sent = pd.read_csv(folder / f"{pid}_sentences.csv")
    ans = pd.read_csv(folder / f"{pid}_answers.csv") if (folder / f"{pid}_answers.csv").exists() else None
    real = sent[sent["part"].astype(str).str.match(r"^[ABC]\d?$")]
    words = real["chars"].sum() / 5.5
    minutes_reading = real["duration_ms"].sum() / 60000
    stress_parts = real[real["part"].astype(str).str.startswith("B")]
    ratings = [r["stress"] for r in session.get("ratings", [])]
    ok, worst = calibration_check(session)
    row = {
        "participant": pid,
        "session_minutes": round((pd.Timestamp(session["ended_at"]) - pd.Timestamp(session["started_at"])).total_seconds() / 60, 1)
        if session.get("ended_at") else None,
        "parts_done": real["part"].nunique(),
        "worst_calibration_px": worst,
        "gaze_rows": session.get("tracker", {}).get("rows"),
        "words_per_minute": round(words / minutes_reading) if minutes_reading else None,
        "stress_sentences_timed_out_%": round(100 * stress_parts["timed_out"].mean()) if len(stress_parts) else None,
        "questions_correct_%": round(100 * ans[ans["part"] != "practice"]["correct"].mean()) if ans is not None else None,
        "stress_ratings": " ".join(str(r) for r in ratings),
    }
    warn = []
    if row["parts_done"] < 5:
        warn.append("not all 5 parts")
    if not ok:
        warn.append("calibration too bad")
    if row["words_per_minute"] and row["words_per_minute"] > 500:
        warn.append("reads too fast to be real reading (>500 words/min)")
    if len(set(ratings)) == 1:
        warn.append("all stress ratings are the same")
    row["warnings"] = "; ".join(warn) or "none"
    return row


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    # People YOU decide to leave out, for example a test run:  python features.py my_data --leave-out P1234
    leave_out = set(sys.argv[sys.argv.index("--leave-out") + 1].split(",")) if "--leave-out" in sys.argv else set()
    sessions = find_sessions(folder)
    if not sessions:
        sys.exit(f"No finished *_session.json files in {folder}.")
    rows, excluded, quality = [], [], []
    for pid, (pfolder, session) in sorted(sessions.items()):
        try:
            quality.append(quality_row(pfolder, pid, session))
            if pid in leave_out:
                excluded.append({"participant": pid, "worst_calibration_error_px": None, "reason": "left out by you (--leave-out)"})
                print(f"  {pid}: LEFT OUT (your choice)")
                continue
            ok, worst = calibration_check(session)
            if not ok:
                excluded.append({"participant": pid, "worst_calibration_error_px": worst,
                                 "reason": f"calibration error above {MAX_CALIBRATION_ERROR_PX} px" if worst else "no calibration"})
                print(f"  {pid}: EXCLUDED (calibration error {worst} px > {MAX_CALIBRATION_ERROR_PX})")
                continue
            rows += person_features(pfolder, pid)
            print(f"  {pid}: ok (calibration error {worst} px)")
        except FileNotFoundError as e:
            print(f"  {pid}: missing file ({e.filename}), skipped")
    q = pd.DataFrame(quality)
    q.to_csv(folder / "quality.csv", index=False)
    print("\nQuality check (also saved in quality.csv):")
    print(q.to_string(index=False))
    pd.DataFrame(excluded, columns=["participant", "worst_calibration_error_px", "reason"]).to_csv(folder / "excluded.csv", index=False)
    if not rows:
        sys.exit("No people left after the exclusion rule.")
    table = pd.DataFrame(rows)
    out = folder / "features.csv"
    table.to_csv(out, index=False)
    print(f"\nSaved {len(table)} sentences from {table['participant'].nunique()} people -> {out}")


if __name__ == "__main__":
    main()
