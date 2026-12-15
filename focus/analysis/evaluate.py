"""Evaluate the Focus Timer prototype from the downloaded files.

How to use (see ../GUIDE.md):
    pip install pandas scikit-learn
    python evaluate.py DATA_FOLDER  [--out results]

DATA_FOLDER holds the files from the "Download data" button, for one or more
sessions (ID_focus_windows.csv, ID_focus_session.json, ...). Sub-folders are fine.

It makes 4 tables (CSV) in the --out folder and prints them:
  1. model_check.csv   How well the AI tells "focused" from "distracted" for each
                       person (random forest, eye gaze only, 5-fold time-block test).
                       Also split by kind of distraction (look away / daydream).
  2. new_person.csv    Same model, but trained on the OTHER people (needs 2+ people).
                       Shows if one model could work for everybody.
  3. sessions.csv      Each focus session: how often the AI saw distraction, number of
                       sprints, sprint sentences read in time, questions correct, and
                       the user's answers to "were you distracted?" (yes = AI was right).
  4. nudge_vs_control.csv  Sessions with the timer (nudge) vs without (?nudge=0).

Only numbers are computed here. The text of the report is yours to write.
"""
import argparse
import glob
import json
import os

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score

# Eye gaze features only (same list as focus/ai.js).
FEATURES = ['gaze_lost', 'off_text', 'off_screen', 'gaze_speed', 'x_spread', 'y_spread', 'reading_steps']


def load(folder):
    """Read every session in the folder. Returns a list of dicts."""
    sessions = []
    for path in sorted(glob.glob(os.path.join(folder, '**', '*_focus_windows.csv'), recursive=True)):
        sid = os.path.basename(path).replace('_focus_windows.csv', '')
        base = path.replace('_focus_windows.csv', '')
        s = {'id': sid, 'windows': pd.read_csv(path)}
        for name in ['sentences', 'answers', 'feedback', 'events']:
            p = f'{base}_focus_{name}.csv'
            s[name] = pd.read_csv(p) if os.path.exists(p) and os.path.getsize(p) > 0 else pd.DataFrame()
        p = f'{base}_focus_session.json'
        s['info'] = json.load(open(p)) if os.path.exists(p) else {}
        sessions.append(s)
    return sessions


def training_rows(s):
    """Training windows: label 0 = focused, 1 = distracted. z-scored with the person's own focused baseline."""
    w = s['windows']
    t = w[w['phase'].astype(str).str.startswith('train_')].copy()
    t = t[t['label'].isin([0, 1])]
    base = t[t['label'] == 0][FEATURES]
    mean, sd = base.mean(), base.std().replace(0, np.nan).fillna(1)
    t[FEATURES] = ((t[FEATURES] - mean) / sd).clip(-8, 8).fillna(0)
    t['person'] = s['id']
    return t.reset_index(drop=True)


def model(kind):
    if kind == 'random_forest':
        return RandomForestClassifier(n_estimators=200, max_depth=5, min_samples_leaf=3,
                                      class_weight='balanced', random_state=42)
    return LogisticRegression(class_weight='balanced', max_iter=1000)


def block_cv_auc(t, kind, k=5):
    """5-fold test in time blocks (windows next to each other are almost the same, so no random split)."""
    t = t.copy()
    t['fold'] = 0
    for lab in [0, 1]:
        idx = t.index[t['label'] == lab]
        t.loc[idx, 'fold'] = (np.arange(len(idx)) * k // max(1, len(idx))).astype(int)
    scores, labels = [], []
    for f in range(k):
        train, test = t[t['fold'] != f], t[t['fold'] == f]
        if train['label'].nunique() < 2 or test.empty:
            continue
        m = model(kind).fit(train[FEATURES], train['label'])
        scores += list(m.predict_proba(test[FEATURES])[:, 1])
        labels += list(test['label'])
    return roc_auc_score(labels, scores) if len(set(labels)) == 2 else np.nan


def model_check(sessions):
    out = []
    for s in sessions:
        t = training_rows(s)
        if t['label'].nunique() < 2:
            continue
        row = {'id': s['id'], 'n_focused': int((t['label'] == 0).sum()), 'n_distracted': int((t['label'] == 1).sum())}
        for kind in ['random_forest', 'logistic']:
            row[f'auc_{kind}'] = round(block_cv_auc(t, kind), 3)
        # Which kind of distraction can the eyes show?
        for phase in ['train_look_away', 'train_mind_wander']:
            part = t[(t['label'] == 0) | (t['phase'] == phase)].reset_index(drop=True)
            row[f'auc_rf_{phase.replace("train_", "")}'] = round(block_cv_auc(part, 'random_forest'), 3)
        rf = model('random_forest').fit(t[FEATURES], t['label'])
        top = sorted(zip(FEATURES, rf.feature_importances_), key=lambda x: -x[1])[:3]
        row['top_features'] = ', '.join(f'{f} {v:.2f}' for f, v in top)
        out.append(row)
    return pd.DataFrame(out)


def new_person(sessions):
    """Leave-one-person-out: train on everybody else, test on this person."""
    all_rows = pd.concat([training_rows(s) for s in sessions], ignore_index=True)
    people = all_rows['person'].unique()
    out = []
    if len(people) < 2:
        return pd.DataFrame()
    for p in people:
        train, test = all_rows[all_rows['person'] != p], all_rows[all_rows['person'] == p]
        if train['label'].nunique() < 2 or test['label'].nunique() < 2:
            continue
        row = {'test_person': p}
        for kind in ['random_forest', 'logistic']:
            m = model(kind).fit(train[FEATURES], train['label'])
            row[f'auc_{kind}'] = round(roc_auc_score(test['label'], m.predict_proba(test[FEATURES])[:, 1]), 3)
        out.append(row)
    return pd.DataFrame(out)


def session_summary(sessions):
    out = []
    for s in sessions:
        w = s['windows']
        sess = w[w['phase'] == 'session']
        if sess.empty:
            continue
        thr = s['info'].get('settings', {}).get('threshold', 0.6)
        sent = s['sentences']
        sent = sent[sent['phase'] == 'session'] if not sent.empty else sent
        sprint = sent[sent['limit_ms'].notna()] if not sent.empty else sent
        normal = sent[sent['limit_ms'].isna()] if not sent.empty else sent
        ans = s['answers']
        fb = s['feedback']
        ev = s['events']
        row = {
            'id': s['id'],
            'nudge': s['info'].get('nudge', True),
            'minutes_watched': round(len(sess) / 60, 1),  # AI windows (1 per second), questions not counted
            'pct_time_distracted': round(100 * (sess['p_smooth'] >= thr).mean(), 1),
            'detections': int((ev['event'] == 'distraction_detected').sum()) if not ev.empty else 0,
            'sprints': int((ev['event'] == 'sprint_start').sum()) if not ev.empty else 0,
            'sprint_sentences_in_time': f'{int(sprint["in_time"].sum())}/{len(sprint)}' if len(sprint) else '',
            'ms_per_letter_normal': round((normal['ms'] / normal['chars']).median(), 1) if len(normal) else np.nan,
            'ms_per_letter_sprint': round((sprint['ms'] / sprint['chars']).median(), 1) if len(sprint) else np.nan,
            'questions_correct': f'{int(ans["correct"].sum())}/{len(ans)}' if not ans.empty else '',
            'pct_correct': round(100 * ans['correct'].mean(), 1) if not ans.empty else np.nan,
            'said_yes_distracted': int((fb['answer'] == 'yes').sum()) if not fb.empty else 0,
            'said_no': int((fb['answer'] == 'no').sum()) if not fb.empty else 0,
            'said_unsure_or_none': int(fb['answer'].isin(['unsure', 'no_answer']).sum()) if not fb.empty else 0,
        }
        answered = row['said_yes_distracted'] + row['said_no']
        # Precision of the AI's alarms, as judged by the user.
        row['ai_right_pct'] = round(100 * row['said_yes_distracted'] / answered, 1) if answered else np.nan
        out.append(row)
    return pd.DataFrame(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('folder')
    ap.add_argument('--out', default='results')
    a = ap.parse_args()
    sessions = load(a.folder)
    if not sessions:
        raise SystemExit(f'No *_focus_windows.csv files found in {a.folder}')
    os.makedirs(a.out, exist_ok=True)
    print(f'Found {len(sessions)} session(s): {", ".join(s["id"] for s in sessions)}\n')
    tables = {'model_check': model_check(sessions), 'new_person': new_person(sessions), 'sessions': session_summary(sessions)}
    ss = tables['sessions']
    if not ss.empty and ss['nudge'].nunique() == 2:
        tables['nudge_vs_control'] = ss.groupby('nudge')[['pct_time_distracted', 'pct_correct', 'ms_per_letter_normal']].mean().round(1).reset_index()
    for name, df in tables.items():
        df.to_csv(os.path.join(a.out, f'{name}.csv'), index=False)
        print(f'== {name} ==')
        print(df.to_string(index=False) if not df.empty else '(not enough data)')
        print()


if __name__ == '__main__':
    main()
