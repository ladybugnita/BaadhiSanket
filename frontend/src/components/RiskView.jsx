import { useEffect, useMemo, useState } from 'react'
import L from 'leaflet'
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer, Tooltip } from 'react-leaflet'
import { api, risk } from '../api'
import { COMMUNITIES, HYDROPOWER, RAIN_POINTS } from '../places'
import StationChart from './StationChart'
import { SkeletonBlock, SkeletonRows } from './Skeleton'

export const BASIN_CENTER = [28.08, 85.25]
export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION = '&copy; OpenStreetMap contributors'

const icon = (cls) => L.divIcon({ className: `map-glyph ${cls}`, iconSize: [12, 12], iconAnchor: [6, 6] })
const ICONS = { community: icon('glyph-community'), uncovered: icon('glyph-uncovered'), rain: icon('glyph-rain'), hydro: icon('glyph-hydro') }

const LAYERS = [
  { id: 'communities', label: 'Settlements', glyph: 'glyph-community' },
  { id: 'rain', label: 'Rainfall inputs', glyph: 'glyph-rain' },
  { id: 'hydro', label: 'Hydropower', glyph: 'glyph-hydro' },
  { id: 'incidents', label: 'Past incidents (BIPAD)', glyph: 'glyph-incident' },
]

export default function RiskView({ stations, loaded = true, onRefreshed }) {
  const [selected, setSelected] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [layers, setLayers] = useState({ communities: true, rain: true, hydro: true, incidents: false })
  const [incidents, setIncidents] = useState(null)

  useEffect(() => {
    if (!selected && stations.length) setSelected(stations[stations.length - 1].id)
  }, [stations, selected])

  useEffect(() => {
    if (layers.incidents && incidents === null) api.incidents().then(setIncidents).catch(() => setIncidents([]))
  }, [layers.incidents, incidents])

  const station = stations.find((s) => s.id === selected)
  const riverLine = useMemo(() => stations.map((s) => [s.lat, s.lon]), [stations])

  const hotspots = useMemo(() => {
    const m = new Map()
    for (const i of incidents || []) {
      if (!i.lat) continue
      const key = `${i.lat.toFixed(2)},${i.lon.toFixed(2)}`
      const h = m.get(key) || { lat: i.lat, lon: i.lon, count: 0, deaths: 0, place: i.title?.replace(/^.* at /, '') }
      h.count += 1
      h.deaths += i.deaths || 0
      m.set(key, h)
    }
    return [...m.values()]
  }, [incidents])

  const covered = COMMUNITIES.filter((c) => c.coveredBy === selected)
  const uncovered = COMMUNITIES.filter((c) => !c.coveredBy)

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
    <div className="stack">
      <div className="workspace">
        <section className="panel map-panel">
          <div className="panel-head">
            <h2><span lang="ne">स्टेशन जोखिम</span> <small>Station risk</small></h2>
            <button onClick={refresh} disabled={busy}>{busy ? 'Updating…' : 'Run forecast now'}</button>
          </div>
          {msg && <p className="notice">{msg}</p>}
          <div className="map-wrap">
            <MapContainer center={BASIN_CENTER} zoom={10} className="map map-lg" scrollWheelZoom={false}>
              <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} />
              <Polyline positions={riverLine} pathOptions={{ color: '#1f4e6b', weight: 2, opacity: 0.55, dashArray: '2 6' }}>
                <Tooltip sticky>Forecast chain, upstream to downstream</Tooltip>
              </Polyline>

              {layers.incidents && hotspots.map((h, idx) => (
                <CircleMarker key={`i${idx}`} center={[h.lat, h.lon]} radius={3 + Math.sqrt(h.count) * 2.2}
                  pathOptions={{ color: '#5b4636', weight: 1, fillColor: '#8a6d55', fillOpacity: 0.35 }}>
                  <Tooltip>{h.place}: {h.count} recorded incident(s){h.deaths > 0 && `, ${h.deaths} deaths`}</Tooltip>
                </CircleMarker>
              ))}

              {layers.rain && RAIN_POINTS.map((p) => (
                <Marker key={`r${p.id}`} position={[p.lat, p.lon]} icon={ICONS.rain}>
                  <Tooltip>Rainfall input: {p.name} · {p.zone}</Tooltip>
                </Marker>
              ))}

              {layers.hydro && HYDROPOWER.map((p) => (
                <Marker key={`h${p.id}`} position={[p.lat, p.lon]} icon={ICONS.hydro}>
                  <Tooltip>{p.name} · {p.mw} MW</Tooltip>
                </Marker>
              ))}

              {layers.communities && COMMUNITIES.map((c) => (
                <Marker key={`c${c.id}`} position={[c.lat, c.lon]} icon={c.coveredBy ? ICONS.community : ICONS.uncovered}>
                  <Tooltip><strong>{c.nameNe} · {c.name}</strong><br />{c.note}</Tooltip>
                </Marker>
              ))}

              {stations.map((s) => (
                <CircleMarker key={s.id} center={[s.lat, s.lon]} radius={selected === s.id ? 11 : 8}
                  pathOptions={{ color: selected === s.id ? '#14212b' : '#fbfaf7', weight: 2, fillColor: risk(s.riskLevel).color, fillOpacity: 1 }}
                  eventHandlers={{ click: () => setSelected(s.id) }}>
                  <Tooltip permanent direction="right" offset={[10, 0]} className="station-label">
                    {s.name} · {risk(s.riskLevel).en}
                  </Tooltip>
                </CircleMarker>
              ))}
            </MapContainer>
            {!loaded && <div className="map-loading"><SkeletonBlock height="100%" /></div>}
          </div>

          <div className="map-key">
            <ul className="legend">
              {['NORMAL', 'WARNING', 'DANGER', null].map((l) => (
                <li key={String(l)}><span className="dot" style={{ background: risk(l).color }} />{risk(l).en} <span lang="ne">{risk(l).ne}</span></li>
              ))}
            </ul>
            <fieldset className="layer-toggles">
              <legend>Layers</legend>
              {LAYERS.map((l) => (
                <label key={l.id}>
                  <input type="checkbox" checked={layers[l.id]} onChange={(e) => setLayers({ ...layers, [l.id]: e.target.checked })} />
                  <span className={`map-glyph ${l.glyph}`} aria-hidden="true" />{l.label}
                </label>
              ))}
            </fieldset>
          </div>
        </section>

        <aside className="panel side-panel">
          <h3 className="panel-title">Forecast points</h3>
          {!loaded ? <SkeletonRows rows={4} /> : (
            <table className="table">
              <thead><tr><th>Point</th><th className="num">Latest m³/s</th><th>Next 72h</th></tr></thead>
              <tbody>
                {stations.map((s) => (
                  <tr key={s.id} className={selected === s.id ? 'selected' : ''} onClick={() => setSelected(s.id)}>
                    <td><span lang="ne">{s.nameNe}</span><br /><small>{s.name} · {s.river}</small></td>
                    <td className="num">{s.latestDischarge?.toFixed(0) ?? 'n/a'}<br /><small>{s.latestDate?.slice(0, 10)}</small></td>
                    <td><span className="badge" style={{ background: risk(s.riskLevel).color }}>{risk(s.riskLevel).en}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {station && (
            <div className="detail">
              <h3 className="panel-title">Places this point warns</h3>
              {covered.length ? (
                <ul className="plain">
                  {covered.map((c) => <li key={c.id}><strong>{c.name}</strong> <span lang="ne" className="muted">{c.nameNe}</span><br /><small>{c.note}</small></li>)}
                </ul>
              ) : <p className="small muted">{station.name} itself and the river bank downstream to the next point.</p>}

              <h3 className="panel-title">Not covered by any forecast</h3>
              <ul className="plain">
                {uncovered.map((c) => <li key={c.id}><strong>{c.name}</strong><br /><small>{c.note}</small></li>)}
              </ul>
            </div>
          )}
        </aside>
      </div>

      <section className="panel">
        {station ? <StationChart station={station} /> : <SkeletonRows rows={6} />}
      </section>
    </div>
  )
}
