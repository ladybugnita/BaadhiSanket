"""BaadhiSanket ML API (FastAPI).

Owns the model: runs live forecasts and serves evaluation results.
The Spring Boot backend calls POST /forecast/run on a schedule and turns the
result into Nepali alerts. Run locally from the ml/ folder:

    uvicorn api.main:app --reload --port 8000
"""
from __future__ import annotations

import json
import logging
import os
import threading
from datetime import datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from baadhi import config as C
from baadhi import predict

app = FastAPI(title="BaadhiSanket ML API", version="0.1.0",
              description="Research prototype. Follow official DHM and NDRRMA warnings.")
# Only the backend calls this API (server to server), so browsers get no CORS access unless
# ML_CORS_ORIGINS lists origins explicitly (comma separated).
_cors = [o.strip() for o in os.getenv("ML_CORS_ORIGINS", "").split(",") if o.strip()]
if _cors:
    app.add_middleware(CORSMiddleware, allow_origins=_cors, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

log = logging.getLogger("baadhi.api")
# One forecast run at a time: each run downloads data and runs 24 models.
_forecast_lock = threading.Lock()


def _jsonable(o):
    if isinstance(o, dict):
        return {k: _jsonable(v) for k, v in o.items() if k != "_id"}
    if isinstance(o, list):
        return [_jsonable(v) for v in o]
    if isinstance(o, datetime):
        return o.date().isoformat() if o.hour == 0 and o.minute == 0 else o.isoformat()
    return o


@app.get("/health")
def health():
    models_ok = all((C.MODEL_DIR / f"{s}_h{h}.joblib").exists() for s in C.STATION_IDS for h in C.HORIZONS)
    return {"status": "ok", "modelsLoaded": models_ok}


@app.get("/stations")
def stations():
    thr = predict.load_thresholds()
    return [{**s, "warningDischarge": thr[s["id"]]["warning"], "dangerDischarge": thr[s["id"]]["danger"]}
            for s in C.STATIONS]


@app.post("/forecast/run")
def run_forecast(save: bool = True):
    """Fetch the latest data, forecast 24/48/72h ahead, optionally save to MongoDB."""
    if not _forecast_lock.acquire(blocking=False):
        raise HTTPException(409, "a forecast run is already in progress")
    try:
        return _run_forecast(save)
    finally:
        _forecast_lock.release()


def _run_forecast(save: bool):
    try:
        daily, glofas_fc, rain_fc = predict.recent_daily()
        result = predict.forecast_now(daily, glofas_fc, rain_fc)
    except FileNotFoundError:
        log.exception("model files missing")
        raise HTTPException(503, "model files missing: run the pipeline first")
    except Exception:  # upstream data API down etc.
        log.exception("forecast failed")
        raise HTTPException(502, "forecast failed, see ML API log")
    saved = False
    if save:
        try:
            predict.save_forecasts(result, daily)
            saved = True
        except Exception:
            log.exception("saving forecasts failed")
            result["saveError"] = "saving to the database failed, see ML API log"
    result["saved"] = saved
    return _jsonable(result)


@app.get("/evaluation")
def evaluation():
    p = C.PROCESSED_DIR / "evaluation.json"
    if not p.exists():
        raise HTTPException(404, "Run the pipeline first: python -m scripts.rebuild_all")
    return json.loads(p.read_text())


@app.get("/evaluation/rain-forecast")
def evaluation_rain_forecast():
    """Old model vs model + rainfall forecast (real archived forecasts, and a perfect-rain upper bound)."""
    p = C.PROCESSED_DIR / "evaluation_rainfc.json"
    if not p.exists():
        raise HTTPException(404, "Run the pipeline first: python -m scripts.rebuild_all")
    return json.loads(p.read_text())


@app.get("/data-quality")
def data_quality():
    p = C.PROCESSED_DIR / "data_quality.json"
    if not p.exists():
        raise HTTPException(404, "Run the pipeline first")
    return json.loads(p.read_text())
