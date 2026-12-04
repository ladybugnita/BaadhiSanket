import { useEffect, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, risk } from '../api'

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

  useEffect(() => {
    api.series(station.id, win.from, win.to).then((d) => { setData(d); setError(null) }).catch((e) => setError(e.message))
  }, [station.id, win])

  return (
    <div>
      <h2>{station.nameNe} · {station.name} <small>{station.river}</small></h2>
      <div className="controls">
        <select value={win.id} onChange={(e) => setWin(WINDOWS.find((w) => w.id === e.target.value))}>
          {WINDOWS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
        <select value={horizon} onChange={(e) => setHorizon(Number(e.target.value))}>
          {[1, 2, 3].map((h) => <option key={h} value={h}>Forecast {24 * h}h ahead</option>)}
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      <ResponsiveContainer width="100%" height={340}>
        <LineChart data={data} margin={{ top: 10, right: 20, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
          <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={30} />
          <YAxis tick={{ fontSize: 11 }} domain={[0, (max) => Math.ceil(Math.max(max, station.dangerDischarge * 1.05) / 100) * 100]}
            label={{ value: 'm³/s', angle: -90, position: 'insideLeft', fontSize: 11 }} />
          <Tooltip formatter={(v) => (typeof v === 'number' ? v.toFixed(0) : v)} />
          <Legend />
          <ReferenceLine y={station.warningDischarge} stroke={risk('WARNING').color} strokeDasharray="6 4"
            label={{ value: 'Warning', position: 'insideTopLeft', fill: risk('WARNING').color, fontSize: 11 }} />
          <ReferenceLine y={station.dangerDischarge} stroke={risk('DANGER').color} strokeDasharray="6 4"
            label={{ value: 'Danger', position: 'insideTopLeft', fill: risk('DANGER').color, fontSize: 11 }} />
          <Line type="monotone" dataKey="observed" name="Observed (GloFAS)" stroke="#263238" dot={false} strokeWidth={2} />
          <Line type="monotone" dataKey={`predicted_h${horizon}`} name={`Model (${24 * horizon}h ahead)`} stroke="#1e88e5" dot={false} strokeWidth={2} connectNulls />
          <Line type="monotone" dataKey={`baseline_h${horizon}`} name="Baseline (tomorrow = today)" stroke="#9e9e9e" dot={false} strokeDasharray="4 3" connectNulls />
          <Line type="monotone" dataKey={`rainfc_h${horizon}`} name={`Model + rain forecast (${24 * horizon}h)`} stroke="#8e24aa" dot={false} strokeWidth={1.5} connectNulls />
        </LineChart>
      </ResponsiveContainer>
      {station.forecasts?.length > 0 && (
        <>
          <h3>Latest forecast</h3>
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
                  <td><span className="badge" style={{ background: risk(f.riskLevel).color }}>{risk(f.riskLevel).ne} / {risk(f.riskLevel).en}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="muted small">
        Thresholds: Warning = 2-year, Danger = 5-year return-period discharge (Gumbel fit on 1997–2016).
        These are not DHM's official danger levels. The purple line is a second model that also uses the
        rainfall forecast (backtest from 2024, using the forecasts issued at the time); alerts come from the main model. {station.note}
      </p>
    </div>
  )
}
