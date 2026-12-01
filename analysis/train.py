"""Train and test the stress model. One command does everything:

    python train.py DATA_DIR

DATA_DIR holds one folder per participant (the files the reading study saved).

What it does, step by step:
  1. Cuts each session into 20-second windows of reading/question time.
  2. Computes eye features for each window (blink rate, fixations, head movement...).
  3. Compares Block A (calm) and Block B (stress) for each person.
  4. Trains two simple models (logistic regression, random forest) and tests them
     with leave-one-participant-out: train on 4 people, test on the 5th, repeat.
  5. Checks if the result could be luck (permutation test).
  6. Saves everything in the folder "results".

Optional extra (--moment): MOMENT, a pretrained time-series foundation model.
It needs extra installs (see GUIDE.md). The main results do not need it.
"""
import os
import argparse
import warnings

import numpy as np
import pandas as pd
from scipy.stats import spearmanr, wilcoxon
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, balanced_accuracy_score, roc_auc_score
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler

from features import SIGNALS, all_windows

warnings.filterwarnings("ignore")
FEATURES = ["blink_rate", "blink_dur", "open_mean", "open_sd", "fix_rate", "fix_dur", "sacc_rate", "sacc_amp",
            "gaze_sd_x", "gaze_sd_y", "gaze_path", "offscreen_pct", "head_yaw_sd", "head_pitch_sd", "head_speed", "head_dist"]


def per_person_z(df, cols):
    """Each person is compared with themself: z-score every feature within a person.
    This uses no labels, so it is fair in LOPO testing."""
    out = df.copy()
    for c in cols:
        g = out.groupby("participant")[c]
        out[c] = (out[c] - g.transform("mean")) / g.transform("std").replace(0, 1)
    return out


def lopo(X, y, groups, make_model):
    rows, probs = [], np.full(len(y), np.nan)
    for p in np.unique(groups):
        test = groups == p
        train = ~test
        if len(np.unique(y[train])) < 2:
            continue
        model = make_model().fit(X[train], y[train])
        pr = model.predict_proba(X[test])[:, 1]
        probs[test] = pr
        pred = (pr >= 0.5).astype(int)
        auc = roc_auc_score(y[test], pr) if len(np.unique(y[test])) == 2 else np.nan
        rows.append({"participant": p, "n": int(test.sum()), "accuracy": accuracy_score(y[test], pred),
                     "balanced_acc": balanced_accuracy_score(y[test], pred), "auc": auc})
    return pd.DataFrame(rows), probs


def report(name, res, probs, df):
    print(f"\n== {name} ==")
    print(res.round(2).to_string(index=False))
    m = res[["accuracy", "balanced_acc", "auc"]].mean()
    print(f"Mean: accuracy {m['accuracy']:.2f}, balanced accuracy {m['balanced_acc']:.2f}, AUC {m['auc']:.2f}  (chance = 0.50)")
    ok = df["vas"].notna().to_numpy() & ~np.isnan(probs)
    if ok.sum() >= 5:
        r, pval = spearmanr(probs[ok], df["vas"].to_numpy()[ok])
        print(f"Model stress score vs self-rated stress (VAS): Spearman r = {r:.2f}, p = {pval:.3f}, n = {ok.sum()}")


def permutation_test(X, y, groups, make_model, observed_auc):
    """Could the result be luck? Swap the calm/stress labels for some people
    (every possible combination) and train again. If the real labels give a
    better AUC than almost all swapped ones, the result is probably real."""
    people = np.unique(groups)
    if len(people) > 10:
        rng = np.random.default_rng(0)
        flips = [rng.integers(0, 2, len(people)) for _ in range(200)]
    else:
        flips = [np.array([(k >> i) & 1 for i in range(len(people))]) for k in range(1, 2 ** len(people))]
    scores = []
    for f in flips:
        flip_rows = np.isin(groups, people[f == 1])
        y2 = np.where(flip_rows, 1 - y, y)
        res, _ = lopo(X, y2, groups, make_model)
        scores.append(res["auc"].mean())
    scores = np.array(scores)
    # The real labels count as one of the possible label sets.
    p = (1 + np.sum(scores >= observed_auc - 1e-12)) / (1 + len(scores))
    return p, scores


def moment_embeddings(signals, model_name):
    """Frozen MOMENT embeddings. Each signal channel is embedded on its own,
    and the channel embeddings are joined into one vector per window."""
    import torch
    from momentfm import MOMENTPipeline
    model = MOMENTPipeline.from_pretrained(model_name, model_kwargs={"task_name": "embedding"})
    model.init()
    model.eval()
    n, c, length = signals.shape
    # Scale each window and channel on its own (MOMENT expects this).
    x = signals - signals.mean(axis=2, keepdims=True)
    x = x / (signals.std(axis=2, keepdims=True) + 1e-6)
    x = torch.tensor(x.reshape(n * c, 1, length), dtype=torch.float32)
    embs = []
    with torch.no_grad():
        for i in range(0, len(x), 32):
            embs.append(model(x_enc=x[i:i + 32]).embeddings.cpu().numpy())
    e = np.concatenate(embs).reshape(n, -1)
    # Keep each window's level and spread too, which the scaling removed.
    return np.concatenate([e, signals.mean(axis=2), signals.std(axis=2)], axis=1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir")
    ap.add_argument("--moment", action="store_true", help="also test the MOMENT foundation model")
    ap.add_argument("--moment-model", default="AutonLab/MOMENT-1-small")
    ap.add_argument("--out", default="results", help="folder for the result files")
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    df, signals = all_windows(args.data_dir, keep_signals=True)
    if df.empty:
        print("No usable windows found.")
        return
    cols = [c for c in FEATURES if c in df]
    if "gaze_source" in df:
        print("Gaze points from:", ", ".join(f"{k} ({v} windows)" for k, v in df["gaze_source"].value_counts().items()))
    print(f"{len(df)} windows, {df['participant'].nunique()} participants. Calm (A): {(df.stress == 0).sum()}, stress (B): {(df.stress == 1).sum()}")

    # 1. Do the features differ between blocks? One mean per person and block, paired test.
    means = df.groupby(["participant", "block"])[cols].mean().unstack("block")
    print("\n== Block B minus Block A, per person (paired Wilcoxon test) ==")
    for c in cols:
        a, b = means[(c, "A")], means[(c, "B")]
        ok = a.notna() & b.notna()
        diff = (b - a)[ok]
        p = wilcoxon(diff).pvalue if ok.sum() >= 5 and (diff != 0).any() else np.nan
        print(f"{c:15s} mean change {diff.mean():+9.3f}   higher in B for {int((diff > 0).sum())} of {ok.sum()} people   p = {p:.3f}")

    z = per_person_z(df, cols)
    X = z[cols].to_numpy(float)
    y = z["stress"].to_numpy(int)
    groups = z["participant"].to_numpy()
    imp = lambda: SimpleImputer(strategy="constant", fill_value=0.0)

    logreg = lambda: make_pipeline(imp(), LogisticRegression(C=0.5, max_iter=1000))
    forest = lambda: make_pipeline(imp(), RandomForestClassifier(n_estimators=300, min_samples_leaf=3, random_state=0))
    res_lr, probs = lopo(X, y, groups, logreg)
    report("Hand-made features + logistic regression", res_lr, probs, z)
    res_rf, probs_rf = lopo(X, y, groups, forest)
    report("Hand-made features + random forest", res_rf, probs_rf, z)

    p, _ = permutation_test(X, y, groups, logreg, res_lr["auc"].mean())
    print(f"\nPermutation test (logistic regression): p = {p:.3f}. "
          + ("Below 0.05: probably not luck." if p < 0.05 else "Not below 0.05: this could be luck. With few people this is common."))

    z.assign(model_stress_prob=probs_rf).to_csv(os.path.join(args.out, "windows_with_predictions.csv"), index=False)
    pd.concat([res_lr.assign(model="logistic_regression"), res_rf.assign(model="random_forest")]).to_csv(
        os.path.join(args.out, "lopo_results.csv"), index=False)

    rf = make_pipeline(imp(), RandomForestClassifier(n_estimators=300, min_samples_leaf=3, random_state=0)).fit(X, y)
    imps = pd.Series(rf[-1].feature_importances_, index=cols).sort_values(ascending=False)
    print("\nMost useful features (random forest, all data):")
    print(imps.head(8).round(3).to_string())
    imps.to_csv(os.path.join(args.out, "feature_importance.csv"), header=["importance"])
    print(f"\nSaved result files in: {args.out}/")

    if args.moment:
        E = moment_embeddings(signals, args.moment_model)
        Ez = per_person_z(pd.concat([df[["participant"]].reset_index(drop=True), pd.DataFrame(E)], axis=1), list(range(E.shape[1])))
        res, probs = lopo(Ez.drop(columns="participant").to_numpy(float), y, groups,
                          lambda: make_pipeline(imp(), StandardScaler(), LogisticRegression(C=0.05, max_iter=2000)))
        report(f"Foundation model ({args.moment_model}, frozen) + logistic regression", res, probs, z)


if __name__ == "__main__":
    main()
