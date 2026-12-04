from __future__ import annotations

import numpy as np
import pandas as pd

from . import config as C


def upstream_of(station_id: str) -> list[str]:
    ids = C.STATION_IDS
    return ids[: ids.index(station_id)]


def make_features(df: pd.DataFrame, station_id: str) -> pd.DataFrame:
    q = df[f"q_{station_id}"]
    X = pd.DataFrame(index=df.index)
    X["q_t"] = q
    for lag in (1, 2, 3, 6):
        X[f"q_lag{lag}"] = q.shift(lag)
    X["dq_1d"] = q - q.shift(1)
    X["dq_3d"] = q - q.shift(3)
    X["q_max_7d"] = q.rolling(7).max()
    X["q_mean_30d"] = q.rolling(30).mean()
    for up in upstream_of(station_id):
        X[f"up_{up}_q_t"] = df[f"q_{up}"]
        X[f"up_{up}_dq_1d"] = df[f"q_{up}"] - df[f"q_{up}"].shift(1)
    r = df["rain_basin"]
    X["rain_1d"] = r
    X["rain_prev_day"] = r.shift(1)
    X["rain_3d"] = r.rolling(3).sum()
    X["rain_7d"] = r.rolling(7).sum()
    X["rain_14d"] = r.rolling(14).sum()
    X["rain_upper_3d"] = df["rain_upper"].rolling(3).sum()
    X["rain_max_point_1d"] = df["rain_max_point"]
    X["temp_7d"] = df["temp_basin"].rolling(7).mean()
    # season
    doy = df.index.dayofyear
    X["doy_sin"] = np.sin(2 * np.pi * doy / 365.25)
    X["doy_cos"] = np.cos(2 * np.pi * doy / 365.25)
    X["month"] = df.index.month
    return X


def make_target(df: pd.DataFrame, station_id: str, horizon: int) -> pd.Series:
    """Change in discharge h days ahead. Predicting the change (not the level)
    lets tree models handle flows larger than any seen in training."""
    q = df[f"q_{station_id}"]
    return q.shift(-horizon) - q


def split_masks(index: pd.DatetimeIndex):
    train = index <= pd.Timestamp(C.TRAIN_END)
    valid = (index > pd.Timestamp(C.TRAIN_END)) & (index <= pd.Timestamp(C.VALID_END))
    test = index > pd.Timestamp(C.VALID_END)
    return train, valid, test
