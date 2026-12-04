import { useEffect, useMemo, useState } from 'react'
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip } from 'react-leaflet'
import { api, risk } from '../api'
import StationChart from './StationChart'

export const BASIN_CENTER = [28.08, 85.25]

export default function RiskView({ stations, onRefreshed }) {
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  useEffect(() => {
    if (!selected && stations.length) setSelected(stations[stations.length - 1].id)
  }, [stations, selected])

  const station = stations.find((s) => s.id === selected)
  const riverLine = useMemo(() => stations.map((s) => [s.lat, s.lon]), [stations])

  const refresh = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await api.refresh()
      setMsg(`Forecast updated. New alerts: ${r.newAlerts.length}`)
      onRefreshed()
    } catch (e) {
      setMsg(`Refresh failed: ${e.message}`)
    } finally { setBusy(false) }
  }

  return (
    <div className="grid-2">
      <section className="card">
        <div className="row-between">
          <h2>स्टेशन जोखिम <small>Station risk</small></h2>
          <button onClick={refresh} disabled={busy}>{busy ? 'Updating…' : 'Run forecast now'}</button>
        </div>
        {msg && <p className="muted">{msg}</p>}
        <MapContainer center={BASIN_CENTER} zoom={10} className="map" scrollWheelZoom={false}>
          <TileLayer attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          <Polyline positions={riverLine} pathOptions={{ color: '#1e88e5', weight: 3, opacity: 0.5 }} />
          {stations.map((s) => (
            <CircleMarker key={s.id} center={[s.lat, s.lon]} radius={selected === s.id ? 14 : 10}
              pathOptions={{ color: '#fff', weight: 2, fillColor: risk(s.riskLevel).color, fillOpacity: 0.95 }}
              eventHandlers={{ click: () => setSelected(s.id) }}>
              <Tooltip direction="top">{s.nameNe} · {s.name}: {risk(s.riskLevel).ne} ({risk(s.riskLevel).en})</Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
        <ul className="legend">
          {['NORMAL', 'WARNING', 'DANGER', null].map((l) => (
            <li key={String(l)}><span className="dot" style={{ background: risk(l).color }} />{risk(l).ne} / {risk(l).en}</li>
          ))}
        </ul>
        <table className="table">
          <thead><tr><th>Station</th><th>River</th><th>Latest (m³/s)</th><th>Risk (next 72h)</th></tr></thead>
          <tbody>
            {stations.map((s) => (
              <tr key={s.id} className={selected === s.id ? 'selected' : ''} onClick={() => setSelected(s.id)}>
                <td>{s.nameNe}<br /><small>{s.name}</small></td>
                <td>{s.riverNe}<br /><small>{s.river}</small></td>
                <td>{s.latestDischarge?.toFixed(0) ?? '–'}<br /><small>{s.latestDate?.slice(0, 10)}</small></td>
                <td><span className="badge" style={{ background: risk(s.riskLevel).color }}>{risk(s.riskLevel).ne}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="card">
        {station ? <StationChart station={station} /> : <p>Select a station.</p>}
      </section>
    </div>
  )
}
