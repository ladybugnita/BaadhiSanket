// Reference places shown on the risk map, in addition to the four forecast points from the API.
// Positions are approximate (about 1 km) and only for orientation.

// Catchment rainfall points the model reads (same as RAIN_POINTS in ml/baadhi/config.py).
export const RAIN_POINTS = [
  { id: 'kyirong', name: 'Kyirong (Tibet)', nameNe: 'केरुङ', lat: 28.40, lon: 85.30, zone: 'Upper basin' },
  { id: 'langtang', name: 'Langtang', nameNe: 'लाङटाङ', lat: 28.21, lon: 85.55, zone: 'Upper basin' },
  { id: 'dhunche', name: 'Dhunche', nameNe: 'धुन्चे', lat: 28.11, lon: 85.30, zone: 'Middle basin' },
  { id: 'gosaikunda', name: 'Gosaikunda', nameNe: 'गोसाइँकुण्ड', lat: 28.08, lon: 85.42, zone: 'Middle basin' },
  { id: 'betrawati', name: 'Betrawati', nameNe: 'बेत्रावती', lat: 27.97, lon: 85.19, zone: 'Lower basin' },
  { id: 'nuwakot', name: 'Nuwakot', nameNe: 'नुवाकोट', lat: 27.85, lon: 85.25, zone: 'Lower basin' },
]

// Settlements exposed to river floods. `coveredBy` is the nearest forecast point upstream, or null if
// no forecast point describes the river at that place.
export const COMMUNITIES = [
  { id: 'timure', name: 'Timure', nameNe: 'तिमुरे', lat: 28.255, lon: 85.372, coveredBy: 'rasuwagadhi',
    note: 'Dry port and customs on the Kerung highway, on the Bhote Koshi bank.' },
  { id: 'dhunche', name: 'Dhunche', nameNe: 'धुन्चे', lat: 28.111, lon: 85.297, coveredBy: 'syafrubesi',
    note: 'Rasuwa district headquarters, on the ridge above the river. The road below it follows the river.' },
  { id: 'langtang', name: 'Langtang valley', nameNe: 'लाङटाङ उपत्यका', lat: 28.214, lon: 85.517, coveredBy: null,
    note: 'Langtang Khola tributary. Not covered: no forecast point on this river.' },
  { id: 'bidur', name: 'Bidur / Trishuli Bazar', nameNe: 'बिदुर / त्रिशूली बजार', lat: 27.905, lon: 85.150, coveredBy: 'betrawati',
    note: 'Nuwakot district headquarters, on the Trishuli bank.' },
  { id: 'kyirong-town', name: 'Kyirong town (Tibet)', nameNe: 'केरुङ बजार', lat: 28.85, lon: 85.30, coveredBy: null,
    note: 'Upstream, outside Nepal. Glacial lake outbursts here reach Rasuwagadhi in hours; no data is shared across the border.' },
]

// Hydropower plants on the main river (exposure of infrastructure and staff).
export const HYDROPOWER = [
  { id: 'rasuwagadhi-hep', name: 'Rasuwagadhi HEP', lat: 28.240, lon: 85.368, mw: 111 },
  { id: 'chilime-hep', name: 'Chilime HEP', lat: 28.175, lon: 85.330, mw: 22 },
  { id: 'trishuli-3a', name: 'Upper Trishuli 3A', lat: 27.995, lon: 85.205, mw: 60 },
  { id: 'trishuli-hep', name: 'Trishuli HEP', lat: 27.918, lon: 85.152, mw: 24 },
  { id: 'devighat-hep', name: 'Devighat HEP', lat: 27.888, lon: 85.122, mw: 14 },
]
