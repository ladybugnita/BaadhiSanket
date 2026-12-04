import { useEffect, useState } from 'react'
import { api } from './api'
import RiskView from './components/RiskView'
import EventsExplorer from './components/EventsExplorer'
import ModelResults from './components/ModelResults'
import AlertsView from './components/AlertsView'
import NlpTools from './components/NlpTools'

const TABS = [
  { id: 'risk', ne: 'जोखिम नक्सा', en: 'Risk map' },
  { id: 'alerts', ne: 'सूचना', en: 'Alerts' },
  { id: 'events', ne: 'विगतका घटना', en: 'Past events' },
  { id: 'model', ne: 'मोडेल नतिजा', en: 'Model results' },
  { id: 'nlp', ne: 'भाषा उपकरण', en: 'Nepali tools (NepNLP)' },
]

export default function App() {
  const [tab, setTab] = useState('risk')
  const [stations, setStations] = useState([])
  const [error, setError] = useState(null)

  const loadStations = () =>
    api.stations().then((s) => { setStations(s); setError(null) }).catch((e) => setError(e.message))

  useEffect(() => { loadStations() }, [])

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>बाढी सङ्केत <span className="muted">BaadhiSanket</span></h1>
          <p className="sub">त्रिशूली / भोटेकोशी नदी बाढी जोखिम पूर्वानुमान · Trishuli / Bhote Koshi flood risk forecast</p>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id}
              className={tab === t.id ? 'tab active' : 'tab'} onClick={() => setTab(t.id)}>
              {t.ne}<small>{t.en}</small>
            </button>
          ))}
        </nav>
      </header>

      <div className="disclaimer" role="note">
        <strong>अनुसन्धान प्रोटोटाइप।</strong> आधिकारिक सूचनाका लागि DHM र NDRRMA को चेतावनी पालना गर्नुहोस्।
        <span className="muted"> · Research prototype. Follow official DHM and NDRRMA warnings.</span>
      </div>

      {error && <div className="error">Backend not reachable ({error}). Start MongoDB, the ML API and the backend; see README.</div>}

      <main>
        {tab === 'risk' && <RiskView stations={stations} onRefreshed={loadStations} />}
        {tab === 'alerts' && <AlertsView stations={stations} />}
        {tab === 'events' && <EventsExplorer stations={stations} />}
        {tab === 'model' && <ModelResults />}
        {tab === 'nlp' && <NlpTools stations={stations} />}
      </main>

      <footer className="footer muted">
        Data: GloFAS v4 river discharge & ERA5 rainfall via Open-Meteo (CC BY 4.0), BIPAD portal incidents,
        map © OpenStreetMap contributors. Discharge is modelled, not gauged.
      </footer>
    </div>
  )
}
