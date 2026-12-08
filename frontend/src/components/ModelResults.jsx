import { useEffect, useState } from 'react'
import { api } from '../api'
import { SkeletonRows } from './Skeleton'

const f = (v, d = 2) => (v === null || v === undefined ? 'n/a' : Number(v).toFixed(d))

export default function ModelResults() {
  const [metrics, setMetrics] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [rainfc, setRainfc] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    api.metrics().then(setMetrics).catch((e) => setError(e.message))
    api.eventAnalysis().then(setAnalysis).catch(() => {})
    api.rainForecastMetrics().then(setRainfc).catch(() => {})
  }, [])

  return (
    <div className="stack">
      <section className="card">
        <h2><span lang="ne">मोडेल बनाम आधार</span> <small>Model (LightGBM) vs baseline ("tomorrow = today")</small></h2>
        {analysis && <p className="muted small">Test period: {analysis.testPeriod?.[0]} to {analysis.testPeriod?.[1]}. Trained on 1997–2016, tuned on 2017–2019. Never a random split.</p>}
        {error && <p className="error">{error}</p>}
        {!metrics && !error && <SkeletonRows rows={8} />}
        {metrics && <div className="scroll">
          <table className="table">
            <thead>
              <tr><th>Station</th><th>Lead</th><th>MAE model</th><th>MAE baseline</th><th>Gain</th>
                <th>Warning+ recall<br /><small>model / baseline</small></th>
                <th>Warning+ precision<br /><small>model / baseline</small></th>
                <th>Danger days missed<br /><small>model</small></th><th>Alert margin</th></tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={`${m.station_id}${m.horizon_days}`}>
                  <td>{m.station_id}</td><td>{24 * m.horizon_days}h</td>
                  <td>{f(m.model.mae, 1)}</td><td>{f(m.baseline.mae, 1)}</td>
                  <td>{f(m.mae_improvement_pct, 0)}%</td>
                  <td>{f(m.warning_or_above.model_with_margin.recall)} / {f(m.warning_or_above.baseline.recall)}</td>
                  <td>{f(m.warning_or_above.model_with_margin.precision)} / {f(m.warning_or_above.baseline.precision)}</td>
                  <td>{m.danger.model_with_margin.misses} of {m.danger.observed_days}</td>
                  <td>{m.alert_margin}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        <p className="small">
          <strong>Why recall comes first:</strong> a missed flood can cost lives, while a false alarm costs trust.
        </p>
        <details className="notes"><summary>How alerts are tuned</summary><p>
          The model raises an alert when its forecast reaches <em>margin × threshold</em> (margin ≤ 1). The margin was chosen on
          2017–2019 data to maximise F2, a score that weights recall twice as much as precision. This catches more
          floods but issues more false alarms than a cautious system would. Note that the baseline's precision looks high
          only because it repeats today's level: it never warns <em>before</em> a rise.
        </p></details>
      </section>

      {rainfc && (
        <section className="card">
          <h2><span lang="ne">वर्षा पूर्वानुमान सहितको मोडेल</span> <small>Adding the rainfall forecast as an input</small></h2>
          <p className="small">
            A second model also gets the forecast basin rainfall for the next 1–3 days. It was trained on 1997–2019
            using the rain that actually fell (no older forecast archive exists), then tested here with the forecasts
            that were <em>really issued</em> at the time (Open-Meteo archive, {rainfc.metrics?.[0]?.real_forecast?.from} onwards).
            All models are scored on the same days.
          </p>
          <div className="scroll">
            <table className="table">
              <thead>
                <tr><th>Station</th><th>Lead</th><th>MAE old</th><th>MAE + rain fc</th><th>MAE average of both</th>
                  <th>Warning+ recall<br /><small>old / + rain fc</small></th>
                  <th>Danger missed<br /><small>old / + rain fc</small></th>
                  <th>Danger false alarms<br /><small>old / + rain fc</small></th></tr>
              </thead>
              <tbody>
                {rainfc.metrics?.filter((m) => m.real_forecast).map((m) => {
                  const r = m.real_forecast
                  return (
                    <tr key={`${m.station_id}${m.horizon_days}`}>
                      <td>{m.station_id}</td><td>{24 * m.horizon_days}h</td>
                      <td>{f(r.old_model.mae, 1)}</td><td>{f(r.rainfc_real.mae, 1)}</td><td>{f(r.average_mae, 1)}</td>
                      <td>{f(r.old_model.warning_or_above.recall)} / {f(r.rainfc_real.warning_or_above.recall)}</td>
                      <td>{r.old_model.danger.misses} / {r.rainfc_real.danger.misses} of {r.danger_days}</td>
                      <td>{r.old_model.danger.false_alarms} / {r.rainfc_real.danger.false_alarms}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="small">
            <strong>Result:</strong> the rain forecast lowers the error a little at most stations, and averaging both
            models lowers it everywhere. But it does not give earlier warnings: warning recall falls at several stations.
            The real forecasts under-predict monsoon rain
            ({f(rainfc.rain_forecast_check?.d1?.monsoon_mean_fc_mm, 1)} vs {f(rainfc.rain_forecast_check?.d1?.monsoon_mean_era5_mm, 1)} mm/day)
            and get less accurate further ahead (correlation {f(rainfc.rain_forecast_check?.d1?.corr)} at day 1,
            {f(rainfc.rain_forecast_check?.d3?.corr)} at day 3), while the model learned to trust perfect rain.
            So alerts still come from the original model; the rain-forecast model is shown as a second opinion.
          </p>
        </section>
      )}

      {analysis && (
        <section className="card">
          <h2><span lang="ne">वास्तविक घटना परीक्षण</span> <small>Real past events</small></h2>
          <div className="scroll">
            <table className="table">
              <thead><tr><th>Event</th><th>Station</th><th>Peak day</th><th>Observed peak</th><th>Level</th><th>Forecast for peak day (24h / 48h / 72h before)</th><th>Model lead time</th><th>Status</th></tr></thead>
              <tbody>
                {analysis.caseStudies?.map((c, i) => (
                  <tr key={i}>
                    <td>{c.name}</td><td>{c.station_id}</td><td>{c.peak_date}</td>
                    <td>{f(c.observed_peak_m3s, 0)}</td><td>{c.observed_level}</td>
                    <td>{['h1', 'h2', 'h3'].map((h) => f(c.forecasts_for_peak_m3s?.[h], 0)).join(' / ')}</td>
                    <td>{c.model_lead_hours === null || c.model_lead_hours === undefined ? '–' : `${c.model_lead_hours}h`}</td>
                    <td className="small">{c.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small">
            The July 2025 Bhote Koshi flood was a glacial lake outburst that started in Tibet and rose within hours.
            It does not appear in daily GloFAS data, so no model trained on that data can warn of it. Sudden GLOFs need
            real-time upstream gauges and cross-border data sharing.
          </p>
          <h3>All test-period events (river crosses Warning)</h3>
          <div className="scroll short">
            <table className="table">
              <thead><tr><th>Station</th><th>Start</th><th>Peak (m³/s)</th><th>Reached Danger</th><th>Model lead</th><th>Baseline lead</th></tr></thead>
              <tbody>
                {analysis.events?.map((e, i) => (
                  <tr key={i}><td>{e.station_id}</td><td>{e.start}</td><td>{f(e.peak_m3s, 0)}</td><td>{e.reached_danger ? 'yes' : 'no'}</td>
                    <td>{e.model_lead_hours}h</td><td>{e.baseline_lead_hours}h</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
