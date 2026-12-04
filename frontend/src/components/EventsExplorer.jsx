import { useEffect, useMemo, useState } from 'react'
import { CircleMarker, MapContainer, TileLayer, Tooltip } from 'react-leaflet'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { api } from '../api'
import { BASIN_CENTER } from './RiskView'

const HAZARD_COLORS = {
  Flood: '#1565c0', Landslide: '#6d4c41', 'Heavy Rainfall': '#00897b',
  Inundation: '#5e35b1', 'Glacial lake outburst': '#d81b60',
}

export default function EventsExplorer({ stations }) {
  const [incidents, setIncidents] = useState([])
  const [reports, setReports] = useState([])
  const [hazard, setHazard] = useState('ALL')
  const [error, setError] = useState(null)

  useEffect(() => {
    api.incidents().then(setIncidents).catch((e) => setError(e.message))
    api.reports().then(setReports).catch(() => {})
  }, [])

  const shown = incidents.filter((i) => i.lat && (hazard === 'ALL' || i.hazard === hazard))

  const hotspots = useMemo(() => {
    const m = new Map()
    for (const i of shown) {
      const key = `${i.lat.toFixed(2)},${i.lon.toFixed(2)}`
      const h = m.get(key) || { lat: i.lat, lon: i.lon, count: 0, deaths: 0, places: {}, hazards: {} }
      h.count += 1
      h.deaths += i.deaths || 0
      const place = i.title?.replace(/^(Flood|Landslide|Heavy Rainfall|Inundation|Glacial lake outburst) at /, '')
      h.places[place] = (h.places[place] || 0) + 1
      h.hazards[i.hazard] = (h.hazards[i.hazard] || 0) + 1
      m.set(key, h)
    }
    return [...m.values()].map((h) => ({
      ...h, label: Object.entries(h.places).sort((a, b) => b[1] - a[1])[0][0],
    })).sort((a, b) => b.count - a.count)
  }, [shown])

  const byYear = useMemo(() => {
    const m = {}
    for (const i of shown) {
      const y = i.date?.slice(0, 4)
      if (!y) continue
      m[y] = m[y] || { year: y }
      m[y][i.hazard] = (m[y][i.hazard] || 0) + 1
    }
    return Object.values(m).sort((a, b) => a.year.localeCompare(b.year))
  }, [shown])

  const hazards = [...new Set(incidents.map((i) => i.hazard))]

  return (
    <div className="grid-2">
      <section className="card">
        <div className="row-between">
          <h2>विगतका बाढी र पहिरो <small>Past floods and landslides (BIPAD)</small></h2>
          <select value={hazard} onChange={(e) => setHazard(e.target.value)}>
            <option value="ALL">All hazards</option>
            {hazards.map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
        </div>
        {error && <p className="error">{error}</p>}
        <MapContainer center={BASIN_CENTER} zoom={9} className="map" scrollWheelZoom={false}>
          <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {hotspots.map((h, idx) => {
            const main = Object.entries(h.hazards).sort((a, b) => b[1] - a[1])[0][0]
            return (
              <CircleMarker key={idx} center={[h.lat, h.lon]} radius={4 + Math.sqrt(h.count) * 3}
                pathOptions={{ color: HAZARD_COLORS[main] || '#555', fillOpacity: 0.45, weight: 1 }}>
                <Tooltip>
                  <strong>{h.label}</strong><br />
                  {h.count} incident(s): {Object.entries(h.hazards).map(([k, v]) => `${k} ${v}`).join(', ')}
                  {h.deaths > 0 && <><br />Deaths recorded: {h.deaths}</>}
                </Tooltip>
              </CircleMarker>
            )
          })}
          {reports.map((r) => (
            <CircleMarker key={r.id} center={[r.lat, r.lon]} radius={6} pathOptions={{ color: '#ff6f00', fillOpacity: 0.9 }}>
              <Tooltip>Community report (unverified): {r.observation} {r.note}</Tooltip>
            </CircleMarker>
          ))}
          {stations.map((s) => (
            <CircleMarker key={s.id} center={[s.lat, s.lon]} radius={5} pathOptions={{ color: '#000', fillColor: '#fff', fillOpacity: 1 }}>
              <Tooltip>Forecast point: {s.name}</Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>
        <ul className="legend">
          {Object.entries(HAZARD_COLORS).map(([k, c]) => <li key={k}><span className="dot" style={{ background: c }} />{k}</li>)}
          <li><span className="dot" style={{ background: '#ff6f00' }} />Community report</li>
        </ul>
        <p className="muted small">Circle size = number of recorded incidents at that place. Districts: Rasuwa and Nuwakot. BIPAD records start around 2011 and depend on local reporting, so remote areas may be under-recorded. Many records share one map point (often a ward or municipality centre), so a big circle means many records were filed there, not that every incident happened at that exact spot.</p>
      </section>
      <section className="card">
        <h3>Incidents per year</h3>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={byYear}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
            <XAxis dataKey="year" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
            <RTooltip />
            <Legend />
            {hazards.filter((h) => hazard === 'ALL' || h === hazard).map((h) => (
              <Bar key={h} dataKey={h} stackId="a" fill={HAZARD_COLORS[h] || '#888'} />
            ))}
          </BarChart>
        </ResponsiveContainer>
        <h3>Most repeatedly affected places</h3>
        <table className="table">
          <thead><tr><th>Place</th><th>Incidents</th><th>Deaths</th></tr></thead>
          <tbody>
            {hotspots.slice(0, 12).map((h, i) => (
              <tr key={i}><td>{h.label}</td><td>{h.count}</td><td>{h.deaths || 0}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
