import { useEffect, useState } from 'react'
import { api, risk } from '../api'

const AUDIENCES = {
  GENERAL: { ne: 'सबैका लागि', en: 'General public' },
  RIVERSIDE: { ne: 'नदी किनारका घरधुरी', en: 'Riverside households' },
  TRAVELLER: { ne: 'राजमार्गका यात्री', en: 'Highway travellers' },
  SCHOOL: { ne: 'विद्यालय', en: 'Schools' },
}
const REPORT_TYPES = {
  RISING_WATER: 'पानी बढ्दैछ · Rising water',
  FLOODING: 'बाढी आयो · Flooding',
  LANDSLIDE: 'पहिरो · Landslide',
  ROAD_BLOCKED: 'बाटो अवरुद्ध · Road blocked',
}

export default function AlertsView({ stations }) {
  const [stationId, setStationId] = useState('betrawati')
  const [level, setLevel] = useState('DANGER')
  const [preview, setPreview] = useState(null)
  const [alerts, setAlerts] = useState([])
  const [log, setLog] = useState([])
  const [form, setForm] = useState({ name: '', phone: '', telegramChatId: '', audience: 'RIVERSIDE' })
  const [formMsg, setFormMsg] = useState(null)
  const [report, setReport] = useState({ observation: 'RISING_WATER', note: '', lat: '', lon: '' })
  const [reportMsg, setReportMsg] = useState(null)

  useEffect(() => { api.preview(stationId, level).then(setPreview).catch(() => setPreview(null)) }, [stationId, level])
  const reload = () => {
    api.alerts().then(setAlerts).catch(() => {})
    api.smsLog().then(setLog).catch(() => {})
  }
  useEffect(reload, [])

  const subscribe = async (e) => {
    e.preventDefault()
    try {
      await api.subscribe({ ...form, stationId })
      setFormMsg('Subscribed. Alerts for this station will appear in the simulated SMS log below.')
      setForm({ ...form, name: '', phone: '', telegramChatId: '' })
    } catch (err) { setFormMsg(err.message) }
  }

  const sendReport = async (e) => {
    e.preventDefault()
    try {
      await api.report({ ...report, lat: Number(report.lat), lon: Number(report.lon) })
      setReportMsg('Thank you. Your report is saved as unverified.')
    } catch (err) { setReportMsg(err.message) }
  }

  const useMyLocation = () => navigator.geolocation?.getCurrentPosition(
    (p) => setReport({ ...report, lat: p.coords.latitude.toFixed(5), lon: p.coords.longitude.toFixed(5) }))

  return (
    <div className="grid-2">
      <section className="card">
        <h2>नेपाली सूचना <small>Nepali alert messages</small></h2>
        <div className="controls">
          <select value={stationId} onChange={(e) => setStationId(e.target.value)}>
            {stations.map((s) => <option key={s.id} value={s.id}>{s.nameNe} · {s.name}</option>)}
          </select>
          <select value={level} onChange={(e) => setLevel(e.target.value)}>
            {['NORMAL', 'WARNING', 'DANGER'].map((l) => <option key={l} value={l}>{risk(l).ne} / {risk(l).en}</option>)}
          </select>
        </div>
        <p className="muted small">Preview of what each group would receive if this level were forecast for tomorrow.</p>
        {preview && Object.entries(AUDIENCES).map(([key, a]) => (
          <div key={key} className="message" style={{ borderLeftColor: risk(level).color }}>
            <div className="msg-head">{a.ne} <small>{a.en}</small></div>
            <p className="ne" lang="ne">{preview[key]?.ne}</p>
            <p className="en muted">{preview[key]?.en}</p>
          </div>
        ))}

        <h3>Issued alerts</h3>
        {alerts.length === 0 ? <p className="muted">No alerts issued yet. Alerts are created only for Warning or Danger forecasts.</p> : (
          <ul className="list">
            {alerts.map((a) => (
              <li key={a.id}><span className="badge" style={{ background: risk(a.level).color }}>{risk(a.level).ne}</span> {a.targetDate} · <span lang="ne">{a.messageNe}</span></li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2>सूचना पाउन दर्ता <small>Subscribe</small></h2>
        <form onSubmit={subscribe} className="form">
          <label>Name<input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Phone (simulated SMS)<input maxLength={20} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="98XXXXXXXX" /></label>
          <label>Telegram chat id (optional)<input value={form.telegramChatId} onChange={(e) => setForm({ ...form, telegramChatId: e.target.value })} /></label>
          <label>I am…<select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
            {Object.entries(AUDIENCES).map(([k, a]) => <option key={k} value={k}>{a.ne} · {a.en}</option>)}
          </select></label>
          <p className="muted small">Station: {stations.find((s) => s.id === stationId)?.name}. No real SMS is sent; messages go to the log below. Only the last 3 digits of the phone number are shown.</p>
          <button type="submit">Subscribe</button>
          {formMsg && <p className="muted">{formMsg}</p>}
        </form>

        <div className="row-between"><h3>Simulated SMS / Telegram log</h3><button className="link" onClick={reload}>Reload</button></div>
        {log.length === 0 ? <p className="muted">Empty.</p> : (
          <ul className="list">
            {log.map((l) => <li key={l.id}><small>{l.sentAt?.slice(0, 16)} · {l.channel} → {l.recipient} · {l.status}</small><br /><span lang="ne">{l.message}</span></li>)}
          </ul>
        )}

        <h2>सामुदायिक रिपोर्ट <small>Community report</small></h2>
        <form onSubmit={sendReport} className="form">
          <label>What do you see?<select value={report.observation} onChange={(e) => setReport({ ...report, observation: e.target.value })}>
            {Object.entries(REPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
          <div className="row">
            <label>Lat<input required value={report.lat} onChange={(e) => setReport({ ...report, lat: e.target.value })} /></label>
            <label>Lon<input required value={report.lon} onChange={(e) => setReport({ ...report, lon: e.target.value })} /></label>
            <button type="button" className="link" onClick={useMyLocation}>Use my location</button>
          </div>
          <label>Note<input maxLength={300} value={report.note} onChange={(e) => setReport({ ...report, note: e.target.value })} /></label>
          <button type="submit">Send report</button>
          {reportMsg && <p className="muted">{reportMsg}</p>}
        </form>
      </section>
    </div>
  )
}
