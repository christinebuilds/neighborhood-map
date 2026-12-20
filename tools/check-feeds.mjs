import { readFile } from 'node:fs/promises';

// Only fixed public city settings are used; no neighbor data or database access.
const city = JSON.parse(await readFile(new URL('../cities/sf/city.json', import.meta.url)));
const [lat, lon] = city.weather_point;
const tile = '12/655/1583';
const feeds = [];
for (const [key, label] of [['reports_311', 'SF311 reports'], ['drains', 'Storm drains'], ['flood_zone', 'Flood zone'], ['street_names', 'Street names'], ['street_trees', 'Street trees']]) {
  const format = key === 'flood_zone' ? 'geojson' : 'json';
  // Only SF311 uses the alternate host in index.html.
  const hosts = key === 'reports_311' ? city.open_data_hosts : city.open_data_hosts.slice(0, 1);
  for (const host of hosts) {
    feeds.push([`${label} (${new URL(host).hostname})`, `${host}/resource/${city[key].dataset}.${format}?$limit=1`]);
  }
}
feeds.push(
  ['National Weather Service points', `https://api.weather.gov/points/${lat},${lon}`],
  ['National Weather Service alerts', `https://api.weather.gov/alerts/active?area=${encodeURIComponent(city.alerts.area)}`],
  ['Open-Meteo forecast', `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=precipitation&forecast_hours=1`],
  ['NOAA tides', `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?station=${encodeURIComponent(city.tide_station)}&product=predictions&date=today&datum=MLLW&time_zone=gmt&units=english&format=json`],
  ['Iowa Mesonet radar time', 'https://mesonet.agron.iastate.edu/data/gis/images/4326/USCOMP/n0q_0.json'],
  ['Iowa Mesonet radar', 'https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/10/163/395.png'],
  ['iNaturalist observations', 'https://api.inaturalist.org/v1/observations?place_id=14&per_page=1'],
  ['OpenStreetMap tiles', `https://tile.openstreetmap.org/${tile}.png`],
  ['OpenTopoMap tiles', `https://a.tile.opentopomap.org/${tile}.png`],
  ['Esri imagery', `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/12/1583/655`],
  ['Esri hillshade', `https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/12/1583/655`]
);
let failed = false;
for (const [name, url] of feeds) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'neighborhood-map-feed-check/1.0 (https://github.com/christinebuilds/neighborhood-map)' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (name === 'National Weather Service points') {
      const hourly = new URL((await response.json()).properties.forecastHourly);
      if (hourly.origin !== 'https://api.weather.gov' || !hourly.pathname.endsWith('/forecast/hourly')) {
        throw new Error('Unexpected hourly forecast link');
      }
      feeds.push(['National Weather Service hourly forecast', hourly.href]);
    }
    // NOAA can return an error in a successful HTTP response.
    if (name === 'NOAA tides' && (await response.json()).error) throw new Error('NOAA returned an error');
    if (!response.bodyUsed) await response.body?.cancel();
    console.log(`OK  ${name}`);
  } catch (error) {
    failed = true;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}
if (failed) process.exitCode = 1;
