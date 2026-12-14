/* ============================================================
   Transport Module — Overpass data loading & processing
   ============================================================ */

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];

const YAR_BBOX = '57.50,39.70,57.75,40.05';

const MODE_SPEED = { bus: 300, trolleybus: 285, tram: 270 }; // m/min
const MODE_INTERVAL = { bus: 10, trolleybus: 9, tram: 12 }; // min
const MAX_WALK = 250; // meters

// Haversine distance in meters
function distance(a, b) {
  const lat1 = a[0] * Math.PI / 180;
  const lat2 = b[0] * Math.PI / 180;
  const dLat = (b[0] - a[0]) * Math.PI / 180;
  const dLon = (b[1] - a[1]) * Math.PI / 180;
  const R = 6371000;
  const h = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function fetchOverpass(query) {
  let lastError = '';
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.elements?.length) throw new Error(data.remark || 'Empty response');
      return data;
    } catch (e) {
      lastError = `${new URL(endpoint).hostname}: ${e.message}`;
    }
  }
  throw new Error(`All Overpass endpoints failed: ${lastError}`);
}

export async function loadTransportData() {
  const query = `
    [out:json][timeout:120];
    rel["type"="route"]["route"~"^(bus|trolleybus|tram)$"](${YAR_BBOX})->.r;
    .r out body;
    (node(r.r:"platform"); node(r.r:"stop"); node(r.r:"platform_entry_only"); node(r.r:"platform_exit_only"););
    out body;
  `;

  const data = await fetchOverpass(query);

  // Parse nodes
  const nodes = new Map();
  data.elements.filter(e => e.type === 'node').forEach(e => nodes.set(e.id, e));

  // Parse routes
  const lines = [];
  const stopIndex = new Map(); // stopId -> stopIndex
  const stops = []; // [lat, lon, name]

  data.elements
    .filter(e => e.type === 'relation')
    .forEach(rel => {
      const mode = rel.tags?.route;
      if (!MODE_SPEED[mode]) return;

      const members = rel.members.filter(m => m.type === 'node' && nodes.has(m.ref));
      if (members.length < 2) return;

      // Prefer platform roles, fallback to stop
      let platformMembers = members.filter(m => /^platform/.test(m.role));
      if (platformMembers.length < 2) platformMembers = members.filter(m => /^stop/.test(m.role));
      if (platformMembers.length < 2) return;

      const stopIds = platformMembers.map(m => m.ref);
      const stopIndices = stopIds.map(id => {
        if (!stopIndex.has(id)) {
          const node = nodes.get(id);
          stopIndex.set(id, stops.length);
          stops.push([node.lat, node.lon, node.tags?.name || 'Остановка']);
        }
        return stopIndex.get(id);
      });

      // Calculate cumulative times
      const times = [0];
      for (let i = 1; i < stopIndices.length; i++) {
        const d = distance(stops[stopIndices[i-1]], stops[stopIndices[i]]);
        const t = d / MODE_SPEED[mode] + 0.4; // +0.4 min dwell
        times.push(times[i-1] + t);
      }

      lines.push({
        key: mode + (rel.tags?.ref || rel.id),
        ref: rel.tags?.ref || '?',
        mode,
        interval: MODE_INTERVAL[mode],
        stops: stopIndices,
        times
      });
    });

  // Build spatial index for nearest neighbor search
  const stopNeighbors = buildNeighborIndex(stops);

  return { stops, lines, stopIndex, stopNeighbors };
}

function buildNeighborIndex(stops) {
  // Grid-based spatial index
  const grid = new Map();
  const CELL_LAT = 0.003;
  const CELL_LON = 0.006;

  stops.forEach((stop, i) => {
    const gx = Math.floor(stop[0] / CELL_LAT);
    const gy = Math.floor(stop[1] / CELL_LON);
    const key = `${gx},${gy}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });

  return stops.map((stop, i) => {
    const neighbors = [];
    const gx = Math.floor(stop[0] / CELL_LAT);
    const gy = Math.floor(stop[1] / CELL_LON);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const key = `${gx + dx},${gy + dy}`;
        const cell = grid.get(key);
        if (!cell) continue;
        cell.forEach(j => {
          if (j === i) return;
          const d = distance(stop, stops[j]);
          if (d <= MAX_WALK) neighbors.push([j, d]);
        });
      }
    }
    return neighbors;
  });
}

// Find nearest stops to a coordinate
export function findNearestStops(coord, stops, maxDist = 1000, limit = 6) {
  const results = stops
    .map((stop, i) => ({ index: i, dist: distance(coord, stop) }))
    .filter(x => x.dist <= maxDist)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, limit);

  return results.length ? results : stops
    .map((stop, i) => ({ index: i, dist: distance(coord, stop) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 3)
    .filter(x => x.dist < 2500);
}

export { distance, MODE_SPEED, MODE_INTERVAL };