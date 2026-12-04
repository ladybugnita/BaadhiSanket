
from __future__ import annotations

import json
from datetime import datetime, timezone

import pandas as pd
from pymongo import ASCENDING, MongoClient

from . import config as C


def get_db():
    client = MongoClient(C.MONGO_URI, serverSelectionTimeoutMS=5000)
    return client.get_default_database("baadhisanket")


def _clean(v):
    if isinstance(v, pd.Timestamp):
        return v.to_pydatetime()
    if v is None:
        return None
    try:
        if pd.isna(v):
            return None
    except (TypeError, ValueError):
        pass
    return v.item() if hasattr(v, "item") else v


def _records(df: pd.DataFrame) -> list[dict]:
    return [{k: _clean(v) for k, v in r.items()} for r in df.to_dict("records")]


def station_docs(thr: dict) -> list[dict]:
    return [{
        "_id": s["id"], **{k: v for k, v in s.items() if k != "id"}, "order": i,
        "warningDischarge": thr[s["id"]]["warning"], "dangerDischarge": thr[s["id"]]["danger"],
        "thresholdMethod": thr[s["id"]]["method"], "dataSource": "GloFAS v4 via Open-Meteo Flood API",
    } for i, s in enumerate(C.STATIONS)]


def load_all() -> None:
    db = get_db()
    daily = pd.read_csv(C.PROCESSED_DIR / "daily.csv", index_col="date", parse_dates=True)
    thr = json.loads((C.MODEL_DIR / "thresholds.json").read_text())

    db.stations.drop()
    db.stations.insert_many(station_docs(thr))

    db.observations.drop()
    obs = []
    for s in C.STATIONS:
        col = daily[f"q_{s['id']}"].dropna()
        obs += [{"stationId": s["id"], "date": d.to_pydatetime(), "discharge": float(v), "source": "glofas"}
                for d, v in col.items()]
    db.observations.insert_many(obs)
    db.observations.create_index([("stationId", ASCENDING), ("date", ASCENDING)], unique=True)

    db.rainfall.drop()
    rain = daily[["rain_basin", "rain_upper", "rain_max_point", "temp_basin"]].reset_index().rename(
        columns={"rain_basin": "basinMm", "rain_upper": "upperMm", "rain_max_point": "maxPointMm",
                 "temp_basin": "tempC"})
    db.rainfall.insert_many(_records(rain))
    db.rainfall.create_index("date", unique=True)

    db.forecasts.drop()
    bt = pd.read_csv(C.PROCESSED_DIR / "backtest.csv", parse_dates=["issued_on", "target_date"])
    bt = bt.rename(columns={"station_id": "stationId", "issued_on": "issuedOn", "target_date": "targetDate",
                            "horizon": "horizonDays"})
    bt["type"] = "backtest"
    db.forecasts.insert_many(_records(bt))
    db.forecasts.create_index([("stationId", ASCENDING), ("type", ASCENDING), ("targetDate", ASCENDING)])

    ev = json.loads((C.PROCESSED_DIR / "evaluation.json").read_text())
    db.metrics.drop()
    db.metrics.insert_many([{**m, "createdAt": datetime.now(timezone.utc)} for m in ev["metrics"]])
    db.event_analysis.drop()
    db.event_analysis.insert_one({"_id": "latest", "events": ev["event_lead_times"],
                                  "caseStudies": ev["case_studies"],
                                  "testPeriod": [ev["test_period_start"], ev["test_period_end"]]})

   
    rf_path = C.PROCESSED_DIR / "backtest_rainfc.csv"
    if rf_path.exists():
        rf = pd.read_csv(rf_path, parse_dates=["issued_on", "target_date"]).dropna(subset=["predicted_real"])
        rf = rf.rename(columns={"station_id": "stationId", "issued_on": "issuedOn", "target_date": "targetDate",
                                "horizon": "horizonDays", "predicted_real": "predicted"})
        db.rainfc_backtest.drop()
        if len(rf):
            db.rainfc_backtest.insert_many(_records(rf[["stationId", "horizonDays", "issuedOn", "targetDate",
                                                        "observed", "predicted"]]))
            db.rainfc_backtest.create_index([("stationId", ASCENDING), ("targetDate", ASCENDING)])
    rf_eval = C.PROCESSED_DIR / "evaluation_rainfc.json"
    if rf_eval.exists():
        db.event_analysis.replace_one({"_id": "rain_forecast"},
                                      {"_id": "rain_forecast", **json.loads(rf_eval.read_text())}, upsert=True)

    inc_path = C.RAW_DIR / "bipad_incidents.csv"
    if inc_path.exists():
        inc = pd.read_csv(inc_path)
        db.incidents.drop()
        if len(inc):
            db.incidents.insert_many(_records(inc.rename(columns={"id": "_id"})))
            db.incidents.create_index("date")
    print(f"[db] loaded {len(obs)} observations and {len(bt)} backtest forecasts into MongoDB")
