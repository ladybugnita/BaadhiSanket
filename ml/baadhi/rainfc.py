
from __future__ import annotations

import json

import joblib
import lightgbm as lgb
import numpy as np
import pandas as pd

from . import config as C
from .evaluate import _cls, _reg, case_studies, event_lead_times, load_margins
from .features import make_features, make_target, split_masks
from .train import PARAMS, choose_margin

ZONES = {p["id"]: p["zone"] for p in C.RAIN_POINTS}
UPPER = [p for p, z in ZONES.items() if z == "upper"]

def perfect_forecast(daily: pd.DataFrame) -> pd.DataFrame:
    fc = pd.DataFrame(index=daily.index)
    for k in C.HORIZONS:
        fc[f"fc_basin_d{k}"] = daily["rain_basin"].shift(-k)
        fc[f"fc_upper_d{k}"] = daily["rain_upper"].shift(-k)
    return fc


def archived_forecast(arch: pd.DataFrame) -> pd.DataFrame:
    """arch: rows (date, point_id, fc_d1..fc_d3) where date is the TARGET day."""
    fc = None
    for k in C.HORIZONS:
        p = arch.pivot_table(index="date", columns="point_id", values=f"fc_d{k}")
        full = pd.date_range(p.index.min(), p.index.max(), freq="D")
        p = p.reindex(full)
        part = pd.DataFrame({
            f"fc_basin_d{k}": p.mean(axis=1, skipna=False),
            f"fc_upper_d{k}": p[[c for c in UPPER if c in p.columns]].mean(axis=1, skipna=False),
        }).shift(-k)  # forecast for day t+k was issued on day t
        fc = part if fc is None else fc.join(part, how="outer")
    fc.index.name = "date"
    return fc


def live_forecast(weather: pd.DataFrame, issued: pd.Timestamp) -> pd.DataFrame:
    """weather: Open-Meteo Forecast API rows (date, point_id, precip_mm)."""
    p = weather.pivot_table(index="date", columns="point_id", values="precip_mm")
    row = {}
    for k in C.HORIZONS:
        day = issued + pd.Timedelta(days=k)
        if day not in p.index:
            return pd.DataFrame()
        row[f"fc_basin_d{k}"] = float(p.loc[day].mean())
        row[f"fc_upper_d{k}"] = float(p.loc[day, [c for c in UPPER if c in p.columns]].mean())
    return pd.DataFrame([row], index=[issued])


def rain_features(fc: pd.DataFrame, horizon: int) -> pd.DataFrame:
    """Forecast rain for each day up to the target day, plus the headwater total."""
    X = pd.DataFrame(index=fc.index)
    for k in range(1, horizon + 1):
        X[f"rainfc_basin_d{k}"] = fc[f"fc_basin_d{k}"]
    X["rainfc_upper_sum"] = sum(fc[f"fc_upper_d{k}"] for k in range(1, horizon + 1))
    return X


def load_archive() -> pd.DataFrame | None:
    p = C.RAW_DIR / "rain_forecast_archive.csv"
    return pd.read_csv(p, parse_dates=["date"]) if p.exists() else None


# ------------------------------------------------------------------ training

def train_rainfc(df: pd.DataFrame | None = None) -> dict:
    if df is None:
        df = pd.read_csv(C.PROCESSED_DIR / "daily.csv", index_col="date", parse_dates=True)
    thr = json.loads((C.MODEL_DIR / "thresholds.json").read_text())  
    perfect = perfect_forecast(df)
    arch = load_archive()
    archived = archived_forecast(arch) if arch is not None else None

    summary, backtest = {}, []
    for sid in C.STATION_IDS:
        X_base = make_features(df, sid)
        for h in C.HORIZONS:
            y_all = make_target(df, sid, h)
            X_all = X_base.join(rain_features(perfect, h))
            ok = X_all.notna().all(axis=1) & y_all.notna()
            X, y = X_all[ok], y_all[ok]
            tr, va, te = split_masks(X.index)

            m1 = lgb.LGBMRegressor(**PARAMS)
            m1.fit(X[tr], y[tr], eval_set=[(X[va], y[va])], eval_metric="l1",
                   callbacks=[lgb.early_stopping(100, verbose=False)])
            best_iter = m1.best_iteration_ or PARAMS["n_estimators"]
            val_pred_q = X.loc[va, "q_t"].to_numpy() + m1.predict(X[va], num_iteration=best_iter)
            val_obs_q = X.loc[va, "q_t"].to_numpy() + y[va].to_numpy()
            margin = choose_margin(val_pred_q, val_obs_q, thr[sid]["warning"])

            final = lgb.LGBMRegressor(**{**PARAMS, "n_estimators": best_iter})
            final.fit(X[tr | va], y[tr | va])
            joblib.dump({"model": final, "features": list(X.columns), "margin": margin,
                         "station_id": sid, "horizon": h, "best_iter": int(best_iter),
                         "variant": "rainfc"},
                        C.MODEL_DIR / f"{sid}_h{h}_rainfc.joblib")

            q_t = X.loc[te, "q_t"]
            bt = pd.DataFrame({
                "station_id": sid, "horizon": h, "issued_on": X.index[te],
                "target_date": X.index[te] + pd.Timedelta(days=h),
                "observed": (q_t + y[te]).to_numpy(), "baseline": q_t.to_numpy(),
                "predicted_perfect": (q_t + final.predict(X[te])).clip(lower=0).to_numpy(),
                "predicted_real": np.nan,
            })
            if archived is not None:
                X_real = X_base.join(rain_features(archived, h)).loc[X.index[te]]
                has = X_real.notna().all(axis=1).to_numpy()
                if has.any():
                    pr = X_real.loc[has, "q_t"] + final.predict(X_real.loc[has, X.columns])
                    bt.loc[has, "predicted_real"] = pr.clip(lower=0).to_numpy()
            backtest.append(bt)
            imp = sorted(zip(final.feature_importances_.tolist(), X.columns), reverse=True)[:8]
            summary[f"{sid}_h{h}"] = {"best_iter": int(best_iter), "margin": margin,
                                      "top_features": [f for _, f in imp]}
            print(f"[rainfc] {sid} h={h}: trees={best_iter} margin={margin} "
                  f"real-forecast test days={int(bt.predicted_real.notna().sum())}")

    pd.concat(backtest, ignore_index=True).to_csv(C.PROCESSED_DIR / "backtest_rainfc.csv", index=False)
    (C.MODEL_DIR / "training_summary_rainfc.json").write_text(json.dumps(summary, indent=2))
    return summary


# ---------------------------------------------------------------- evaluation

def load_rainfc_margins() -> dict:
    out = {}
    for sid in C.STATION_IDS:
        for h in C.HORIZONS:
            p = C.MODEL_DIR / f"{sid}_h{h}_rainfc.joblib"
            out[(sid, h)] = joblib.load(p)["margin"] if p.exists() else 1.0
    return out


def _block(g, col, thr_w, thr_d, margin) -> dict:
    obs = g.observed.to_numpy()
    pred = g[col].to_numpy()
    monsoon = g.target_date.dt.month.between(6, 9).to_numpy()
    return {
        **_reg(obs, pred),
        "mae_monsoon": _reg(obs[monsoon], pred[monsoon])["mae"] if monsoon.any() else None,
        "warning_or_above": _cls(obs >= thr_w, pred >= margin * thr_w),
        "danger": _cls(obs >= thr_d, pred >= margin * thr_d),
    }


def _with_predicted(bt: pd.DataFrame, col: str) -> pd.DataFrame:
    out = bt[["station_id", "horizon", "issued_on", "target_date", "observed", "baseline"]].copy()
    out["predicted"] = bt[col]
    return out


def evaluate_rainfc() -> dict:
    old = pd.read_csv(C.PROCESSED_DIR / "backtest.csv", parse_dates=["issued_on", "target_date"])
    new = pd.read_csv(C.PROCESSED_DIR / "backtest_rainfc.csv", parse_dates=["issued_on", "target_date"])
    thr = json.loads((C.MODEL_DIR / "thresholds.json").read_text())
    m_old, m_new = load_margins(), load_rainfc_margins()
    bt = new.merge(old[["station_id", "horizon", "issued_on", "predicted"]].rename(
        columns={"predicted": "predicted_old"}), on=["station_id", "horizon", "issued_on"], how="inner")

    rows = []
    for (sid, h), g in bt.groupby(["station_id", "horizon"]):
        w, d = thr[sid]["warning"], thr[sid]["danger"]
        real = g[g.predicted_real.notna()]
        row = {"station_id": sid, "horizon_days": int(h),
               "alert_margin_old": m_old[(sid, h)], "alert_margin_rainfc": m_new[(sid, h)],
               "upper_bound": {"days": int(len(g)),
                               "old_model": _block(g, "predicted_old", w, d, m_old[(sid, h)]),
                               "rainfc_perfect": _block(g, "predicted_perfect", w, d, m_new[(sid, h)]),
                               "baseline": _block(g, "baseline", w, d, 1.0)},
               "real_forecast": None}
        if len(real):
            row["real_forecast"] = {
                "days": int(len(real)), "from": str(real.issued_on.min().date()),
                "to": str(real.target_date.max().date()),
                "warning_days": int((real.observed >= w).sum()), "danger_days": int((real.observed >= d).sum()),
                "old_model": _block(real, "predicted_old", w, d, m_old[(sid, h)]),
                "rainfc_real": _block(real, "predicted_real", w, d, m_new[(sid, h)]),
                "baseline": _block(real, "baseline", w, d, 1.0),
                "average_mae": _reg(real.observed, (real.predicted_old + real.predicted_real) / 2)["mae"],
            }
            o, n = row["real_forecast"]["old_model"]["mae"], row["real_forecast"]["rainfc_real"]["mae"]
            row["real_forecast"]["mae_change_vs_old_pct"] = 100 * (o - n) / o if o else None
        rows.append(row)

    real_bt = bt[bt.predicted_real.notna()]
    events_old = event_lead_times(_with_predicted(real_bt, "predicted_old"), thr, m_old)
    events_new = event_lead_times(_with_predicted(real_bt, "predicted_real"), thr, m_new)
    events = [{**eo, "rainfc_lead_hours": en["model_lead_hours"], "old_model_lead_hours": eo["model_lead_hours"]}
              for eo, en in zip(events_old, events_new)]
    cases_new = case_studies(_with_predicted(real_bt, "predicted_real"), thr, m_new)
    cases_old = case_studies(_with_predicted(real_bt, "predicted_old"), thr, m_old)
    cases = [{**cn, "old_model_forecasts_for_peak_m3s": co.get("forecasts_for_peak_m3s"),
              "old_model_lead_hours": co.get("model_lead_hours")}
             for cn, co in zip(cases_new, cases_old)]

    result = {"metrics": rows, "events_real_forecast_period": events, "case_studies": cases,
              "rain_forecast_check": rain_forecast_check(),
              "notes": [
                  "upper_bound uses the rain that really fell as the forecast (perfect forecast). It is NOT the real skill.",
                  "real_forecast uses archived Open-Meteo forecasts issued at the time; old model, new model and "
                  "baseline are scored on the same days.",
                  "The rain-forecast model is trained on perfect rain, so it may trust real forecasts too much.",
              ]}
    (C.PROCESSED_DIR / "evaluation_rainfc.json").write_text(json.dumps(result, indent=2, default=str))
    write_rainfc_table(result)
    print(f"[rainfc] evaluated {len(rows)} station/horizon pairs, "
          f"{len(events)} events in the real-forecast period")
    return result


def rain_forecast_check() -> dict | None:
    """How close were the archived forecasts to ERA5 rain (the training input)?"""
    arch = load_archive()
    if arch is None:
        return None
    daily = pd.read_csv(C.PROCESSED_DIR / "daily.csv", index_col="date", parse_dates=True)
    out = {}
    for k in C.HORIZONS:
        fc = arch.pivot_table(index="date", columns="point_id", values=f"fc_d{k}").mean(axis=1, skipna=False)
        both = pd.concat([fc.rename("fc"), daily["rain_basin"].rename("era5")], axis=1, sort=True).dropna()
        mon = both[both.index.month.isin([6, 7, 8, 9])]
        out[f"d{k}"] = {"days": int(len(both)), "corr": float(both.fc.corr(both.era5)),
                        "monsoon_mean_fc_mm": float(mon.fc.mean()), "monsoon_mean_era5_mm": float(mon.era5.mean()),
                        "mae_mm": float((both.fc - both.era5).abs().mean())}
    return out


def _f(v, d=2):
    return "n/a" if v is None else f"{v:.{d}f}"


def write_rainfc_table(result: dict) -> None:
    lines = ["# Rain-forecast model results (auto-generated)", "",
             "## Honest test: real archived rain forecasts", "",
             "| Station | Lead | Days | MAE old | MAE +rain fc | MAE average of both | MAE baseline | Change vs old | "
             "Warning+ recall old / new | Warning+ precision old / new | Danger missed old / new | "
             "Danger false alarms old / new |",
             "|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in result["metrics"]:
        rf = r["real_forecast"]
        if not rf:
            continue
        o, n, b = rf["old_model"], rf["rainfc_real"], rf["baseline"]
        lines.append(
            f"| {r['station_id']} | {24 * r['horizon_days']}h | {rf['days']} | {o['mae']:.1f} | {n['mae']:.1f} | "
            f"{rf['average_mae']:.1f} | "
            f"{b['mae']:.1f} | {_f(rf['mae_change_vs_old_pct'], 1)}% | "
            f"{_f(o['warning_or_above']['recall'])} / {_f(n['warning_or_above']['recall'])} | "
            f"{_f(o['warning_or_above']['precision'])} / {_f(n['warning_or_above']['precision'])} | "
            f"{o['danger']['misses']} / {n['danger']['misses']} of {rf['danger_days']} | "
            f"{o['danger']['false_alarms']} / {n['danger']['false_alarms']} |")
    lines += ["", "## Upper bound: perfect rain forecast, 2020 onwards (not real skill)", "",
              "| Station | Lead | MAE old | MAE +perfect rain | Warning+ recall old / new | Danger missed old / new |",
              "|---|---|---|---|---|---|"]
    for r in result["metrics"]:
        u = r["upper_bound"]
        o, n = u["old_model"], u["rainfc_perfect"]
        lines.append(f"| {r['station_id']} | {24 * r['horizon_days']}h | {o['mae']:.1f} | {n['mae']:.1f} | "
                     f"{_f(o['warning_or_above']['recall'])} / {_f(n['warning_or_above']['recall'])} | "
                     f"{o['danger']['misses']} / {n['danger']['misses']} |")
    ev = pd.DataFrame(result["events_real_forecast_period"])
    if len(ev):
        lines += ["", "## Event onsets in the real-forecast period", "",
                  "| Station | Events | Warned >= 48h ahead old / new | Warned >= 24h ahead old / new |", "|---|---|---|---|"]
        for sid, g in ev.groupby("station_id"):
            lines.append(f"| {sid} | {len(g)} | {(g.old_model_lead_hours >= 48).sum()} / "
                         f"{(g.rainfc_lead_hours >= 48).sum()} | {(g.old_model_lead_hours >= 24).sum()} / "
                         f"{(g.rainfc_lead_hours >= 24).sum()} |")
    chk = result.get("rain_forecast_check")
    if chk:
        lines += ["", "## Rain forecast vs ERA5 (basin mean, mm/day)", "",
                  "| Lead | Days | Correlation | MAE mm | Monsoon mean forecast / ERA5 |", "|---|---|---|---|---|"]
        for k, c in chk.items():
            lines.append(f"| {k} | {c['days']} | {c['corr']:.2f} | {c['mae_mm']:.1f} | "
                         f"{c['monsoon_mean_fc_mm']:.1f} / {c['monsoon_mean_era5_mm']:.1f} |")
    (C.PROCESSED_DIR / "results_rainfc.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    train_rainfc()
    evaluate_rainfc()
