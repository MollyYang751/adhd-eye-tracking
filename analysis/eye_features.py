"""Eye-only features per sentence (no face size, no head movement).
Gaze is smoothed (median of 5 points), then split into fixations (I-DT method:
points that stay inside a small area for at least 100 ms) and saccades (jumps between fixations)."""
import sys, json
from pathlib import Path
import numpy as np, pandas as pd

FIX_DISPERSION = 120   # px: webcam gaze is noisy, so a fixation area is big
FIX_MIN_MS = 100
BLINK_LEVEL = 0.65

def fixations(t, x, y):
    fix, i, n = [], 0, len(t)
    while i < n:
        j = i
        while j + 1 < n and t[j + 1] - t[i] < FIX_MIN_MS:
            j += 1
        if j + 1 >= n and t[j] - t[i] < FIX_MIN_MS:
            break
        wx, wy = x[i:j + 1], y[i:j + 1]
        if (wx.max() - wx.min()) + (wy.max() - wy.min()) <= FIX_DISPERSION:
            while j + 1 < n:
                wx, wy = x[i:j + 2], y[i:j + 2]
                if (wx.max() - wx.min()) + (wy.max() - wy.min()) > FIX_DISPERSION:
                    break
                j += 1
            fix.append((t[i], t[j], x[i:j + 1].mean(), y[i:j + 1].mean()))
            i = j + 1
        else:
            i += 1
    return fix

def sent_feats(g, s, normal_eye):
    f = {}
    ok = g[(g.face == 1)].dropna(subset=["gx", "gy"])
    dur = s.duration_ms / 1000
    if len(ok) < 10:
        return f
    t = ok.t_ms.to_numpy()
    x = ok.gx.rolling(5, center=True, min_periods=1).median().to_numpy()
    y = ok.gy.rolling(5, center=True, min_periods=1).median().to_numpy()
    fx = fixations(t, x, y)
    f["fixations_per_s"] = len(fx) / max(dur, 0.2)
    f["fix_duration_ms"] = np.mean([b - a for a, b, _, _ in fx]) if fx else np.nan
    f["time_in_fixation"] = sum(b - a for a, b, _, _ in fx) / max(1, t[-1] - t[0])
    if len(fx) >= 2:
        cx = np.array([c[2] for c in fx]); cy = np.array([c[3] for c in fx])
        dx, dy = np.diff(cx), np.diff(cy)
        amp = np.hypot(dx, dy)
        f["saccade_size_px"] = np.median(amp)
        f["regressions_share"] = np.mean(dx < -40)  # jumps back to the left (re-reading)
        f["vertical_jumps_share"] = np.mean(np.abs(dy) > 100)  # jumps up/down, off the line
    v = np.hypot(np.diff(x), np.diff(y)) / np.maximum(np.diff(t), 1) * 1000
    f["gaze_speed_px_s"] = np.median(v)
    cy0 = (s.box_top + s.box_bottom) / 2
    f["dist_from_line_px"] = np.median(np.abs(y - cy0))
    f["on_sentence"] = np.mean((x > s.box_left - 150) & (x < s.box_right + 150) & (y > s.box_top - 120) & (y < s.box_bottom + 120))
    f["left_to_right"] = np.corrcoef(t, x)[0, 1] if np.std(x) > 0 else 0
    f["spread_x"] = np.std(x); f["spread_y"] = np.std(y)
    eye = pd.to_numeric(g.eye_open, errors="coerce").dropna().to_numpy()
    if len(eye) and normal_eye:
        closed = eye < BLINK_LEVEL * normal_eye
        f["blinks_per_min"] = (np.sum(closed[1:] & ~closed[:-1]) + closed[0]) / max(dur, 0.2) * 60
        f["eye_openness"] = eye.mean() / normal_eye
    return f

def main(folder):
    rows = []
    for sj in sorted(Path(folder).rglob("*_session.json")):
        pid = sj.name.replace("_session.json", ""); d = sj.parent
        gaze = pd.read_csv(d / f"{pid}_gaze.csv"); sent = pd.read_csv(d / f"{pid}_sentences.csv")
        normal = pd.to_numeric(gaze.eye_open, errors="coerce").median()
        gs = gaze[gaze.phase == "sentence"]
        for _, s in sent[sent.part.astype(str).str.match(r"^[AB]\d$")].iterrows():
            g = gs[(gs.t_ms >= s.t_start_ms) & (gs.t_ms <= s.t_end_ms)]
            r = {"participant": pid, "part": s.part, "story_id": s.story_id, "sentence_n": s.sentence_n,
                 "stress": int(str(s.part).startswith("B"))}
            r.update(sent_feats(g, s, normal)); rows.append(r)
    out = pd.DataFrame(rows); out.to_csv(Path(folder) / "eye_features.csv", index=False); return out

if __name__ == "__main__":
    print(main(sys.argv[1]).describe().T.round(2).to_string())
