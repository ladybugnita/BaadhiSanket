
from __future__ import annotations

import json

import joblib
import numpy as np
import pandas as pd

from . import config as C


def _reg(obs, pred):
    err = np.asarray(pred, dtype=float) - np.asarray(obs, dtype=float)
    return {"mae": float(np.mean(np.abs(err))), "rmse": float(np.sqrt(np.mean(err ** 2)))}


def _cls(obs_alert, pred_alert):
    tp = int((obs_alert & pred_alert).sum())
    fp = int((~obs_alert & pred_alert).sum())
    fn = int((obs_alert & ~pred_alert).sum())
    return {"tp": tp, "false_alarms": fp, "misses": fn,
            "precision": tp / (tp + fp) if tp + fp else None,
            "recall": tp / (tp + fn) if tp + fn else None}


def load_margins() -> dict:
    out = {}
    for sid in C.STATION_IDS:
        for h in C.HORIZONS:
            p = C.MODEL_DIR / f"{sid}_h{h}.joblib"
            out[(sid, h)] = joblib.load(p)["margin"] if p.exists() else 1.0
    return out


def evaluate_all() -> dict:
    bt = pd.read_csv(C.PROCESSED_DIR / "backtest.csv", parse_dates=["issued_on", "target_date"])
    thr = json.loads((C.MODEL_DIR / "thresholds.json").read_text())
    margins = load_margins()
    rows = []
    for (sid, h), g in bt.groupby(["station_id", "horizon"]):
        w, d = thr[sid]["warning"], thr[sid]["danger"]
        m = margins[(sid, h)]
        monsoon = g["target_date"].dt.month.between(6, 9)
        row = {"station_id": sid, "horizon_days": int(h), "alert_margin": m, "test_days": int(len(g)),
               "model": _reg(g.observed, g.predicted), "baseline": _reg(g.observed, g.baseline),
               "model_monsoon": _reg(g.observed[monsoon], g.predicted[monsoon]),
               "baseline_monsoon": _reg(g.observed[monsoon], g.baseline[monsoon])}
        obs = g.observed.to_numpy()
        for name, thr_v in (("warning_or_above", w), ("danger", d)):
            obs_a = obs >= thr_v
            row[name] = {
                "threshold_m3s": thr_v,
                "observed_days": int(obs_a.sum()),
                "model_with_margin": _cls(obs_a, g.predicted.to_numpy() >= m * thr_v),
                "model_no_margin": _cls(obs_a, g.predicted.to_numpy() >= thr_v),
                "baseline": _cls(obs_a, g.baseline.to_numpy() >= thr_v),
            }
        b, mo = row["baseline"]["mae"], row["model"]["mae"]
        row["mae_improvement_pct"] = 100 * (b - mo) / b if b else None
        rows.append(row)

    events = event_lead_times(bt, thr, margins)
    cases = case_studies(bt, thr, margins)
    result = {"metrics": rows, "event_lead_times": events, "case_studies": cases,
              "test_period_start": str(bt.issued_on.min().date()),
              "test_period_end": str(bt.target_date.max().date())}
    (C.PROCESSED_DIR / "evaluation.json").write_text(json.dumps(result, indent=2, default=str))
    write_results_table(rows, events)
    print(f"[evaluate] {len(rows)} station/horizon results, {len(events)} test-period events")
    return result


def _lead_time(bt_s, day, thr_v, margins, sid):
    """Largest horizon h such that the forecast issued h days before `day`
    already predicted >= margin*threshold for `day`. 0 = no advance warning."""
    lead_model, lead_base = 0, 0
    for h in C.HORIZONS:
        r = bt_s[(bt_s.horizon == h) & (bt_s.target_date == day)]
        if r.empty:
            continue
        if r.predicted.iloc[0] >= margins[(sid, h)] * thr_v:
            lead_model = max(lead_model, h)
        if r.baseline.iloc[0] >= thr_v:
            lead_base = max(lead_base, h)
    return lead_model, lead_base


def event_lead_times(bt, thr, margins) -> list[dict]:
    """An 'event' starts on a day the observed flow crosses Warning from below."""
    out = []
    for sid in C.STATION_IDS:
        s = (bt[(bt.station_id == sid) & (bt.horizon == 1)]
             .set_index("target_date").observed.sort_index())
        w, d = thr[sid]["warning"], thr[sid]["danger"]
        above = s >= w
        starts = s.index[above & ~above.shift(1, fill_value=False)]
        bt_s = bt[bt.station_id == sid]
        for day in starts:
            end = day
            while (end + pd.Timedelta(days=1)) in s.index and s[end + pd.Timedelta(days=1)] >= w:
                end += pd.Timedelta(days=1)
            peak = s[day:end]
            lm, lb = _lead_time(bt_s, day, w, margins, sid)
            out.append({"station_id": sid, "start": str(day.date()), "end": str(end.date()),
                        "peak_date": str(peak.idxmax().date()), "peak_m3s": float(peak.max()),
                        "reached_danger": bool(peak.max() >= d),
                        "model_lead_hours": 24 * lm, "baseline_lead_hours": 24 * lb})
    return out


def case_studies(bt, thr, margins) -> list[dict]:
    out = []
    for cs in C.CASE_STUDIES:
        for sid in C.STATION_IDS:
            g = bt[(bt.station_id == sid) & (bt.horizon == 1)]
            win = g[(g.target_date >= cs["start"]) & (g.target_date <= cs["end"])]
            if win.empty:
                out.append({**cs, "station_id": sid, "status": "no data in window"})
                continue
            pk = win.loc[win.observed.idxmax()]
            w, d = thr[sid]["warning"], thr[sid]["danger"]
            level = "DANGER" if pk.observed >= d else "WARNING" if pk.observed >= w else "NORMAL"
            lm, _ = _lead_time(bt[bt.station_id == sid], pk.target_date, w, margins, sid)
            forecasts = {}
            for h in C.HORIZONS:
                r = bt[(bt.station_id == sid) & (bt.horizon == h) & (bt.target_date == pk.target_date)]
                if not r.empty:
                    forecasts[f"h{h}"] = float(r.predicted.iloc[0])
            visible = level != "NORMAL"
            out.append({**cs, "station_id": sid, "peak_date": str(pk.target_date.date()),
                        "observed_peak_m3s": float(pk.observed), "observed_level": level,
                        "forecasts_for_peak_m3s": forecasts, "warning_m3s": w, "danger_m3s": d,
                        "model_lead_hours": 24 * lm if visible else None,
                        "status": "visible in GloFAS data" if visible else
                        "NOT visible in daily GloFAS data (peak stayed below Warning)"})
    return out


def _fmt(v, digits=2):
    return "n/a" if v is None else f"{v:.{digits}f}"


def write_results_table(rows, events) -> None:
    lines = ["| Station | Horizon | MAE model | MAE baseline | MAE gain | RMSE model | RMSE baseline | "
             "Warning+ recall model / baseline | Warning+ precision model / baseline | Danger days missed (model) |",
             "|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        wa, da = r["warning_or_above"], r["danger"]
        lines.append(
            f"| {r['station_id']} | {24 * r['horizon_days']}h | {r['model']['mae']:.1f} | {r['baseline']['mae']:.1f} | "
            f"{_fmt(r['mae_improvement_pct'], 1)}% | {r['model']['rmse']:.1f} | {r['baseline']['rmse']:.1f} | "
            f"{_fmt(wa['model_with_margin']['recall'])} / {_fmt(wa['baseline']['recall'])} | "
            f"{_fmt(wa['model_with_margin']['precision'])} / {_fmt(wa['baseline']['precision'])} | "
            f"{da['model_with_margin']['misses']} of {da['observed_days']} |")
    if events:
        ev = pd.DataFrame(events)
        lines += ["", "Event onsets (river first crosses Warning) in the test years:", "",
                  "| Station | Events | Warned >= 24h ahead (model) | Warned >= 24h ahead (baseline) |",
                  "|---|---|---|---|"]
        for sid, g in ev.groupby("station_id"):
            lines.append(f"| {sid} | {len(g)} | {(g.model_lead_hours >= 24).sum()} | "
                         f"{(g.baseline_lead_hours >= 24).sum()} |")
    (C.PROCESSED_DIR / "results_table.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    evaluate_all()
