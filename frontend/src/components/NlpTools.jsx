import { useEffect, useState } from 'react'
import { api } from '../api'

const AUDIENCE = {
  GENERAL: 'Everyone', RIVERSIDE: 'Riverside households', TRAVELLER: 'Highway travellers', SCHOOL: 'Schools',
}

function Flagged({ spelling }) {
  if (!spelling) return null
  if (spelling.numFlagged === 0) return <p className="small muted">Spell-check: no words flagged.</p>
  return (
    <p className="small">
      Spell-check flagged {spelling.numFlagged} word(s):{' '}
      {spelling.flagged.map((f, i) => (
        <span key={i} className="ne"><strong>{f.token}</strong>
          {f.suggestions?.length > 0 && <span className="muted"> → {f.suggestions.slice(0, 3).join(', ')}</span>}
          {i < spelling.flagged.length - 1 && '; '}</span>
      ))}
      <span className="muted"> (place names and rare words are often flagged even when correct)</span>
    </p>
  )
}

export default function NlpTools({ stations }) {
  const [status, setStatus] = useState(null)
  const [stationId, setStationId] = useState('')
  const [level, setLevel] = useState('DANGER')
  const [check, setCheck] = useState(null)
  const [note, setNote] = useState('The bridge at Betrawati is closed. Use the upper road.')
  const [translated, setTranslated] = useState(null)
  const [news, setNews] = useState('रसुवामा भारी वर्षाका कारण भोटेकोशी नदीमा बाढी आएपछि स्याफ्रुबेसी क्षेत्रका बासिन्दालाई सुरक्षित स्थानमा सारिएको छ।')
  const [newsResult, setNewsResult] = useState(null)
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { api.nlpStatus().then(setStatus).catch((e) => setError(e.message)) }, [])
  useEffect(() => { if (!stationId && stations.length) setStationId(stations[0].id) }, [stations, stationId])

  const run = (name, fn) => {
    setBusy(name); setError(null)
    fn().catch((e) => setError(e.message)).finally(() => setBusy(null))
  }

  const ready = status?.enabled && status?.reachable
  const tools = status?.info?.tools || []

  return (
    <div className="stack">
      <section className="card">
        <h2>नेपाली भाषा उपकरण <small>Nepali language tools from NepNLP</small></h2>
        <p className="small">
          NepNLP is a separate Nepali NLP toolkit (translation, spell-check, news classification). BaadhiSanket uses it to
          check its Nepali alerts, translate operators' extra English notes, and sort Nepali news about floods.
          Alerts that are <em>sent</em> always use the hand-written Nepali messages; machine translation is only a check.
        </p>
        {status && !status.enabled && <p className="error">NepNLP is off. Start it with <code>docker compose --profile nlp up -d</code>.</p>}
        {status?.enabled && !status.reachable && <p className="error">NepNLP not reachable: {status.error}</p>}
        {ready && (
          <p className="small muted">
            Connected · {tools.map((t) => `${t.name}: ${t.ready ? t.tier : 'not ready'}`).join(' · ')}
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </section>

      <div className="grid-2">
        <section className="card">
          <h3>Check the alert messages</h3>
          <div className="row">
            <select value={stationId} onChange={(e) => setStationId(e.target.value)}>
              {stations.map((s) => <option key={s.id} value={s.id}>{s.nameNe} · {s.name}</option>)}
            </select>
            <select value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="DANGER">Danger</option><option value="WARNING">Warning</option>
            </select>
            <button disabled={!ready || busy || !stationId}
              onClick={() => run('check', () => api.nlpAlertCheck(stationId, level).then(setCheck))}>
              {busy === 'check' ? 'Checking… (first run loads the model)' : 'Check'}
            </button>
          </div>
          {check && Object.entries(check).map(([aud, r]) => (
            <div key={aud} className="message" style={{ borderColor: '#1565c0' }}>
              <div className="msg-head">{AUDIENCE[aud] || aud}</div>
              <p className="ne"><span className="muted small">Hand-written: </span>{r.ne}</p>
              <Flagged spelling={r.spelling} />
              <p className="ne"><span className="muted small">NepNLP translation of the English: </span>{r.machineTranslationNe}</p>
              <p className="small muted">{r.en}</p>
            </div>
          ))}
        </section>

        <div className="stack">
          <section className="card">
            <h3>Translate an extra note (English → Nepali)</h3>
            <div className="form">
              <textarea rows={3} value={note} maxLength={3000} onChange={(e) => setNote(e.target.value)} />
              <button disabled={!ready || busy || !note.trim()}
                onClick={() => run('tr', () => api.nlpTranslate(note).then(setTranslated))}>
                {busy === 'tr' ? 'Translating…' : 'Translate'}
              </button>
            </div>
            {translated && (
              <div className="message" style={{ borderColor: '#8e24aa' }}>
                <p className="ne">{translated.ne}</p>
                <Flagged spelling={translated.spelling} />
                <p className="small muted">{translated.note}</p>
              </div>
            )}
          </section>

          <section className="card">
            <h3>Check a Nepali news item</h3>
            <div className="form">
              <textarea rows={4} className="ne" value={news} maxLength={3000} onChange={(e) => setNews(e.target.value)} />
              <button disabled={!ready || busy || !news.trim()}
                onClick={() => run('news', () => api.nlpNews(news).then(setNewsResult))}>
                {busy === 'news' ? 'Checking…' : 'Classify'}
              </button>
            </div>
            {newsResult && (
              <div className="message" style={{ borderColor: newsResult.floodRelated ? '#c62828' : '#78909c' }}>
                <p>
                  <span className="badge" style={{ background: newsResult.floodRelated ? '#c62828' : '#78909c' }}>
                    {newsResult.floodRelated ? 'Flood / landslide related' : 'Not flood related'}
                  </span>{' '}
                  {newsResult.inBasin && <span className="badge" style={{ background: '#1565c0' }}>In this basin</span>}
                </p>
                <p className="small">
                  NepNLP topic: <strong className="ne">{newsResult.topic?.label}</strong> ({(100 * (newsResult.topic?.confidence || 0)).toFixed(0)}%, {newsResult.topic?.model})
                </p>
                {newsResult.hazardWords?.length > 0 && <p className="small ne">Hazard words: {newsResult.hazardWords.join(', ')}</p>}
                {newsResult.basinPlaces?.length > 0 && <p className="small ne">Places: {newsResult.basinPlaces.join(', ')}</p>}
                <p className="small muted">{newsResult.note}</p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
