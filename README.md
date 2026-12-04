# BaadhiSanket (बाढी सङ्केत)

Flood risk forecasting for the Trishuli / Bhote Koshi basin (Rasuwa and Nuwakot, Nepal), with plain-language Nepali early-warning messages.

> **Research prototype. Follow official DHM and NDRRMA warnings.**
> Nepal's Department of Hydrology and Meteorology (DHM) runs the official flood early-warning system. This project is meant to complement it, never to replace it.

## 1. Problem

Monsoon rain, steep terrain and glacier melt make floods in Nepal frequent and deadly. Official warnings are often technical, and they don't always reach riverside families, highway travellers or schools in time or in words they can act on. BaadhiSanket asks:

1. Can open rainfall and upstream river data forecast GloFAS river discharge 24 to 72 hours ahead better than a simple baseline?
2. How well does the model detect dangerous flows, and how many does it miss?
3. How can a forecast become a short, plain Nepali message for non-technical people?

## 2. Study area

There is one basin, with four forecast points listed upstream to downstream:

| Point | River | District | Why |
|---|---|---|---|
| Rasuwagadhi (रसुवागढी) | Bhote Koshi | Rasuwa | Nearest point to the China border. Floods from Tibet arrive here first. |
| Syafrubesi (स्याफ्रुबेसी) | Bhote Koshi | Rasuwa | Below the Langtang Khola confluence. |
| Betrawati (बेत्रावती) | Trishuli | Nuwakot | Site of DHM station 447. |
| Devighat (देवीघाट) | Trishuli | Nuwakot | Below Bidur and the Tadi Khola confluence. |

The town closest to a forecast point often sits on a small tributary in the 5 km GloFAS grid. So for each point we scanned the neighbouring cells and used the main-river cell (`ml/baadhi/config.py`).

## 3. Data 

| Data | Source | Notes |
|---|---|---|
| Daily river discharge, 1997 to present | GloFAS v4 via [Open-Meteo Flood API](https://open-meteo.com/en/docs/flood-api) | **Modelled, not gauged.** Open-Meteo returned no values before 1997 for these cells. |
| Daily rainfall and temperature, 6 catchment points | ERA5 via [Open-Meteo Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) | About 25 km grid. Includes Kyirong in Tibet. |
| Recent rainfall (the archive lags about 5 days) | Open-Meteo Forecast API | This is a different weather model from ERA5, so live inputs can differ slightly from the training data. |
| Rainfall forecast for the next 1–3 days (live) | Open-Meteo Forecast API | Input to the second, rain-forecast model. |
| Past rainfall forecasts, as issued at the time (Jan 2024 to present) | [Open-Meteo Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api) | Used only to test the rain-forecast model honestly. No archive exists before 2024. |
| Past incidents (2011 to present) | [BIPAD portal](https://bipadportal.gov.np) API | Floods, landslides, heavy rainfall and inundation in Rasuwa and Nuwakot (373 records). |
| DHM gauge levels and official thresholds | hydrology.gov.np | Requested, not yet received. See Limitations. |

Data is licensed CC BY 4.0 (Open-Meteo / Copernicus) for non-commercial use. Running the pipeline writes a gap report to `data/processed/data_quality.md`.

**Missing values:** every series is put on a complete daily calendar. Discharge gaps of 3 days or less are linearly interpolated. Longer gaps are dropped and never invented. A missing rain point takes the same-day mean of the other points. Negative values are removed.

## 4. Method

- **Target:** discharge 1, 2 and 3 days ahead at each station. The model predicts the *change* from today, which lets tree models handle record flows.
- **Features:** today's flow and the flow 1, 2, 3 and 6 days ago at the station; flows and 1-day changes at the upstream stations; basin rainfall over the past 1, 3, 7 and 14 days; upper-basin (Tibet/Langtang) rain over 3 days; 7-day mean temperature (a melt signal); and season.
- **Models:** the baseline is persistence ("tomorrow = today"). It is compared against LightGBM, with one model per station and horizon (12 in total).
- **Split by time, never at random:** train 1997–2016, validate 2017–2019 (early stopping and alert margin), test 2020 to Dec 2026.
- **Risk classes:** DHM's danger levels are water levels in metres. GloFAS gives discharge in m³/s, so I use the GloFAS convention instead: **Warning = 2-year** and **Danger = 5-year** return-period flow, from a Gumbel fit to annual maxima of the *training years only*.
- **Alert margin:** the model raises an alert when its forecast reaches `margin × threshold`. The margin was chosen on the validation years to maximise F2, a score that weights recall twice as much as precision (see Ethics).
- **Second model with the rainfall forecast** (`ml/baadhi/rainfc.py`): the same features plus the forecast basin rain for each day up to the target day and the forecast headwater rain. No forecast archive exists before 2024, so it is trained on the rain that actually fell (ERA5, "perfect prognosis"). It is then tested two ways: with the rain that really fell (an upper bound, not real skill) and with the forecasts that were really issued at the time (the honest test, 2024 onward).

## 5. Results 

| Station | Lead | MAE model | MAE baseline | MAE gain | RMSE model / baseline | Warning+ recall model / baseline | Warning+ precision model / baseline |
|---|---|---|---|---|---|---|---|
| Rasuwagadhi | 24h | 2.8 | 3.6 | 22% | 7.6 / 8.5 | 0.97 / 0.93 | 0.76 / 0.93 |
| Rasuwagadhi | 72h | 6.2 | 8.5 | 27% | 14.6 / 17.4 | 0.91 / 0.84 | 0.80 / 0.84 |
| Syafrubesi | 24h | 5.1 | 6.2 | 18% | 13.4 / 14.7 | 0.96 / 0.91 | 0.82 / 0.91 |
| Syafrubesi | 72h | 10.7 | 14.1 | 24% | 25.0 / 29.2 | 0.96 / 0.83 | 0.58 / 0.83 |
| Betrawati | 24h | 7.4 | 8.8 | 17% | 19.5 / 21.2 | 0.95 / 0.83 | 0.67 / 0.83 |
| Betrawati | 72h | 15.3 | 19.8 | 23% | 35.7 / 41.7 | 0.95 / 0.69 | 0.46 / 0.69 |
| Devighat | 24h | 10.7 | 12.4 | 13% | 28.0 / 30.0 | 0.91 / 0.80 | 0.54 / 0.80 |
| Devighat | 72h | 22.0 | 27.6 | 21% | 51.5 / 59.0 | 0.88 / 0.60 | 0.30 / 0.60 |

The full table, including 48h results and missed Danger days, is in `data/processed/results_table.md` after a run. MAE and RMSE are in m³/s.

**Danger days, 24h ahead:**

| Station | Recall (model / baseline) | Misses (model / baseline) | False alarms (model / baseline) |
|---|---|---|---|
| Rasuwagadhi | 0.92 / 0.86 | 5 / 9 | 44 / 9 |
| Syafrubesi | 0.86 / 0.70 | 11 / 24 | 62 / 24 |
| Betrawati | 0.67 / 0.59 | 9 / 11 | 26 / 11 |
| Devighat | 0.50 / 0.20 | 5 / 8 | 12 / 8 |

**Warnings before a rise:** the river crossed the Warning line 75 times across the four stations in the test years. The model warned at least 24h ahead for **58** of these onsets. The baseline managed **18**, because by design it cannot warn before a rise.

**Real events:**
- **Late-September 2024 monsoon floods (rainfall-driven):** on 29 Sept, Rasuwagadhi and Syafrubesi reached Danger, and Betrawati and Devighat reached Warning. The model warned 24h ahead at Syafrubesi, Betrawati and Devighat, but it underestimated the peak, forecasting 594 m³/s against 704 observed at Betrawati. The 48h and 72h forecasts missed the rise, because the model only knows rain that has *already* fallen.
- **July 2025 Bhote Koshi GLOF (Rasuwagadhi):** this flood is not visible in daily GloFAS data, where every station stayed below Warning. A glacial lake outburst that starts in Tibet and rises within hours cannot be seen by a daily, rainfall-driven model. This is the most important limitation of this project.

### 5b. Adding the rainfall forecast as an input

Honest test: the forecasts that were really issued, 20 Jan 2024 to Dec 2026 (about 1,045 days per row). Old model, new model and baseline are scored on the same days.

| Station | Lead | MAE old | MAE + rain forecast | MAE average of both | Warning+ recall old / new |
|---|---|---|---|---|---|
| Rasuwagadhi | 48h | 5.1 | 4.7 | 4.7 | 0.93 / 0.93 |
| Rasuwagadhi | 72h | 6.6 | 6.4 | 6.3 | 0.93 / 0.93 |
| Syafrubesi | 48h | 8.4 | 8.1 | 7.9 | 0.95 / 0.91 |
| Syafrubesi | 72h | 11.0 | 10.9 | 10.5 | 0.97 / 0.92 |
| Betrawati | 48h | 11.0 | 11.2 | 10.4 | 0.94 / 0.90 |
| Betrawati | 72h | 14.3 | 15.2 | 13.7 | 0.95 / 0.39 |
| Devighat | 48h | 15.9 | 15.8 | 15.0 | 0.58 / 0.50 |
| Devighat | 72h | 20.4 | 20.6 | 18.8 | 0.75 / 0.00 |

- **With a perfect rain forecast** (upper bound, 2020 onward), the 48h and 72h MAE falls by 8–14%. So the idea works in principle.
- **With real forecasts the gain shrinks:** MAE changes by between −6% and +8%. Averaging both models lowers MAE at all 12 station/lead pairs (by 2–8%). Warning recall *drops* at several stations, and of the 28 Warning onsets in this period, the new model warned ≥24h ahead for 13 against 20 for the old model.
- **Why:** the real forecasts under-predict monsoon rain (11.6 vs 13.7 mm/day basin mean) and get worse with lead time (correlation with ERA5 0.80 at day 1, 0.71 at day 3). The model learned to trust perfect rain, so it under-reacts when the forecast is too low.
- **Sept 2024 floods:** the rain forecast pulled the 72h forecast for the 29 Sept peak much closer: Betrawati 319 → 420 m³/s and Devighat 432 → 607 m³/s (observed 704 and 990). Both are still too low to cross Warning in time.
- **Decision:** alerts still come from the original model. The rain-forecast model is shown next to it as a second opinion: the purple line on the chart, plus the "Rain forecast" and "Model + rain forecast" columns. Full tables are in `data/processed/results_rainfc.md`. I did not tune anything on these test years, because that would make the result look better than it is.

## 6. Nepali alerts

`backend/.../AlertMessageService.java` turns a risk level into a short message for four groups. Each message follows the same pattern: when and where come first, then one clear action, then a pointer to official sources.

| Group | Danger, tomorrow (example) |
|---|---|
| General | भोलि त्रिशूली नदीमा (बेत्रावती) बाढीको खतरा उच्च छ। नदी किनार नजानुहोस्। |
| Riverside households | …नदी किनारका घरका मानिसहरू अग्लो र सुरक्षित ठाउँमा जानुहोस्। बालबालिका, वृद्ध र अपाङ्गता भएका व्यक्तिलाई पहिले सार्नुहोस्। |
| Highway travellers | …पासाङल्हामु राजमार्गको यात्रा सम्भव भए स्थगित गर्नुहोस्। नदी वा खोला तर्ने प्रयास नगर्नुहोस्। |
| Schools | …विद्यार्थीलाई नदी किनार नपठाउनुहोस्। … |

Every message ends with: *यो अनुसन्धान प्रोटोटाइप हो। आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्।*

Messages are delivered in two ways. A **simulated SMS log** (`sms_log` collection) always records them, with phone numbers masked. A **Telegram bot** also sends them if `TELEGRAM_BOT_TOKEN` is set; people subscribe with `/subscribe betrawati riverside`.

### NepNLP integration (Nepali language tools)

[NepNLP](../Local-language%20NLP) is my separate Nepali NLP toolkit. BaadhiSanket calls its ML service (`/translate`, `/spellcheck`, `/news/classify`) through `NepNlpService.java`. The dashboard has a **Nepali tools** tab with three uses:

| Use | What happens |
|---|---|
| **Check the alert messages** | For each audience: the hand-written Nepali alert, NepNLP's spell-check of it, and NepNLP's machine translation (NLLB-200) of the English version, side by side. |
| **Translate an extra note** | An operator writes an extra English note (e.g. "The bridge at Betrawati is closed"). NepNLP translates it to Nepali and spell-checks the result, for a person to review. |
| **Check a Nepali news item** | NepNLP classifies the topic. A BaadhiSanket keyword check flags flood/landslide words and basin place names, to sort news about floods in Rasuwa and Nuwakot. |

What testing showed:
- **Alerts that are sent stay hand-written.** Machine translation is fluent but drops sentence breaks and changes names (बेत्रावती → बेट्रावती, पासाङल्हामु → पासंग लहमु). That is fine for a check, but not for unreviewed life-safety text.
- **The spell-checker over-flags.** It is dictionary-based and does not handle Nepali suffixes, so correct words like बाढीको and गर्नुहोस् are flagged. It is useful for catching typos, but most flags on these alerts are false.
- **NepNLP has no disaster topic.** Its five topics are economy, sports, tech, entertainment and politics. A flood news item came out as "politics" at 39% confidence, so flood relevance comes from the keyword check, not the topic. A disaster class would be a natural addition to NepNLP.

NepNLP is optional. Without it, everything else works and the tab says it is off.

## 7. Architecture

```
Open-Meteo / BIPAD ──► Python pipeline (ml/baadhi) ──► MongoDB ◄── Spring Boot API (backend/) ◄── React + Leaflet (frontend/)
                              │                           ▲               │
                              └─► models/*.joblib ──► FastAPI (ml/api) ◄──┘ POST /forecast/run (every 6h)
```

| Part | Tech | Responsibility |
|---|---|---|
| `ml/` | Python, pandas, LightGBM, FastAPI | Download, clean, train, evaluate, live forecast |
| `backend/` | Java 17, Spring Boot 3.3, Spring Data MongoDB | Stations, forecasts, alerts, subscriptions, SMS log, Telegram, community reports |
| `frontend/` | React 18, react-leaflet, Recharts, Vite | Risk map, forecast chart, Nepali alerts, BIPAD events explorer, model results |
| `mongo` | MongoDB 7 | All storage |
| `nepnlp` (optional) | NepNLP ML service (FastAPI, Hugging Face) | Nepali translation, spell-check, news topic |

## 8. Running it

### Option A: Docker (one command after the first data build)

```powershell
docker compose up -d mongo
docker compose --profile pipeline run --rm pipeline
docker compose up -d --build
```

Then open http://localhost:3000 and press **Run forecast now**.

To turn on the Nepali tools, also start NepNLP. Docker reuses the `local-languagenlp-ml-service` image if you have already built it; otherwise it builds the image from `../Local-language NLP/ml-service`, which is large because it downloads NLLB:

```powershell
docker compose --profile nlp up -d nepnlp
```

### Option B: Local, for development

You need Python 3.11+, Java 17, Maven, Node 20+ and MongoDB on `localhost:27017`.

```powershell
cd ml; python -m venv .venv; .venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python -m scripts.rebuild_all        
.venv\Scripts\uvicorn api.main:app --port 8000
```

```powershell
cd backend; $env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-17.0.16.8-hotspot"; mvn spring-boot:run
```

```powershell
cd frontend; npm install; npm run dev     # http://localhost:5173
```

Model files are in `.gitignore`. Running `python -m scripts.rebuild_all` rebuilds data, models and the database from scratch.

## 9. Limitations

- **The discharge is modelled.** GloFAS is a global hydrological model driven by ERA5 rain, not gauge measurements. Our model learns to forecast GloFAS, and GloFAS may itself be wrong for this basin.
- **The data is daily.** Flash floods, landslide-dam bursts and GLOFs that rise within hours are invisible, as the July 2025 event shows.
- **The thresholds are statistical.** Return-period flows are not DHM's official warning and danger levels.
- **The main model only knows past rain.** Its 48h and 72h forecasts miss rain that hasn't fallen yet. The second model adds the rainfall forecast, but with real forecasts it gives only small accuracy gains and no earlier warnings (section 5b). It was trained on perfect rain, and only about 3 years of archived forecasts exist to test it.
- **The headwaters are cross-border.** Much of the Bhote Koshi catchment is in Tibet, where Nepal has no gauges.
- **There are few points and few extreme events.** The test years contain only 10–79 Danger days per station, so Danger precision and recall are uncertain.
- **BIPAD records depend on reporting.** Remote places are likely under-recorded. Locations are often a ward centre rather than the exact site: 150 of the 373 records share one point in Suryagadhi-4 (Nuwakot).
- **Live inputs differ from training inputs.** Live rain comes from a forecast model rather than ERA5.

## 10. Ethics and responsible AI

- **Missed floods vs false alarms:** the alert margin trades precision for recall (F2) because a missed flood can cost lives. Too many false alarms erode trust, though. So we report false alarms next to misses and never hide either number. A real deployment would set this trade-off with communities and DHM, not alone.
- **Never official:** every page, API response and message carries the disclaimer and points to DHM and NDRRMA.
- **Uneven coverage:** four points on one river do not represent side valleys or remote villages. A "Normal" status there means *we don't know*, not *safe*.
- **Inclusion:** messages are in plain Nepali, written per audience, and put vulnerable people first. They avoid technical units.
- **Privacy:** subscriptions store only a name and a phone number or Telegram id, and logs mask phone numbers. Community reports are stored as *unverified*.

## 11. Future work

Partner with DHM and local governments to use real gauge data and official thresholds. Make the rain forecast more useful: correct its monsoon bias, use ensemble forecasts, and retrain on real archived forecasts once a few monsoons exist. Also add real SMS, more basins, hourly data, the ICIMOD glacial-lake layer and a landslide susceptibility overlay. On the language side, add a disaster topic and suffix-aware spell-checking to NepNLP.
