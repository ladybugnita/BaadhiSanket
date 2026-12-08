import { useEffect, useState } from 'react'
import { api, risk } from './api'
import RiskView from './components/RiskView'
import EventsExplorer from './components/EventsExplorer'
import ModelResults from './components/ModelResults'
import AlertsView from './components/AlertsView'
import NlpTools from './components/NlpTools'
import { Privacy, Terms } from './components/Legal'

const TABS = [
  { id: 'risk', ne: 'जोखिम नक्सा', en: 'Risk map' },
  { id: 'alerts', ne: 'सूचना', en: 'Alerts' },
  { id: 'events', ne: 'विगतका घटना', en: 'Past events' },
  { id: 'model', ne: 'मोडेल नतिजा', en: 'Model results' },
  { id: 'nlp', ne: 'भाषा उपकरण', en: 'Nepali tools (NepNLP)' },
]

const PAGES = ['terms', 'privacy']
const LEVEL_ORDER = ['NORMAL', 'WARNING', 'DANGER']
const fromHash = () => {
  const h = window.location.hash.slice(1)
  return TABS.some((t) => t.id === h) || PAGES.includes(h) ? h : 'risk'
}

function BasinStatus({ stations }) {
  if (!stations.length) return null
  const worst = stations.reduce((w, s) => (LEVEL_ORDER.indexOf(s.riskLevel) > LEVEL_ORDER.indexOf(w) ? s.riskLevel : w), null)
  const dataDate = stations.map((s) => s.latestDate).filter(Boolean).sort().at(-1)?.slice(0, 10)
  const issued = stations.flatMap((s) => s.forecasts || []).map((f) => f.issuedOn).filter(Boolean).sort().at(-1)
  const stale = dataDate && (Date.now() - new Date(dataDate)) / 864e5 > 3
  return (
    <div className="status-strip">
      <div className="status-main">
        <span className="status-swatch" style={{ background: risk(worst).color }} />
        <span className="status-label">Basin outlook, next 72h</span>
        <strong>{risk(worst).en}</strong> <span lang="ne">{risk(worst).ne}</span>
      </div>
      <dl className="status-meta">
        <div><dt>River data to</dt><dd className={stale ? 'stale' : ''}>{dataDate ?? 'n/a'}{stale && ' (out of date)'}</dd></div>
        <div><dt>Forecast issued</dt><dd>{issued ? String(issued).slice(0, 10) : 'n/a'}</dd></div>
        <div><dt>Points</dt><dd>{stations.length}</dd></div>
      </dl>
    </div>
  )
}

export default function App() {
  const [tab, setTabState] = useState(fromHash)
  const [stations, setStations] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(null)

  const setTab = (id) => { window.location.hash = id; setTabState(id) }

  const loadStations = () =>
    api.stations().then((s) => { setStations(s); setError(null) }).catch((e) => setError(e.message)).finally(() => setLoaded(true))

  useEffect(() => { loadStations() }, [])
  useEffect(() => {
    const onHash = () => { setTabState(fromHash()); window.scrollTo(0, 0) }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <a className="brand" href="#risk" onClick={() => setTab('risk')}>
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name" lang="ne">बाढी सङ्केत</span>
            <span className="brand-en">BaadhiSanket</span>
          </a>
          <p className="sub">Trishuli and Bhote Koshi flood forecast · Rasuwa and Nuwakot</p>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id}
              className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
              <span lang="ne">{t.ne}</span><small>{t.en}</small>
            </button>
          ))}
        </nav>
      </header>

      <div className="disclaimer" role="note">
        <strong lang="ne">अनुसन्धान प्रोटोटाइप।</strong> <span lang="ne">आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्।</span>
        <span className="muted"> Research prototype. Follow official DHM and NDRRMA warnings.</span>
      </div>

      {error && <div className="error">Backend not reachable ({error}). Start MongoDB, the ML API and the backend; see README.</div>}

      <main>
        {!PAGES.includes(tab) && <BasinStatus stations={stations} />}
        {tab === 'risk' && <RiskView stations={stations} loaded={loaded} onRefreshed={loadStations} />}
        {tab === 'alerts' && <AlertsView stations={stations} />}
        {tab === 'events' && <EventsExplorer stations={stations} />}
        {tab === 'model' && <ModelResults />}
        {tab === 'nlp' && <NlpTools stations={stations} />}
        {tab === 'terms' && <Terms />}
        {tab === 'privacy' && <Privacy />}
      </main>

      <footer className="footer">
        <div>
          <h4>In an emergency</h4>
          <ul>
            <li>Nepal Police <strong>100</strong></li>
            <li>Ambulance <strong>102</strong></li>
            <li>DHM weather and flood information <strong>1155</strong></li>
          </ul>
        </div>
        <div>
          <h4>Official sources</h4>
          <ul>
            <li><a href="https://hydrology.gov.np" target="_blank" rel="noreferrer">DHM hydrology portal</a></li>
            <li><a href="https://bipadportal.gov.np" target="_blank" rel="noreferrer">BIPAD disaster portal</a></li>
          </ul>
        </div>
        <div>
          <h4>Data</h4>
          <p>GloFAS v4 discharge and ERA5 rainfall via Open-Meteo (CC BY 4.0). BIPAD incidents. Map © OpenStreetMap contributors. Discharge is modelled, not gauged.</p>
        </div>
        <div>
          <h4>Legal</h4>
          <ul>
            <li><a href="#terms">Terms of use</a></li>
            <li><a href="#privacy">Privacy policy</a></li>
          </ul>
        </div>
      </footer>
    </div>
  )
}
