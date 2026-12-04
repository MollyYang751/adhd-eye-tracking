"""Makes fake sessions in the same format as the reading study, to test the
analysis code. The numbers are made up: never report results from them.

Run:  python make_fake_data.py fake_data --people 5
"""
import argparse
import json
import os

import numpy as np
import pandas as pd

from features import SIGNALS  # noqa: F401  (same folder)


def session(rng, pid, out, effect):
    rows, events, probes = [], [], []
    t, fps = 0.0, 20
    W, H = 1440, 900
    events.append({"t_ms": 0, "type": "session_start", "block": "", "detail": json.dumps({"screen": f"{W}x{H}"})})
    base_open = rng.uniform(0.24, 0.32)
    for block in ("A", "B"):
        s = effect if block == "B" else 0.0
        blink_per_min = rng.uniform(12, 20) * (1 + 0.5 * s)
        head_sd = rng.uniform(1.0, 2.0) * (1 + 0.6 * s)
        fix_ms = rng.uniform(250, 320) * (1 - 0.2 * s)
        events.append({"t_ms": t, "type": "block_start", "block": block, "detail": ""})
        for passage in range(3):
            events.append({"t_ms": t, "type": "reading_start", "block": block, "detail": ""})
            end = t + rng.uniform(80, 120) * 1000 * (0.75 if block == 'B' else 1)
            gx, gy, next_move, blink_left = 300.0, 150.0, t, 0
            yaw = pitch = 0.0
            while t < end:
                if t >= next_move:
                    gx = gx + rng.uniform(60, 160) if gx < W - 300 else 300.0
                    gy = gy + (40 if gx == 300.0 else 0)
                    next_move = t + rng.exponential(fix_ms)
                if blink_left <= 0 and rng.random() < blink_per_min / 60 / fps:
                    blink_left = rng.integers(3, 6)
                yaw += rng.normal(0, head_sd * 0.15) - 0.05 * yaw
                pitch += rng.normal(0, head_sd * 0.15) - 0.05 * pitch
                closed = blink_left > 0
                blink_left -= 1
                op = base_open * (0.2 if closed else 1) + rng.normal(0, 0.01)
                sx, sy = gx + rng.normal(0, 40), gy + rng.normal(0, 40)
                rows.append({"t_ms": round(t, 1), "face": 1, "r_open": op, "l_open": op,
                             "blink_left": 0.9 if closed else 0.05, "blink_right": 0.9 if closed else 0.05,
                             "yaw": yaw, "pitch": pitch, "roll": 0, "tz": -55 + rng.normal(0, 0.5),
                             "gaze_x": sx, "gaze_y": sy, "gaze_sx": sx, "gaze_sy": sy, "head_dist_change": abs(rng.normal(0, 0.03))})
                t += 1000 / fps
            events.append({"t_ms": t, "type": "reading_end", "block": block, "detail": ""})
            # A stress rating after each passage.
            if True:
                events.append({"t_ms": t, "type": "probe_open", "block": block, "detail": ""})
                vas = float(np.clip(rng.normal(25 + 35 * s, 12), 0, 100))
                probes.append({"block": block, "probe": passage, "open_t_ms": t, "close_t_ms": t + 8000, "vas": round(vas), "focus": "focused"})
                t += 8000
                events.append({"t_ms": t, "type": "probe_close", "block": block, "detail": ""})
            events.append({"t_ms": t, "type": "between_passages", "block": block, "detail": ""})
            t += 6000
        events.append({"t_ms": t, "type": "block_end", "block": block, "detail": ""})
    os.makedirs(out, exist_ok=True)
    pd.DataFrame(rows).to_csv(os.path.join(out, f"{pid}_gaze.csv"), index=False)
    pd.DataFrame(events).to_csv(os.path.join(out, f"{pid}_events.csv"), index=False)
    pd.DataFrame(probes).to_csv(os.path.join(out, f"{pid}_probes.csv"), index=False)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--people", type=int, default=5)
    ap.add_argument("--effect", type=float, default=0.6, help="how much stress changes the eyes (0 = not at all)")
    ap.add_argument("--seed", type=int, default=1)
    args = ap.parse_args()
    rng = np.random.default_rng(args.seed)
    for i in range(args.people):
        pid = f"P{i + 1:02d}"
        session(rng, pid, os.path.join(args.out, pid), args.effect)
    print(f"Wrote {args.people} fake sessions to {args.out}")
