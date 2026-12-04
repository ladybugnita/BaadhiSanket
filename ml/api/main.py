"""BaadhiSanket ML API (FastAPI).

Owns the model: runs live forecasts and serves evaluation results.
The Spring Boot backend calls POST /forecast/run on a schedule and turns the
result into Nepali alerts. Run locally from the ml/ folder:

    uvicorn api.main:app --reload --port 8000
"""
from __future__ import annotations

import json
from datetime import datetime

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from baadhi import config as C
from baadhi import predict

app = FastAPI(title="BaadhiSanket ML API", version="0.1.0",
              description="Research prototype. Follow official DHM and NDRRMA warnings.")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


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
    try:
        daily, glofas_fc, rain_fc = predict.recent_daily()
        result = predict.forecast_now(daily, glofas_fc, rain_fc)
    except FileNotFoundError as e:
        raise HTTPException(503, str(e))
    except Exception as e:  # upstream data API down etc.
        raise HTTPException(502, f"forecast failed: {e}")
    saved = False
    if save:
        try:
            predict.save_forecasts(result, daily)
            saved = True
        except Exception as e:
            result["saveError"] = str(e)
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
