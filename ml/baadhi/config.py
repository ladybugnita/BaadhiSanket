
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] if (Path(__file__).resolve().parents[2] / "docker-compose.yml").exists() \
    else Path(__file__).resolve().parents[1]
DATA_DIR = Path(os.getenv("DATA_DIR", ROOT / "data"))
RAW_DIR = DATA_DIR / "raw"
PROCESSED_DIR = DATA_DIR / "processed"
MODEL_DIR = Path(os.getenv("MODEL_DIR", ROOT / "models"))

MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/baadhisanket")

START_DATE = "1997-01-01"

TRAIN_END = "2016-12-31"
VALID_END = "2019-12-31"   

HORIZONS = [1, 2, 3]  

RAIN_FC_ARCHIVE_START = "2024-01-01"

STATIONS = [
    {
        "id": "rasuwagadhi", "name": "Rasuwagadhi", "nameNe": "रसुवागढी",
        "river": "Bhote Koshi", "riverNe": "भोटेकोशी", "district": "Rasuwa",
        "lat": 28.276, "lon": 85.378, "glofas_lat": 28.275, "glofas_lon": 85.325,
        "note": "Nearest Nepal-side point to the China border. Floods from upstream in Tibet (incl. GLOFs) pass here first.",
    },
    {
        "id": "syafrubesi", "name": "Syafrubesi", "nameNe": "स्याफ्रुबेसी",
        "river": "Bhote Koshi", "riverNe": "भोटेकोशी", "district": "Rasuwa",
        "lat": 28.160, "lon": 85.348, "glofas_lat": 28.175, "glofas_lon": 85.275,
        "note": "Below the Langtang Khola confluence.",
    },
    {
        "id": "betrawati", "name": "Betrawati", "nameNe": "बेत्रावती",
        "river": "Trishuli", "riverNe": "त्रिशूली", "district": "Nuwakot",
        "lat": 27.968, "lon": 85.185, "glofas_lat": 27.975, "glofas_lon": 85.125,
        "note": "Site of DHM station 447 (Trishuli at Betrawati).",
    },
    {
        "id": "devighat", "name": "Devighat", "nameNe": "देवीघाट",
        "river": "Trishuli", "riverNe": "त्रिशूली", "district": "Nuwakot",
        "lat": 27.880, "lon": 85.115, "glofas_lat": 27.875, "glofas_lon": 85.075,
        "note": "Below Bidur, after the Tadi Khola confluence.",
    },
]
STATION_IDS = [s["id"] for s in STATIONS]

RAIN_POINTS = [
    {"id": "kyirong", "lat": 28.40, "lon": 85.30, "zone": "upper"},
    {"id": "langtang", "lat": 28.21, "lon": 85.55, "zone": "upper"},
    {"id": "dhunche", "lat": 28.11, "lon": 85.30, "zone": "middle"},
    {"id": "gosaikunda", "lat": 28.08, "lon": 85.42, "zone": "middle"},
    {"id": "betrawati", "lat": 27.97, "lon": 85.19, "zone": "lower"},
    {"id": "nuwakot", "lat": 27.85, "lon": 85.25, "zone": "lower"},
]

BIPAD_DISTRICTS = {23: "Rasuwa", 25: "Nuwakot"}
BIPAD_HAZARDS = {11: "Flood", 17: "Landslide", 26: "Glacial lake outburst", 28: "Inundation", 14: "Heavy Rainfall"}

CASE_STUDIES = [
    {"id": "2024-09-monsoon", "name": "Late-September 2024 monsoon floods",
     "start": "2024-09-20", "end": "2024-10-05", "type": "rainfall"},
    {"id": "2025-07-glof", "name": "July 2025 Bhote Koshi GLOF (Rasuwagadhi)",
     "start": "2025-07-01", "end": "2025-07-15", "type": "glof"},
]
