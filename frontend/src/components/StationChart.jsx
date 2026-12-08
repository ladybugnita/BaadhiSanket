import { useEffect, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, risk } from '../api'
import { SkeletonBlock } from './Skeleton'

const WINDOWS = [
  { id: 'recent', label: 'Last 120 days', from: null, to: null },
  { id: 'sep2024', label: 'Sep 2024 floods (backtest)', from: '2024-08-15', to: '2024-10-20' },
  { id: 'jul2025', label: 'Jul 2025 GLOF (backtest)', from: '2025-06-15', to: '2025-08-01' },
  { id: 'monsoon2023', label: 'Monsoon 2023 (backtest)', from: '2023-06-01', to: '2023-10-15' },
]

export default function StationChart({ station }) {
  const [win, setWin] = useState(WINDOWS[0])
  const [horizon, setHorizon] = useState(1)
  const [data, setData] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    api.series(station.id, win.from, win.to).then((d) => { setData(d); setError(null) }).catch((e) => setError(e.message)).finally(() => setLoading(false))
  }, [station.id, win])

  return (
    <div>
      <div className="panel-head">
      <h2><span lang="ne">{station.nameNe}</span> {station.name} <small>{station.river} · river discharge</small></h2>
      <div className="controls">
        <select value={win.id} onChange={(e) => setWin(WINDOWS.find((w) => w.id === e.target.value))}>
          {WINDOWS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
        <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
          {[1, 2, 3].map((h) => <option key={h} value={h}>Forecast {24 * h}h ahead</option>)}
        </select>
      </div>
      </div>
      {error && <p className="error">{error}</p>}
      {loading ? <SkeletonBlock height={340} /> : (
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={data} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#e4e1d9" vertical={false} />
          <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5c6770' }} minTickGap={30} stroke="#c9c5bb" />
          <YAxis tick={{ fontSize: 11, fill: '#5c6770' }} stroke="#c9c5bb" domain={[0, (max) => Math.ceil(Math.max(max, station.dangerDischarge * 1.05) / 100) * 100]}
            label={{ value: 'm³/s', angle: -90, position: 'insideLeft', fontSize: 11 }} />
          <Tooltip formatter={(v) => (typeof v === 'number' ? v.toFixed(0) : v)} contentStyle={{ borderRadius: 2, border: '1px solid #c9c5bb', fontSize: 12 }} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          <ReferenceLine y={station.warningDischarge} stroke={risk('WARNING').color} strokeDasharray="6 4"
            label={{ value: 'Warning', position: 'insideTopLeft', fill: risk('WARNING').color, fontSize: 11 }} />
          <ReferenceLine y={station.dangerDischarge} stroke={risk('DANGER').color} strokeDasharray="6 4"
            label={{ value: 'Danger', position: 'insideTopLeft', fill: risk('DANGER').color, fontSize: 11 }} />
          <Line type="monotone" dataKey="observed" name="Observed (GloFAS)" stroke="#14212b" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey={`predicted_h${horizon}`} name={`Model (${24 * horizon}h ahead)`} stroke="#1f5f8b" dot={false} strokeWidth={2} connectNulls />
          <Line type="monotone" dataKey={`baseline_h${horizon}`} name="Baseline (tomorrow = today)" stroke="#9aa1a6" dot={false} strokeDasharray="4 3" connectNulls />
          <Line type="monotone" dataKey={`rainfc_h${horizon}`} name={`Model + rain forecast (${24 * horizon}h)`} stroke="#3f8f8a" dot={false} strokeWidth={1.5} strokeDasharray="6 3" connectNulls />
        </LineChart>
      </ResponsiveContainer>
      )}
      {station.forecasts?.length > 0 && (
        <>
          <h3>Latest forecast</h3>
          <div className="scroll">
          <table className="table">
            <thead><tr><th>For date</th><th>Model (m³/s)</th><th>GloFAS own forecast</th><th>Rain forecast (mm)</th><th>Model + rain forecast</th><th>Risk</th></tr></thead>
            <tbody>
              {station.forecasts.map((f) => (
                <tr key={f.horizonDays}>
                  <td>{String(f.targetDate).slice(0, 10)} (+{24 * f.horizonDays}h)</td>
                  <td>{f.predicted?.toFixed(0)}</td>
                  <td>{f.glofasForecast?.toFixed(0) ?? '–'}</td>
                  <td>{f.rainForecastMm?.toFixed(1) ?? '–'}</td>
                  <td>{f.predictedRainfc?.toFixed(0) ?? '–'}</td>
                  <td><span className="badge" style={{ background: risk(f.riskLevel).color }}>{risk(f.riskLevel).en}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
      <details className="notes">
        <summary>How to read this chart</summary>
        <p>Warning = 2-year and Danger = 5-year return-period discharge (Gumbel fit on 1997 to 2016).
          These are not DHM's official danger levels. The dashed teal line is a second model that also uses the
          rainfall forecast (backtest from 2024 with forecasts as issued). Alerts come from the main model. {station.note}</p>
      </details>
    </div>
  )
}
