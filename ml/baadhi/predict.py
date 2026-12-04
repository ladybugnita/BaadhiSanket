
from __future__ import annotations

import json
from datetime import datetime, timezone
from functools import lru_cache

import joblib
import pandas as pd

from . import config as C
from .clean import build_daily
from .features import make_features
from .rainfc import live_forecast, rain_features
from .thresholds import classify


@lru_cache(maxsize=1)
def load_models() -> dict:
    models = {}
    for sid in C.STATION_IDS:
        for h in C.HORIZONS:
            p = C.MODEL_DIR / f"{sid}_h{h}.joblib"
            if not p.exists():
                raise FileNotFoundError(f"{p} missing. Run: python -m scripts.rebuild_all")
            models[(sid, h)] = joblib.load(p)
    return models


@lru_cache(maxsize=1)
def load_rainfc_models() -> dict:
    """Optional second model that also uses the rainfall forecast (baadhi/rainfc.py)."""
    models = {}
    for sid in C.STATION_IDS:
        for h in C.HORIZONS:
            p = C.MODEL_DIR / f"{sid}_h{h}_rainfc.joblib"
            if p.exists():
                models[(sid, h)] = joblib.load(p)
    return models


@lru_cache(maxsize=1)
def load_thresholds() -> dict:
    return json.loads((C.MODEL_DIR / "thresholds.json").read_text())


def recent_daily(past_days: int = 60) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Returns (daily table up to today, GloFAS's own forecast, rainfall forecast)."""
    from .fetch import fetch_discharge, fetch_recent_weather
    q = fetch_discharge("", "", past_days=past_days, forecast_days=4)
    w = fetch_recent_weather(past_days=past_days, forecast_days=1 + max(C.HORIZONS))
    today = pd.Timestamp(datetime.now(timezone.utc).date())
    glofas_fc = q[q.date > today]
    rain_fc = w[w.date > today]
    daily, _ = build_daily(q[q.date <= today], w[w.date <= today])
    return daily, glofas_fc, rain_fc


def forecast_now(daily: pd.DataFrame | None = None, glofas_fc: pd.DataFrame | None = None,
                 rain_fc: pd.DataFrame | None = None) -> dict:
    if daily is None:
        daily, glofas_fc, rain_fc = recent_daily()
    models, thr = load_models(), load_thresholds()
    rf_models = load_rainfc_models()
    rows = []
    for sid in C.STATION_IDS:
        X = make_features(daily, sid)
        X = X[X.notna().all(axis=1)]
        if X.empty:
            continue
        issued = X.index[-1]
        x = X.iloc[[-1]]
        fc_row = live_forecast(rain_fc, issued) if rain_fc is not None and len(rain_fc) else pd.DataFrame()
        for h in C.HORIZONS:
            b = models[(sid, h)]
            pred = max(0.0, float(x["q_t"].iloc[0] + b["model"].predict(x[b["features"]])[0]))
            w, d = thr[sid]["warning"], thr[sid]["danger"]
            target = issued + pd.Timedelta(days=h)
            gl = None
            if glofas_fc is not None:
                m = glofas_fc[(glofas_fc.station_id == sid) & (glofas_fc.date == target)]
                gl = None if m.empty or pd.isna(m.discharge.iloc[0]) else float(m.discharge.iloc[0])
            
            pred_rf, rain_mm = None, None
            if not fc_row.empty:
                rain_mm = float(fc_row[f"fc_basin_d{h}"].iloc[0])
                if (sid, h) in rf_models:
                    b2 = rf_models[(sid, h)]
                    xr = x.join(rain_features(fc_row, h))
                    pred_rf = max(0.0, float(x["q_t"].iloc[0] + b2["model"].predict(xr[b2["features"]])[0]))
            rows.append({
                "stationId": sid, "type": "live", "horizonDays": h,
                "issuedOn": issued.to_pydatetime(), "targetDate": target.to_pydatetime(),
                "predicted": pred, "baseline": float(x["q_t"].iloc[0]), "glofasForecast": gl,
                "riskLevel": str(classify(pred / b["margin"], w, d)),
                "rawRiskLevel": str(classify(pred, w, d)),
                "warningDischarge": w, "dangerDischarge": d, "alertMargin": b["margin"],
                "rainForecastMm": rain_mm, "predictedRainfc": pred_rf,
                "rainfcRiskLevel": None if pred_rf is None else
                str(classify(pred_rf / rf_models[(sid, h)]["margin"], w, d)),
            })
    return {"generatedAt": datetime.now(timezone.utc).isoformat(), "forecasts": rows}


def save_forecasts(result: dict, daily: pd.DataFrame | None = None) -> None:
    from pymongo import UpdateOne
    from .db import get_db
    db = get_db()
    ops = [UpdateOne({"stationId": r["stationId"], "type": "live", "issuedOn": r["issuedOn"],
                      "horizonDays": r["horizonDays"]}, {"$set": r}, upsert=True)
           for r in result["forecasts"]]
    if ops:
        db.forecasts.bulk_write(ops)
    if daily is not None:
        obs_ops = []
        for sid in C.STATION_IDS:
            for d, v in daily[f"q_{sid}"].dropna().items():
                obs_ops.append(UpdateOne({"stationId": sid, "date": d.to_pydatetime()},
                                         {"$setOnInsert": {"discharge": float(v), "source": "glofas-recent"}},
                                         upsert=True))
        if obs_ops:
            db.observations.bulk_write(obs_ops, ordered=False)
