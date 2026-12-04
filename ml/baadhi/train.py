
from __future__ import annotations

import json

import warnings

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from . import config as C
from .features import make_features, make_target, split_masks
from .thresholds import fit_thresholds

PARAMS = dict(n_estimators=3000, learning_rate=0.03, num_leaves=31, min_child_samples=20,
              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0,
              random_state=42, verbose=-1)
warnings.filterwarnings("ignore", category=FutureWarning)
warnings.filterwarnings("ignore", message=".*eval_set.*")
MARGINS = np.round(np.arange(0.60, 1.01, 0.05), 2)


def f_beta(tp, fp, fn, beta=2.0):
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    return (1 + beta**2) * p * r / (beta**2 * p + r) if p + r else 0.0


def choose_margin(pred_q, obs_q, warning) -> float:
    
    best, best_m = -1.0, 1.0
    obs_alert = obs_q >= warning
    if obs_alert.sum() == 0:
        return 1.0
    for m in MARGINS:
        pa = pred_q >= m * warning
        score = f_beta((pa & obs_alert).sum(), (pa & ~obs_alert).sum(), (~pa & obs_alert).sum())
        if score > best + 1e-9:
            best, best_m = score, float(m)
    return best_m


def train_all(df: pd.DataFrame | None = None) -> dict:
    if df is None:
        df = pd.read_csv(C.PROCESSED_DIR / "daily.csv", index_col="date", parse_dates=True)
    C.MODEL_DIR.mkdir(parents=True, exist_ok=True)
    train_m, _, _ = split_masks(df.index)

    thresholds = {sid: fit_thresholds(df.loc[train_m, f"q_{sid}"]) for sid in C.STATION_IDS}
    (C.MODEL_DIR / "thresholds.json").write_text(json.dumps(thresholds, indent=2))

    summary, backtest = {}, []
    for sid in C.STATION_IDS:
        X_all = make_features(df, sid)
        for h in C.HORIZONS:
            y_all = make_target(df, sid, h)
            ok = X_all.notna().all(axis=1) & y_all.notna()
            X, y = X_all[ok], y_all[ok]
            tr, va, te = split_masks(X.index)

            m1 = lgb.LGBMRegressor(**PARAMS)
            m1.fit(X[tr], y[tr], eval_set=[(X[va], y[va])], eval_metric="l1",
                   callbacks=[lgb.early_stopping(100, verbose=False)])
            best_iter = m1.best_iteration_ or PARAMS["n_estimators"]
            val_pred_q = X.loc[va, "q_t"].to_numpy() + m1.predict(X[va], num_iteration=best_iter)
            val_obs_q = X.loc[va, "q_t"].to_numpy() + y[va].to_numpy()
            margin = choose_margin(val_pred_q, val_obs_q, thresholds[sid]["warning"])

            final = lgb.LGBMRegressor(**{**PARAMS, "n_estimators": best_iter})
            final.fit(X[tr | va], y[tr | va])
            joblib.dump({"model": final, "features": list(X.columns), "margin": margin,
                         "station_id": sid, "horizon": h, "best_iter": int(best_iter)},
                        C.MODEL_DIR / f"{sid}_h{h}.joblib")

            q_t = X.loc[te, "q_t"]
            pred = q_t + final.predict(X[te])
            bt = pd.DataFrame({
                "station_id": sid, "horizon": h, "issued_on": X.index[te],
                "target_date": X.index[te] + pd.Timedelta(days=h),
                "observed": (q_t + y[te]).to_numpy(), "predicted": pred.clip(lower=0).to_numpy(),
                "baseline": q_t.to_numpy(),
            })
            backtest.append(bt)
            imp = sorted(zip(final.feature_importances_.tolist(), X.columns), reverse=True)[:8]
            summary[f"{sid}_h{h}"] = {"best_iter": int(best_iter), "margin": margin,
                                      "n_train": int((tr | va).sum()), "n_test": int(te.sum()),
                                      "top_features": [f for _, f in imp]}
            print(f"[train] {sid} h={h}: trees={best_iter} margin={margin} test_days={te.sum()}")

    bt_all = pd.concat(backtest, ignore_index=True)
    C.PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    bt_all.to_csv(C.PROCESSED_DIR / "backtest.csv", index=False)
    (C.MODEL_DIR / "training_summary.json").write_text(json.dumps(summary, indent=2))
    return summary


if __name__ == "__main__":
    train_all()
