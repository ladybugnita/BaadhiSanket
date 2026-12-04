
from __future__ import annotations

import json

import numpy as np
import pandas as pd

from . import config as C

MAX_INTERP_DAYS = 3


def _gap_runs(s: pd.Series) -> list[tuple[str, str, int]]:
    """Return (start, end, length) for each run of missing values."""
    isna = s.isna().to_numpy()
    runs, start = [], None
    for i, missing in enumerate(isna):
        if missing and start is None:
            start = i
        if not missing and start is not None:
            runs.append((s.index[start], s.index[i - 1], i - start))
            start = None
    if start is not None:
        runs.append((s.index[start], s.index[-1], len(isna) - start))
    return [(a.date().isoformat(), b.date().isoformat(), n) for a, b, n in runs]


def build_daily(discharge: pd.DataFrame, weather: pd.DataFrame) -> tuple[pd.DataFrame, dict]:
    quality: dict = {"discharge": {}, "rain": {}, "notes": []}

    q = discharge.pivot_table(index="date", columns="station_id", values="discharge")
    q = q.reindex(columns=C.STATION_IDS)
    full = pd.date_range(q.index.min(), q.index.max(), freq="D")
    q = q.reindex(full)
    q[q < 0] = np.nan
    for sid in C.STATION_IDS:
        quality["discharge"][sid] = {
            "days": int(len(q)), "missing_days": int(q[sid].isna().sum()),
            "gaps": _gap_runs(q[sid])[:50],
        }
        q[sid] = q[sid].interpolate(limit=MAX_INTERP_DAYS, limit_area="inside")
        quality["discharge"][sid]["missing_after_fill"] = int(q[sid].isna().sum())
    q.columns = [f"q_{c}" for c in q.columns]

    rain = weather.pivot_table(index="date", columns="point_id", values="precip_mm").reindex(full)
    temp = weather.pivot_table(index="date", columns="point_id", values="temp_c").reindex(full)
    rain[rain < 0] = np.nan
    for pid in rain.columns:
        quality["rain"][pid] = {"missing_days": int(rain[pid].isna().sum())}
    row_mean = rain.mean(axis=1)
    rain = rain.apply(lambda col: col.fillna(row_mean))
    temp = temp.interpolate(limit=MAX_INTERP_DAYS, limit_area="inside")

    zones = {p["id"]: p["zone"] for p in C.RAIN_POINTS}
    upper = [p for p in rain.columns if zones.get(p) == "upper"]
    df = q.copy()
    df["rain_basin"] = rain.mean(axis=1)
    df["rain_upper"] = rain[upper].mean(axis=1) if upper else df["rain_basin"]
    df["rain_max_point"] = rain.max(axis=1)
    df["temp_basin"] = temp.mean(axis=1)
    for pid in rain.columns:
        df[f"rain_{pid}"] = rain[pid]
    df.index.name = "date"

    quality["period"] = [full.min().date().isoformat(), full.max().date().isoformat()]
    quality["notes"] += [
        "Discharge is GloFAS v4 modelled reanalysis (daily), not gauge measurements.",
        "Rainfall is ERA5 reanalysis (~25 km grid); it smooths local convective storms.",
        "Daily resolution cannot represent flash floods or GLOFs that rise within hours.",
        "Upper headwaters lie in Tibet (China); Nepal has no gauges there.",
    ]
    return df, quality


def write_quality_report(quality: dict) -> None:
    C.PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    (C.PROCESSED_DIR / "data_quality.json").write_text(json.dumps(quality, indent=2))
    lines = ["# Data quality report (auto-generated)", "",
             f"Period: {quality['period'][0]} to {quality['period'][1]}", "",
             "| Station | Days | Missing (raw) | Missing after <=3-day fill |", "|---|---|---|---|"]
    for sid, d in quality["discharge"].items():
        lines.append(f"| {sid} | {d['days']} | {d['missing_days']} | {d['missing_after_fill']} |")
    lines += ["", "| Rain point | Missing days (raw) |", "|---|---|"]
    lines += [f"| {pid} | {d['missing_days']} |" for pid, d in quality["rain"].items()]
    lines += ["", "## Known limitations", ""] + [f"- {n}" for n in quality["notes"]]
    (C.PROCESSED_DIR / "data_quality.md").write_text("\n".join(lines), encoding="utf-8")


def clean_all() -> pd.DataFrame:
    discharge = pd.read_csv(C.RAW_DIR / "discharge.csv", parse_dates=["date"])
    weather = pd.read_csv(C.RAW_DIR / "weather.csv", parse_dates=["date"])
    df, quality = build_daily(discharge, weather)
    C.PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    df.to_csv(C.PROCESSED_DIR / "daily.csv")
    write_quality_report(quality)
    print(f"[clean] {len(df)} days, saved daily.csv and data_quality.md")
    return df


if __name__ == "__main__":
    clean_all()
