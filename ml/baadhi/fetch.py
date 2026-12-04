
from __future__ import annotations

import datetime as dt
import time

import pandas as pd
import requests

from . import config as C

FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
PREVIOUS_RUNS_URL = "https://previous-runs-api.open-meteo.com/v1/forecast"
BIPAD_URL = "https://bipadportal.gov.np/api/v1/incident/"

SESSION = requests.Session()
SESSION.headers["User-Agent"] = "BaadhiSanket-research-prototype"


def _get(url: str, params: dict, retries: int = 4) -> dict | list:
    for attempt in range(retries):
        try:
            r = SESSION.get(url, params=params, timeout=120)
            if r.status_code == 429:  # rate-limited: back off
                time.sleep(30 * (attempt + 1))
                continue
            r.raise_for_status()
            return r.json()
        except requests.RequestException:
            if attempt == retries - 1:
                raise
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"failed: {url}")


def _as_list(payload):
    return payload if isinstance(payload, list) else [payload]


def fetch_discharge(start: str, end: str, past_days: int | None = None,
                    forecast_days: int = 0) -> pd.DataFrame:
    params = {
        "latitude": ",".join(str(s["glofas_lat"]) for s in C.STATIONS),
        "longitude": ",".join(str(s["glofas_lon"]) for s in C.STATIONS),
        "daily": "river_discharge",
    }
    if past_days is not None:
        params.update(past_days=past_days, forecast_days=forecast_days)
    else:
        params.update(start_date=start, end_date=end)
    frames = []
    for st, res in zip(C.STATIONS, _as_list(_get(FLOOD_URL, params))):
        df = pd.DataFrame({"date": res["daily"]["time"], "discharge": res["daily"]["river_discharge"]})
        df["station_id"] = st["id"]
        frames.append(df)
    out = pd.concat(frames, ignore_index=True)
    out["date"] = pd.to_datetime(out["date"])
    return out


def _weather_frames(payload, daily_keys):
    frames = []
    for pt, res in zip(C.RAIN_POINTS, _as_list(payload)):
        df = pd.DataFrame({"date": res["daily"]["time"]})
        for k in daily_keys:
            df[k] = res["daily"][k]
        df["point_id"] = pt["id"]
        df["zone"] = pt["zone"]
        frames.append(df)
    out = pd.concat(frames, ignore_index=True)
    out["date"] = pd.to_datetime(out["date"])
    return out.rename(columns={"precipitation_sum": "precip_mm", "temperature_2m_mean": "temp_c"})


WEATHER_KEYS = ["precipitation_sum", "temperature_2m_mean"]


def fetch_weather(start: str, end: str) -> pd.DataFrame:
    """ERA5 daily rain + temperature at each catchment point, chunked by decade."""
    frames = []
    s = pd.Timestamp(start)
    e = pd.Timestamp(end)
    while s <= e:
        chunk_end = min(e, s + pd.DateOffset(years=10) - pd.Timedelta(days=1))
        params = {
            "latitude": ",".join(str(p["lat"]) for p in C.RAIN_POINTS),
            "longitude": ",".join(str(p["lon"]) for p in C.RAIN_POINTS),
            "start_date": s.date().isoformat(), "end_date": chunk_end.date().isoformat(),
            "daily": ",".join(WEATHER_KEYS), "timezone": "Asia/Kathmandu",
        }
        frames.append(_weather_frames(_get(ARCHIVE_URL, params), WEATHER_KEYS))
        s = chunk_end + pd.Timedelta(days=1)
        time.sleep(2)
    return pd.concat(frames, ignore_index=True)


def fetch_recent_weather(past_days: int = 30, forecast_days: int = 4) -> pd.DataFrame:
    """Recent observed-ish days (the ERA5 archive lags ~5 days) plus a short forecast."""
    params = {
        "latitude": ",".join(str(p["lat"]) for p in C.RAIN_POINTS),
        "longitude": ",".join(str(p["lon"]) for p in C.RAIN_POINTS),
        "daily": ",".join(WEATHER_KEYS), "timezone": "Asia/Kathmandu",
        "past_days": past_days, "forecast_days": forecast_days,
    }
    return _weather_frames(_get(FORECAST_URL, params), WEATHER_KEYS)


def fetch_archived_rain_forecasts(start: str, end: str) -> pd.DataFrame:
    
    keys = [f"precipitation_previous_day{k}" for k in C.HORIZONS]
    frames = []
    s, e = pd.Timestamp(start), pd.Timestamp(end)
    while s <= e:
        chunk_end = min(e, s + pd.DateOffset(years=1) - pd.Timedelta(days=1))
        params = {
            "latitude": ",".join(str(p["lat"]) for p in C.RAIN_POINTS),
            "longitude": ",".join(str(p["lon"]) for p in C.RAIN_POINTS),
            "start_date": s.date().isoformat(), "end_date": chunk_end.date().isoformat(),
            "hourly": ",".join(keys), "timezone": "Asia/Kathmandu",
        }
        for pt, res in zip(C.RAIN_POINTS, _as_list(_get(PREVIOUS_RUNS_URL, params))):
            h = pd.DataFrame(res["hourly"])
            h["date"] = pd.to_datetime(h["time"]).dt.normalize()
            daily = h.groupby("date")[keys].agg(lambda v: v.sum() if v.notna().all() else float("nan"))
            daily.columns = [f"fc_d{k}" for k in C.HORIZONS]
            daily = daily.reset_index()
            daily["point_id"], daily["zone"] = pt["id"], pt["zone"]
            frames.append(daily)
        s = chunk_end + pd.Timedelta(days=1)
        time.sleep(2)
    return pd.concat(frames, ignore_index=True)


def fetch_bipad_incidents() -> pd.DataFrame:
    """All flood/landslide/GLOF-type incidents in the basin districts."""
    rows = []
    for district_id, district in C.BIPAD_DISTRICTS.items():
        for hazard_id, hazard in C.BIPAD_HAZARDS.items():
            url, params = BIPAD_URL, {"format": "json", "limit": 500, "district": district_id,
                                      "hazard": hazard_id, "expand": "loss"}
            while url:
                payload = _get(url, params)
                for r in payload.get("results", []):
                    pt = (r.get("point") or {}).get("coordinates") or [None, None]
                    loss = r.get("loss") if isinstance(r.get("loss"), dict) else {}
                    rows.append({
                        "id": r["id"], "title": r.get("title"), "titleNe": r.get("titleNe"),
                        "date": (r.get("incidentOn") or "")[:10], "hazard": hazard, "district": district,
                        "lon": pt[0], "lat": pt[1], "verified": r.get("verified"),
                        "deaths": loss.get("peopleDeathCount"), "missing": loss.get("peopleMissingCount"),
                        "injured": loss.get("peopleInjuredCount"),
                    })
                results = payload.get("results", [])
                url = payload.get("next") if len(results) == params.get("limit", 500) else None
                params = {}
                time.sleep(1)
    return pd.DataFrame(rows).drop_duplicates("id")


def download_all(end: str | None = None) -> None:
    end = end or (dt.date.today() - dt.timedelta(days=1)).isoformat()
    C.RAW_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[fetch] GloFAS discharge {C.START_DATE} -> {end}")
    fetch_discharge(C.START_DATE, end).to_csv(C.RAW_DIR / "discharge.csv", index=False)
    print(f"[fetch] ERA5 weather {C.START_DATE} -> {end}")
    fetch_weather(C.START_DATE, end).to_csv(C.RAW_DIR / "weather.csv", index=False)
    print(f"[fetch] archived rainfall forecasts {C.RAIN_FC_ARCHIVE_START} -> {end}")
    try:
        fetch_archived_rain_forecasts(C.RAIN_FC_ARCHIVE_START, end).to_csv(
            C.RAW_DIR / "rain_forecast_archive.csv", index=False)
    except Exception as exc: 
        print(f"[fetch] archived rain forecasts failed, continuing without them: {exc}")
    print("[fetch] BIPAD incidents")
    try:
        fetch_bipad_incidents().to_csv(C.RAW_DIR / "bipad_incidents.csv", index=False)
    except Exception as exc:  
        print(f"[fetch] BIPAD failed, continuing without it: {exc}")


if __name__ == "__main__":
    download_all()
