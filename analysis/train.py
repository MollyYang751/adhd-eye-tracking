"""
STEP 2: Compare calm and stress parts, and train a simple AI model.

The session has 5 parts: A1 (calm), B1 (stress), A2 (calm), B2 (stress), A3 (calm).

Use:
    python train.py my_data
It reads my_data/features.csv (made by features.py) and writes results to my_data/results/.

What it does:
  1. Stress check: did people feel more stressed after the stress parts? (their 0-100 ratings)
  2. Simple comparison: for each feature, each person's average in calm vs stress parts.
  3. AI model: can the eye features tell "calm" from "stress"?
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
from sklearn.model_selection import GroupKFold
from sklearn.metrics import accuracy_score, balanced_accuracy_score, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

# Eye-only features. Time features are left out on purpose: in the stress parts the
# countdown cuts reading time, so time alone would "give away" the answer.
EYE_FEATURES = ["on_sentence", "off_screen", "dist_from_line_y", "dispersion", "unique_points",
                "spread_x", "spread_y", "left_to_right", "jump_size", "big_jumps_per_s",
                "eye_open", "blinks_per_min", "head_move", "face_size", "face_found",
                "words_reached", "last_word_reached", "on_words"]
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
    cols = [c for c in df.columns if c.startswith("rating_")]
    r = df.groupby("participant")[cols].first()
    lines.append("## 1. Stress check (0-100 ratings)\n")
    lines.append(r.to_string() + "\n")
    calm = [c for c in cols if c.startswith("rating_after_A") or c == "rating_after_C"]
    stress = [c for c in cols if c.startswith("rating_after_B")]
    if not calm or not stress:
        lines.append("Not enough ratings.\n")
        return
    lines.append("Average per part: " + ", ".join(f"{c.replace('rating_', '')} {r[c].mean():.1f}" for c in cols))
    diff = (r[stress].mean(axis=1) - r[calm].mean(axis=1)).dropna()
    lines.append(f"Stress parts minus calm parts (each person): mean {diff.mean():+.1f}")
    if len(diff) >= 5 and (diff != 0).any():
        lines.append(f"Wilcoxon p = {wilcoxon(diff).pvalue:.3f}")
    lines.append(f"People who felt MORE stress after the stress parts: {(diff > 0).sum()} of {len(diff)}")
    lines.append("")
    distraction_check(df, lines)


def distraction_check(df, lines):
    """Self-reported distraction (0-100) after each part: higher in the stress parts?"""
    cols = [c for c in df.columns if c.startswith("distraction_after_")]
    if not cols:
        return
    r = df.groupby("participant")[cols].first()
    lines.append("## 1b. Distraction check (0-100 self-report after each part)\n")
    lines.append(r.to_string() + "\n")
    calm = [c for c in cols if c.startswith("distraction_after_A")]
    stress = [c for c in cols if c.startswith("distraction_after_B")]
    if calm and stress:
        diff = (r[stress].mean(axis=1) - r[calm].mean(axis=1)).dropna()
        lines.append(f"Stress parts minus calm parts (each person): mean {diff.mean():+.1f}")
        if len(diff) >= 5 and (diff != 0).any():
            lines.append(f"Wilcoxon p = {wilcoxon(diff).pvalue:.3f}")
        lines.append(f"People who felt MORE distracted in the stress parts: {(diff > 0).sum()} of {len(diff)}")
    lines.append("")


def compare_two(df, lines, column, first, second, title, note=""):
    """Compare two groups (column = 'condition' or 'part'). Each person's average per group,
    then a paired Wilcoxon test."""
    lines.append(f"## {title}\n")
    lines.append(f"{'feature':20s} {first + ' mean':>12s} {second + ' mean':>12s} {'people ' + second + ' higher':>18s} {'p':>7s}")
    rows = []
    for c in [c for c in EYE_FEATURES + TIME_FEATURES if c in df]:
        m = df.groupby(["participant", column])[c].mean().unstack()
        if not {first, second} <= set(m.columns):
            continue
        m = m[[first, second]].dropna()
        d = m[second] - m[first]
        p = wilcoxon(d).pvalue if len(d) >= 5 and (d != 0).any() else np.nan
        rows.append({"feature": c, first: m[first].mean(), second: m[second].mean(), f"{second}_higher": int((d > 0).sum()), "n": len(d), "p": p})
        lines.append(f"{c:20s} {m[first].mean():12.3f} {m[second].mean():12.3f} {int((d > 0).sum()):>11d} of {len(d):<3d} {p:7.3f}")
    lines.append("\nNote: with 5 people, the smallest possible p is 0.0625. Look at the 'people' column too.")
    if note:
        lines.append(note)
    lines.append("")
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


def within_person(df, features, model, name):
    """Easier test, inside ONE person: hide some stories, train on the other stories of the
    same person, then guess the hidden ones (5 rounds). It shows if the eyes change at all
    for this person. It does NOT show that the model works for a new person."""
    aucs = {}
    for person in sorted(df["participant"].unique()):
        d = df[df["participant"] == person]
        if d["stress"].nunique() < 2 or d["story_id"].nunique() < 5:
            continue
        probs = np.zeros(len(d))
        for tr, te in GroupKFold(n_splits=5).split(d, d["stress"], d["story_id"]):
            model.fit(d.iloc[tr][features], d.iloc[tr]["stress"])
            probs[te] = model.predict_proba(d.iloc[te][features])[:, 1]
        aucs[person] = roc_auc_score(d["stress"], probs)
    return aucs


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "data")
    df = pd.read_csv(folder / "features.csv")
    out = folder / "results"
    out.mkdir(exist_ok=True)
    lines = [f"# Results ({df['participant'].nunique()} people, {len(df)} sentences)\n"]

    stress_check(df, lines)
    if "condition" not in df:  # very old features.csv
        df["condition"] = np.where(df["stress"] == 1, "stress", "calm")
    compare_two(df, lines, "condition", "calm", "stress", "2. All calm parts vs all stress parts"
                ).to_csv(out / "calm_vs_stress.csv", index=False)
    parts = set(df["part"].astype(str))
    if {"B1", "A2"} <= parts:
        compare_two(df, lines, "part", "B1", "A2", "2b. Recovery: Part 2 (B1, stress) vs Part 3 (A2, calm again)",
                    "If a feature changed in the stress part and goes BACK in the next calm part, the change was probably stress, not tiredness."
                    ).to_csv(out / "recovery_B1_vs_A2.csv", index=False)
    if {"B2", "A3"} <= parts:
        compare_two(df, lines, "part", "B2", "A3", "2c. Recovery: Part 4 (B2, stress) vs Part 5 (A3, calm again)"
                    ).to_csv(out / "recovery_B2_vs_A3.csv", index=False)
    if {"A1", "A3"} <= parts:
        compare_two(df, lines, "part", "A1", "A3", "2d. Tiredness check: Part 1 (A1) vs Part 5 (A3), both calm",
                    "If A1 and A3 are similar, tiredness did not change the eyes much."
                    ).to_csv(out / "tiredness_A1_vs_A3.csv", index=False)
    excl = folder / "excluded.csv"
    if excl.exists() and len(pd.read_csv(excl)):
        lines.insert(1, f"Excluded by the calibration rule: {', '.join(pd.read_csv(excl).participant.astype(str))}\n")

    lines.append("## 3. AI model: calm or stress? Leave-one-person-out\n")
    # All 5 parts are used: calm parts = 0, stress parts = 1.
    for c in EYE_FEATURES + TIME_FEATURES:  # older data has no word features
        if c not in df:
            df[c] = np.nan
    z = per_person_z(df, EYE_FEATURES + TIME_FEATURES)
    models = {
        "chance (always guess the most common)": DummyClassifier(strategy="most_frequent"),
        "logistic regression": make_pipeline(SimpleImputer(keep_empty_features=True), StandardScaler(), LogisticRegression(max_iter=1000)),
        "random forest": make_pipeline(SimpleImputer(keep_empty_features=True), RandomForestClassifier(n_estimators=300, min_samples_leaf=3, random_state=0)),
    }
    results = []
    n_people = df["participant"].nunique()
    for feats, label in [(EYE_FEATURES, "eye features only"), (EYE_FEATURES + TIME_FEATURES, "eye + reading time")]:
        lines.append(f"### {label}")
        if n_people < 2:
            lines.append("Leave-one-person-out needs at least 2 people (better 5). Skipped for now.")
        for name, model in models.items():
            if n_people < 2:
                break
            r = leave_one_person_out(z, feats, model, name)
            r["features"] = label
            results.append(r)
            lines.append(f"{name:40s} accuracy {r['accuracy']:.2f}  balanced {r['balanced_accuracy']:.2f}  AUC {r['auc']:.2f}")
            lines.append(f"{'':40s} per person: " + ", ".join(f"{k} {v:.2f}" for k, v in r["per_person"].items()))
        lines.append("")
    lines.append("AUC: 0.5 = guessing, 1.0 = perfect. Compare every model with the 'chance' line.")
    if n_people < 5:
        lines.append(f"WARNING: only {n_people} people. These numbers are NOT stable yet. Run again when more people finish.")
    lines.append("")

    lines.append("## 3b. Easier test, inside each person (hide stories, not people)\n")
    lines.append("Does the model find calm vs stress for the SAME person on stories it did not see?")
    lines.append("This works even with 1 person. But it is easier than section 3, so report section 3 as the main result.\n")
    for name in ["logistic regression", "random forest"]:
        aucs = within_person(z, EYE_FEATURES, models[name], name)
        lines.append(f"{name:40s} AUC per person (eye only): " + (", ".join(f"{k} {v:.2f}" for k, v in aucs.items()) or "not enough data"))
    lines.append("")

    # Which features does the random forest use most?
    rf = models["random forest"].fit(z[EYE_FEATURES], z["stress"])
    imp = pd.Series(rf[-1].feature_importances_, index=EYE_FEATURES).sort_values(ascending=False)
    lines.append("## 4. Most useful eye features (random forest)\n")
    lines.append(imp.round(3).to_string())
    imp.to_csv(out / "feature_importance.csv")
    pd.DataFrame([{k: v for k, v in r.items() if k != "per_person"} for r in results], columns=["model", "accuracy", "balanced_accuracy", "auc", "features"]).to_csv(out / "model_scores.csv", index=False)

    text = "\n".join(lines)
    (out / "results.md").write_text(text)
    print(text)
    print(f"\nSaved in {out}")


if __name__ == "__main__":
    main()
