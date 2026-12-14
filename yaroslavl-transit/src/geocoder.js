/* ============================================================
   Geocoder Module — Nominatim & OSM search
   ============================================================ */

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
const VIEWBOX = '39.70,57.75,40.05,57.50'; // left,top,right,bottom

let lastRequest = 0;
const MIN_INTERVAL = 1100; // ms - respect rate limits

async function rateLimitedFetch(url) {
  const wait = lastRequest + MIN_INTERVAL - Date.now();
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
  lastRequest = Date.now();
  return fetch(url);
}

export async function geocode(query, reverse = false) {
  const params = new URLSearchParams({
    format: 'json',
    limit: '5',
    'accept-language': 'ru',
    bounded: '1',
    viewbox: VIEWBOX
  });

  if (reverse) {
    params.set('lat', query.split(',')[0]);
    params.set('lon', query.split(',')[1]);
    params.set('addressdetails', '1');
  } else {
    params.set('q', `Ярославль, ${query}`);
    params.set('addressdetails', '1');
  }

  const url = `${NOMINATIM_BASE}/${reverse ? 'reverse' : 'search'}?${params}`;
  const res = await rateLimitedFetch(url);
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res.json();
}

export async function searchStreets(query) {
  const params = new URLSearchParams({
    format: 'json',
    limit: '15',
    'accept-language': 'ru',
    bounded: '1',
    viewbox: VIEWBOX,
    polygon_geojson: '1',
    featuretype: 'street',
    q: `${query}, Ярославль`
  });

  const url = `${NOMINATIM_BASE}/search?${params}`;
  await new Promise(r => setTimeout(r, Math.max(0, lastRequest + MIN_INTERVAL - Date.now())));
  lastRequest = Date.now();

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const data = await res.json();

  // Deduplicate by name + area
  const seen = new Set();
  return data
    .filter(item => {
      if (!item.name) return false;
      const area = getArea(item);
      const key = `${item.name}|${area}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8)
    .map(item => ({
      name: item.name,
      lat: +item.lat,
      lon: +item.lon,
      area: getArea(item),
      geojson: item.geojson
    }));
}

function getArea(item) {
  const a = item.address || {};
  return a.suburb || a.city_district || a.neighbourhood || '';
}

// Stop search (local, uses pre-loaded data)
let stopSearchIndex = null;

export function buildStopIndex(stops, lines) {
  if (stopSearchIndex) return;
  const map = new Map();

  lines.forEach(line => {
    line.stops.forEach(stopIdx => {
      const stop = stops[stopIdx];
      if (!stop[2] || stop[2] === 'Остановка') return;
      const key = `${stop[2]}|${Math.round(stop[0]/.005)},${Math.round(stop[1]/.008)}`;
      let entry = map.get(key);
      if (!entry) {
        entry = { name: stop[2], lat: stop[0], lon: stop[1], norm: normalize(stop[2]), routes: new Set() };
        map.set(key, entry);
      }
      const modeShort = { bus: 'Авт', trolleybus: 'Тр', tram: 'Трам' }[line.mode] || line.mode;
      entry.routes.add(`${modeShort} ${line.ref}`);
    });
  });

  stopSearchIndex = [...map.values()];
}

export function findStops(query) {
  if (!stopSearchIndex || query.length < 2) return [];
  const norm = normalize(query);
  const tokens = norm.split(' ').filter(Boolean);
  if (!tokens.length) return [];

  return stopSearchIndex
    .filter(s => tokens.every(t => s.norm.includes(t)))
    .sort((a, b) => (b.norm.startsWith(norm) - a.norm.startsWith(norm)) || a.name.length - b.name.length)
    .slice(0, 6);
}

export function stopExact(query) {
  if (!stopSearchIndex) return null;
  const norm = normalize(query);
  if (!norm || /\d/.test(norm)) return null; // don't match exact if has numbers
  const found = stopSearchIndex.find(s => s.norm === norm);
  return found ? { name: found.name, lat: found.lat, lon: found.lon } : null;
}

function normalize(str) {
  return String(str)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}