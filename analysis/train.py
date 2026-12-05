"""
STEP 2: Compare Part A and Part B, and train a simple AI model.

Use:
    python train.py my_data
It reads my_data/features.csv (made by features.py) and writes results to my_data/results/.

What it does:
  1. Stress check: did people feel more stressed after Part B? (their 0-100 ratings)
  2. Simple comparison: for each feature, each person's average in A vs B.
  3. AI model: can the eye features tell "calm" (A) from "stress" (B)?
     - Models: logistic regression and random forest (simple and well known).
     - Test: leave-one-person-out. Train on all people but one, test on that one.
       Repeat for every person. So the model is always tested on a NEW person.
"""
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import wilcoxon
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# Eye-only features. Time features are left out on purpose: in Part B the
# countdown cuts reading time, so time alone would "give away" the answer.
EYE_FEATURES = ["on_sentence", "off_screen", "dist_from_line_y", "dispersion", "unique_points",
                "spread_x", "spread_y", "left_to_right", "jump_size", "big_jumps_per_s",
                "eye_open", "blinks_per_min", "head_move", "face_size", "face_found"]
TIME_FEATURES = ["duration_s", "ms_per_char"]


warnings.filterwarnings("ignore")  # hide noisy library warnings


def per_person_z(df, cols):
    """Make each feature relative to the person's own average (z-score inside each person).
    People are very different (glasses, light, camera). This removes those differences."""
    out = df.copy()
    for c in cols:
        g = out.groupby("participant")[c]
        z = (out[c] - g.transform("mean")) / g.transform("std").replace(0, np.nan)
        # empty value stays empty; a feature that never changes for a person becomes 0
        out[c] = z.where(out[c].isna(), z.fillna(0))
    return out


def stress_check(df, lines):
    r = df.groupby("participant")[["rating_start", "rating_after_A", "rating_after_B"]].first()
    lines.append("## 1. Stress check (0-100 ratings; very old sessions used 0-10)\n")
    lines.append(r.to_string() + "\n")
    lines.append(f"Average: start {r.rating_start.mean():.1f}, after A {r.rating_after_A.mean():.1f}, after B {r.rating_after_B.mean():.1f}")
    diff = (r.rating_after_B - r.rating_after_A).dropna()
    if len(diff) >= 5 and (diff != 0).any():
        p = wilcoxon(diff).pvalue
        lines.append(f"After B minus after A: mean {diff.mean():+.1f}. Wilcoxon p = {p:.3f}")
    lines.append(f"People who felt MORE stress after B: {(diff > 0).sum()} of {len(diff)}\n")


def compare_parts(df, lines):
    lines.append("## 2. Part A vs Part B (each person's average, then compared)\n")
    lines.append(f"{'feature':20s} {'A mean':>9s} {'B mean':>9s} {'B>A people':>11s} {'p':>7s}")
    rows = []
    for c in EYE_FEATURES + TIME_FEATURES:
        m = df.groupby(["participant", "part"])[c].mean().unstack()
        if not {"A", "B"} <= set(m.columns):
            continue
        m = m.dropna()
        d = m["B"] - m["A"]
        p = wilcoxon(d).pvalue if len(d) >= 5 and (d != 0).any() else np.nan
        rows.append({"feature": c, "A": m["A"].mean(), "B": m["B"].mean(), "B_higher": int((d > 0).sum()), "n": len(d), "p": p})
        lines.append(f"{c:20s} {m['A'].mean():9.3f} {m['B'].mean():9.3f} {int((d > 0).sum()):>5d} of {len(d):<3d} {p:7.3f}")
    lines.append("\nNote: with 5 people, the smallest possible p is 0.0625. Look at 'B>A people' too.\n")
    return pd.DataFrame(rows)


def leave_one_person_out(df, features, model, name):
    preds, probs, truth, per_person = [], [], [], {}
    for person in sorted(df["participant"].unique()):
        train = df[df["participant"] != person]
        test = df[df["participant"] == person]
        model.fit(train[features], train["stress"])
        p = model.predict(test[features])
        prob = model.predict_proba(test[features])[:, 1]
        preds += list(p); probs += list(prob); truth += list(test["stress"])
        per_person[person] = accuracy_score(test["stress"], p)
    auc = roc_auc_score(truth, probs) if len(set(truth)) == 2 else np.nan
    return {"model": name, "accuracy": accuracy_score(truth, preds),
            "balanced_accuracy": balanced_accuracy_score(truth, preds), "auc": auc, "per_person": per_person}


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    df = pd.read_csv(folder / "features.csv")
    out = folder / "results"
    out.mkdir(exist_ok=True)
    lines = [f"# Results ({df['participant'].nunique()} people, {len(df)} sentences)\n"]

    stress_check(df, lines)
    compare_parts(df, lines).to_csv(out / "part_A_vs_B.csv", index=False)

    lines.append("## 3. AI model: calm (A) or stress (B)? Leave-one-person-out\n")
    z = per_person_z(df, EYE_FEATURES + TIME_FEATURES)
    models = {
        "chance (always guess the most common)": DummyClassifier(strategy="most_frequent"),
        "logistic regression": make_pipeline(SimpleImputer(), StandardScaler(), LogisticRegression(max_iter=1000)),
        "random forest": make_pipeline(SimpleImputer(), RandomForestClassifier(n_estimators=300, min_samples_leaf=3, random_state=0)),
    }
    results = []
    for feats, label in [(EYE_FEATURES, "eye features only"), (EYE_FEATURES + TIME_FEATURES, "eye + reading time")]:
        lines.append(f"### {label}")
        for name, model in models.items():
            r = leave_one_person_out(z, feats, model, name)
            r["features"] = label
            results.append(r)
            lines.append(f"{name:40s} accuracy {r['accuracy']:.2f}  balanced {r['balanced_accuracy']:.2f}  AUC {r['auc']:.2f}")
        lines.append("")
    lines.append("AUC: 0.5 = guessing, 1.0 = perfect. Compare every model with the 'chance' line.\n")

    # Which features does the random forest use most?
    rf = models["random forest"].fit(z[EYE_FEATURES], z["stress"])
    imp = pd.Series(rf[-1].feature_importances_, index=EYE_FEATURES).sort_values(ascending=False)
    lines.append("## 4. Most useful eye features (random forest)\n")
    lines.append(imp.round(3).to_string())
    imp.to_csv(out / "feature_importance.csv")
    pd.DataFrame([{k: v for k, v in r.items() if k != "per_person"} for r in results]).to_csv(out / "model_scores.csv", index=False)

    text = "\n".join(lines)
    (out / "results.md").write_text(text)
    print(text)
    print(f"\nSaved in {out}")


if __name__ == "__main__":
    main()
