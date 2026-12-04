
from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

RETURN_PERIODS = {"WARNING": 2, "DANGER": 5}
LEVELS = ["NORMAL", "WARNING", "DANGER"]


def fit_thresholds(q: pd.Series) -> dict:
    annual_max = q.dropna().groupby(q.dropna().index.year).max()
    loc, scale = stats.gumbel_r.fit(annual_max.to_numpy())
    out = {"method": "Gumbel fit to annual maxima of training years", "years": int(len(annual_max))}
    for level, rp in RETURN_PERIODS.items():
        out[level.lower()] = float(stats.gumbel_r.ppf(1 - 1 / rp, loc=loc, scale=scale))
    return out


def classify(value, warning: float, danger: float):
    v = np.asarray(value, dtype=float)
    res = np.where(v >= danger, "DANGER", np.where(v >= warning, "WARNING", "NORMAL"))
    return res if res.ndim else str(res)
