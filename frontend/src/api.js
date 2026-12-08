async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let detail = res.statusText
    try { detail = (await res.json()).message || detail } catch { /* not JSON */ }
    throw new Error(`${res.status}: ${detail}`)
  }
  return res.status === 204 ? null : res.json()
}

export const api = {
  stations: () => request('/stations'),
  series: (id, from, to) => request(`/stations/${id}/series?${new URLSearchParams({ ...(from && { from }), ...(to && { to }) })}`),
  metrics: () => request('/metrics'),
  eventAnalysis: () => request('/events/analysis'),
  rainForecastMetrics: () => request('/metrics/rain-forecast'),
  incidents: () => request('/incidents'),
  alerts: () => request('/alerts'),
  preview: (stationId, level) => request(`/alerts/preview?stationId=${stationId}&level=${level}`),
  refresh: () => request('/forecasts/refresh', { method: 'POST' }),
  subscribe: (body) => request('/subscriptions', { method: 'POST', body: JSON.stringify(body) }),
  smsLog: () => request('/sms-log'),
  reports: () => request('/reports'),
  report: (body) => request('/reports', { method: 'POST', body: JSON.stringify(body) }),
  nlpStatus: () => request('/nlp/status'),
  nlpTranslate: (text) => request('/nlp/translate', { method: 'POST', body: JSON.stringify({ text }) }),
  nlpSpellcheck: (text) => request('/nlp/spellcheck', { method: 'POST', body: JSON.stringify({ text }) }),
  nlpNews: (text) => request('/nlp/news', { method: 'POST', body: JSON.stringify({ text }) }),
  nlpAlertCheck: (stationId, level) => request(`/nlp/alert-check?stationId=${stationId}&level=${level}`),
}

export const RISK = {
  NORMAL: { color: '#3d7a52', ne: 'सामान्य', en: 'Normal' },
  WARNING: { color: '#b0700f', ne: 'चेतावनी', en: 'Warning' },
  DANGER: { color: '#a3302a', ne: 'खतरा', en: 'Danger' },
  null: { color: '#7d8790', ne: 'पूर्वानुमान छैन', en: 'No forecast yet' },
}

export const risk = (level) => RISK[level] || RISK.null
