const UPDATED = '7 December 2026'

export function Terms() {
  return (
    <article className="panel prose">
      <p className="eyebrow">Last updated {UPDATED}</p>
      <h2>Terms of use <small lang="ne">प्रयोगका सर्तहरू</small></h2>

      <h3>1. What this service is</h3>
      <p>BaadhiSanket is a research prototype that forecasts river discharge on the Bhote Koshi and Trishuli
        rivers 24 to 72 hours ahead and turns the forecast into short Nepali messages. It is not an official
        warning service.</p>

      <h3>2. Official warnings come first</h3>
      <p>The Department of Hydrology and Meteorology (DHM) and the National Disaster Risk Reduction and
        Management Authority (NDRRMA) issue Nepal's official flood warnings. If anything here differs from
        them, follow DHM, NDRRMA and local authorities. Never delay leaving a dangerous place because this
        site shows a lower risk.</p>

      <h3>3. Known limits</h3>
      <ul>
        <li>Discharge is modelled by GloFAS, not measured at a gauge.</li>
        <li>Thresholds are 2-year and 5-year return-period flows, not DHM danger levels.</li>
        <li>Sudden floods from glacial lake outbursts, landslide dams or cloudbursts can rise within hours and are not forecast.</li>
        <li>Tributaries such as the Langtang Khola have no forecast point.</li>
        <li>The service may be offline, late or wrong without notice.</li>
      </ul>

      <h3>4. Your use</h3>
      <p>Use the alerts, community reports and tools in good faith. Do not submit false reports, other
        people's phone numbers without their consent, or content meant to cause panic.</p>

      <h3>5. No warranty</h3>
      <p>The service is provided as is, without any warranty. The authors are not liable for loss or harm
        arising from its use or from decisions based on it.</p>

      <h3>6. Data sources and licences</h3>
      <p>River discharge: GloFAS v4 (Copernicus) and rainfall: ERA5 and forecast models, both via Open-Meteo
        under CC BY 4.0. Incidents: BIPAD portal, Government of Nepal. Map: OpenStreetMap
        contributors (ODbL).</p>
    </article>
  )
}

export function Privacy() {
  return (
    <article className="panel prose">
      <p className="eyebrow">Last updated {UPDATED}</p>
      <h2>Privacy policy <small lang="ne">गोपनीयता नीति</small></h2>

      <h3>What we collect</h3>
      <table className="table">
        <thead><tr><th>Where</th><th>Data</th><th>Why</th></tr></thead>
        <tbody>
          <tr><td>Alert subscription</td><td>Name, phone number, Telegram chat id (optional), group, station</td><td>To send you alerts for the station you chose</td></tr>
          <tr><td>Community report</td><td>Location, what you saw, optional note, time</td><td>To show unverified ground reports next to forecasts</td></tr>
          <tr><td>Message log</td><td>Channel, masked recipient, message text, time</td><td>To check what was sent and when</td></tr>
        </tbody>
      </table>

      <h3>What is public</h3>
      <p>Community reports, including their location and note, appear on the public map, labelled unverified.
        Do not put names or phone numbers in a note. Phone numbers are never shown in full: the message log
        shows only the last three digits.</p>

      <h3>What we do not do</h3>
      <ul>
        <li>No advertising, no tracking cookies, no analytics scripts.</li>
        <li>We do not sell or share your data. Telegram receives the message text only if you give a chat id.</li>
        <li>Your location is read only when you press "Use my location", and only for that report.</li>
      </ul>

      <h3>How long we keep it</h3>
      <p>Subscriptions are kept until you ask us to remove them. Reports and the message log are kept for
        research on alert reach and may be deleted at the end of the project.</p>

      <h3>Your choices</h3>
      <p>To see, correct or delete your subscription, or to remove a report, contact the project maintainer
        through the project repository. Telegram subscribers can also block the bot at any time to stop messages.</p>

      <h3>Third-party requests</h3>
      <p>Your browser loads map tiles from OpenStreetMap and fonts from Google Fonts, which receive your IP address
        as part of a normal web request.</p>
    </article>
  )
}
