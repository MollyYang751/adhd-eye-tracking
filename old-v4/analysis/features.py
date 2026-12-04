"""Eye features for stress detection, from the files the reading study saves.

For each participant folder it finds gaze.csv, events.csv, probes.csv and
session.json (with or without a "<ID>_" prefix), and gazecloud.csv if
GazeRecorder did the gaze points. Then gaze features (fixations, saccades,
spread, off screen) use GazeRecorder's points; blink and head features always
use MediaPipe (gaze.csv). keeps only task time
(reading and question pages, without probes, feedback screens, drift dots or
calibration), cuts it into windows, and computes features per window.

Run:  python features.py DATA_DIR --out windows.csv
DATA_DIR holds one folder per participant.
"""
import argparse
import glob
import json
import os

import numpy as np
import pandas as pd

WINDOW_S = 20          # length of one window, in seconds of task time (blocks are
                       # only about 5 minutes, so short windows give enough examples)
MIN_VALID = 0.5        # leave out windows where under half the frames have a face
FIX_DISPERSION = 0.07  # fixation: gaze stays inside this share of the screen width
FIX_MIN_MS = 150       # fixation: at least this long
BLINK_REL = 0.65       # blink: eye openness below 65% of the person's usual openness
BLINK_SCORE = 0.5      # or MediaPipe blink score above this
BLINK_MAX_MS = 600     # longer closures are not counted as blinks

# Raw signals kept for the foundation model (resampled to a fixed length).
SIGNALS = ["open", "gaze_sx", "gaze_sy", "yaw", "pitch", "tz"]


def find(folder, name):
    hits = sorted(glob.glob(os.path.join(folder, f"*{name}")))
    return hits[0] if hits else None


def load_session(folder):
    gaze = pd.read_csv(find(folder, "gaze.csv"))
    events = pd.read_csv(find(folder, "events.csv"))
    probes_path = find(folder, "probes.csv")
    probes = pd.read_csv(probes_path) if probes_path else pd.DataFrame()
    screen_w, screen_h = 1440, 900
    start = events[events["type"] == "session_start"]
    if len(start):
        try:
            w, h = json.loads(start["detail"].iloc[0])["screen"].split("x")
            screen_w, screen_h = int(w), int(h)
        except (ValueError, KeyError, TypeError):
            pass
    return gaze, events, probes, screen_w, screen_h


def load_cloud(folder):
    """GazeRecorder gaze points (gazecloud.csv), or None. Only valid rows (state 0)."""
    path = find(folder, "gazecloud.csv")
    if not path:
        return None
    c = pd.read_csv(path)
    c = c[c["state"] == 0].dropna(subset=["gaze_sx", "gaze_sy"]).sort_values("t_ms")
    return c if len(c) else None


def task_segments(events):
    """(start, end, block) of task time: reading and question pages, minus probes."""
    ev = events.sort_values("t_ms").reset_index(drop=True)
    stops = {"feedback_shown", "between_passages", "block_end", "participant_stopped", "session_end"}
    segs = []
    for i, row in ev.iterrows():
        if row["type"] not in ("reading_start", "questions_start"):
            continue
        end = None
        want = "reading_end" if row["type"] == "reading_start" else None
        for _, nxt in ev.iloc[i + 1:].iterrows():
            if (want and nxt["type"] == want) or nxt["type"] in stops or nxt["type"] in ("reading_start", "questions_start"):
                end = nxt["t_ms"]
                break
        if end is not None and end > row["t_ms"]:
            segs.append((row["t_ms"], end, row["block"]))
    # Cut out probe time.
    opens = ev[ev["type"] == "probe_open"]["t_ms"].tolist()
    closes = ev[ev["type"].isin(["probe_close", "probe_skipped"])]["t_ms"].tolist()
    probes = [(o, min([c for c in closes if c >= o], default=o)) for o in opens]
    out = []
    for s, e, b in segs:
        parts = [(s, e)]
        for po, pc in probes:
            new = []
            for a, z in parts:
                if pc <= a or po >= z:
                    new.append((a, z))
                else:
                    if po > a:
                        new.append((a, po))
                    if pc < z:
                        new.append((pc, z))
            parts = new
        out += [(a, z, b) for a, z in parts if z - a > 500]
    return out


def blinks(t, openness, score, usual):
    closed = (openness < BLINK_REL * usual) | (score > BLINK_SCORE)
    events, start = [], None
    for i, c in enumerate(closed):
        if c and start is None:
            start = i
        if (not c or i == len(closed) - 1) and start is not None:
            dur = t[i] - t[start]
            if 0 < dur <= BLINK_MAX_MS or (dur == 0 and i == start):
                events.append(max(dur, 33))
            start = None
    return events


def fixations(t, x, y, disp_px):
    """I-DT fixation detection. Returns list of (start_ms, dur_ms, cx, cy)."""
    fix, i, n = [], 0, len(t)
    while i < n:
        j = i
        while j + 1 < n and t[j + 1] - t[i] < FIX_MIN_MS:
            j += 1
        if j + 1 >= n:
            break
        wx, wy = x[i:j + 1], y[i:j + 1]
        if (wx.max() - wx.min()) + (wy.max() - wy.min()) <= disp_px:
            while j + 1 < n:
                wx, wy = x[i:j + 2], y[i:j + 2]
                if (wx.max() - wx.min()) + (wy.max() - wy.min()) > disp_px or t[j + 1] - t[j] > 300:
                    break
                j += 1
            fix.append((t[i], t[j] - t[i], x[i:j + 1].mean(), y[i:j + 1].mean()))
            i = j + 1
        else:
            i += 1
    return fix


def resample(t, v, n=512):
    """Signal on a fixed grid of n points, gaps filled by the nearest value."""
    ok = ~np.isnan(v)
    if ok.sum() < 2:
        return np.zeros(n)
    grid = np.linspace(t[0], t[-1], n)
    return np.interp(grid, t[ok], v[ok])


def window_features(w, screen_w, screen_h, usual_open, points=None):
    """w: MediaPipe rows of one window. points: GazeRecorder rows of the same
    time, or None to use MediaPipe's own gaze columns."""
    dur_min = (w["t_ms"].iloc[-1] - w["t_ms"].iloc[0]) / 60000 or 1e-9
    f = {"valid_pct": w["face"].mean()}
    v = w[w["face"] == 1]
    if len(v) < 10:
        return f
    t = v["t_ms"].to_numpy()
    op = ((v["r_open"] + v["l_open"]) / 2).to_numpy()
    sc = v[["blink_left", "blink_right"]].max(axis=1).fillna(0).to_numpy()
    b = blinks(t, op, sc, usual_open)
    f["blink_rate"] = len(b) / dur_min
    f["blink_dur"] = float(np.mean(b)) if b else 0.0
    open_eyes = op[sc < BLINK_SCORE]
    f["open_mean"] = float(np.mean(open_eyes)) / usual_open if len(open_eyes) else np.nan
    f["open_sd"] = float(np.std(open_eyes)) / usual_open if len(open_eyes) else np.nan
    g = (points if points is not None else v).dropna(subset=["gaze_sx", "gaze_sy"])
    if len(g) > 10:
        gt, gx, gy = g["t_ms"].to_numpy(), g["gaze_sx"].to_numpy(), g["gaze_sy"].to_numpy()
        fx = fixations(gt, gx, gy, FIX_DISPERSION * screen_w)
        f["fix_rate"] = len(fx) / dur_min
        f["fix_dur"] = float(np.mean([d for _, d, _, _ in fx])) if fx else 0.0
        amps = [np.hypot(b2[2] - a[2], b2[3] - a[3]) / screen_w for a, b2 in zip(fx, fx[1:])]
        f["sacc_rate"] = sum(a > 0.05 for a in amps) / dur_min
        f["sacc_amp"] = float(np.mean(amps)) if amps else 0.0
        f["gaze_sd_x"] = float(np.std(gx)) / screen_w
        f["gaze_sd_y"] = float(np.std(gy)) / screen_w
        f["gaze_path"] = float(np.sum(np.hypot(np.diff(gx), np.diff(gy)))) / screen_w / (dur_min * 60)
        f["offscreen_pct"] = float(np.mean((gx < 0) | (gx > screen_w) | (gy < 0) | (gy > screen_h)))
    yaw, pitch = v["yaw"].to_numpy(), v["pitch"].to_numpy()
    f["head_yaw_sd"] = float(np.std(yaw))
    f["head_pitch_sd"] = float(np.std(pitch))
    dt = np.diff(t) / 1000
    dt[dt <= 0] = np.nan
    f["head_speed"] = float(np.nanmean(np.hypot(np.diff(yaw), np.diff(pitch)) / dt))
    f["head_dist"] = float(np.nanmean(v["head_dist_change"])) if "head_dist_change" in v else np.nan
    return f


def session_windows(folder, keep_signals=False):
    gaze, events, probes, sw, sh = load_session(folder)
    cloud = load_cloud(folder)
    pid = os.path.basename(os.path.normpath(folder))
    gaze = gaze.sort_values("t_ms")
    if "gaze_sx" not in gaze:  # files from the older app version
        gaze["gaze_sx"], gaze["gaze_sy"] = gaze.get("gaze_x"), gaze.get("gaze_y")
    face = gaze[gaze["face"] == 1]
    usual_open = float(np.nanmedian((face["r_open"] + face["l_open"]) / 2)) if len(face) else 0.25
    rows, signals = [], []
    for block in ("A", "B"):
        segs = [(a, z) for a, z, b in task_segments(events) if b == block]
        if not segs:
            continue
        mask = np.zeros(len(gaze), bool)
        for a, z in segs:
            mask |= (gaze["t_ms"] >= a).to_numpy() & (gaze["t_ms"] < z).to_numpy()
        g = gaze[mask].copy()
        if g.empty:
            continue
        # Task time: time inside segments, so the gaps do not count.
        offsets, total = [], 0.0
        for a, z in segs:
            offsets.append((a, z, total))
            total += z - a
        tt = np.empty(len(g))
        for k, t in enumerate(g["t_ms"].to_numpy()):
            for a, z, off in offsets:
                if a <= t < z:
                    tt[k] = off + t - a
                    break
        g["task_ms"] = tt
        g["win"] = (tt // (WINDOW_S * 1000)).astype(int)
        for win, w in g.groupby("win"):
            if w["task_ms"].iloc[-1] - w["task_ms"].iloc[0] < 0.8 * WINDOW_S * 1000:
                continue  # the last, short piece
            pts = None
            if cloud is not None:
                t_first, t_last = w["t_ms"].iloc[0], w["t_ms"].iloc[-1]
                inside = np.zeros(len(cloud), bool)
                ct = cloud["t_ms"].to_numpy()
                for a, z in segs:
                    inside |= (ct >= max(a, t_first)) & (ct <= min(z, t_last))
                pts = cloud[inside]
            f = window_features(w, sw, sh, usual_open, pts)
            f["gaze_source"] = "gazerecorder" if cloud is not None else "mediapipe"
            if f["valid_pct"] < MIN_VALID or len(f) < 5:
                continue
            end_t = w["t_ms"].iloc[-1]
            # Stress rating from the next probe in this block (one comes after each passage).
            vas = np.nan
            if len(probes):
                p = probes[(probes["block"] == block) & (probes["open_t_ms"] >= end_t) & (probes["open_t_ms"] <= end_t + 240000)]
                p = p.dropna(subset=["vas"])
                if len(p):
                    vas = float(p.sort_values("open_t_ms")["vas"].iloc[0])
            rows.append({"participant": pid, "block": block, "window": int(win), "stress": int(block == "B"), "vas": vas, **f})
            if keep_signals:
                v = w[w["face"] == 1]
                t = v["task_ms"].to_numpy()
                v = v.assign(open=(v["r_open"] + v["l_open"]) / 2)
                signals.append(np.stack([resample(t, v[c].to_numpy(dtype=float)) for c in SIGNALS]))
    df = pd.DataFrame(rows)
    return (df, signals) if keep_signals else df


def all_windows(data_dir, keep_signals=False):
    frames, sigs = [], []
    for folder in sorted(glob.glob(os.path.join(data_dir, "*"))):
        if not os.path.isdir(folder) or not find(folder, "gaze.csv"):
            continue
        out = session_windows(folder, keep_signals)
        df, s = out if keep_signals else (out, [])
        frames.append(df)
        sigs += s
    df = pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()
    return (df, np.array(sigs)) if keep_signals else df


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("--out", default="windows.csv")
    args = ap.parse_args()
    df = all_windows(args.data_dir)
    df.to_csv(args.out, index=False)
    print(f"{len(df)} windows from {df['participant'].nunique() if len(df) else 0} participants -> {args.out}")
