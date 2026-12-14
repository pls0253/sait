/* ============================================================
   Map Module — Leaflet setup & drawing
   ============================================================ */

import L from 'leaflet';

// Fix Leaflet marker icons
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png'
});

const YAR_CENTER = [57.6261, 39.8845];
const YAR_ZOOM = 12;

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const MODE_COLORS = {
  bus: '#2e8f55',
  trolleybus: '#2b6fd6',
  tram: '#cf4343'
};

export function initMap(container) {
  const map = L.map(container, {
    center: YAR_CENTER,
    zoom: YAR_ZOOM,
    zoomControl: true,
    attributionControl: true,
    preferCanvas: true
  });

  L.tileLayer(TILE_URL, {
    maxZoom: 19,
    attribution: TILE_ATTR,
    crossOrigin: ''
  }).addTo(map);

  const layers = L.layerGroup().addTo(map);

  // Custom zoom control position
  map.zoomControl.setPosition('bottomright');

  return { map, layers };
}

export function clearMap(layers) {
  layers.clearLayers();
}

export function setMarkers(map, markers, coords) {
  // Remove old
  if (markers.from) { map.removeLayer(markers.from); markers.from = null; }
  if (markers.to) { map.removeLayer(markers.to); markers.to = null; }

  // Add new
  if (coords.from) {
    markers.from = L.marker(coords.from, { icon: createLetterIcon('A', '#0d5c75') })
      .addTo(map)
      .bindTooltip('Откуда', { permanent: true, direction: 'top', offset: [0, -12] });
  }
  if (coords.to) {
    markers.to = L.marker(coords.to, { icon: createLetterIcon('Б', '#c8402f') })
      .addTo(map)
      .bindTooltip('Куда', { permanent: true, direction: 'top', offset: [0, -12] });
  }
}

function createLetterIcon(letter, color) {
  return L.divIcon({
    className: 'custom-marker',
    html: `
      <div style="
        width: 36px; height: 36px;
        border-radius: 50% 50% 50% 0;
        background: ${color};
        transform: rotate(-45deg);
        display: flex; align-items: center; justify-content: center;
        box-shadow: 0 3px 10px rgba(0,0,0,0.3);
      ">
        <span style="
          transform: rotate(45deg);
          display: block;
          color: white;
          font-weight: 700;
          font-size: 14px;
          font-family: system-ui, sans-serif;
          line-height: 1;
        ">${letter}</span>
      </div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36]
  });
}

export function drawRoute(map, layers, stops, lines, route, markers) {
  layers.clearLayers();

  if (!route || !route.steps.length) return;

  const points = [];
  const walkColor = '#6b7b85';

  // Walk to first stop
  const firstRide = route.steps.find(s => s.line);
  if (firstRide) {
    const line = lines.find(l => l.key === firstRide.line);
    const stopCoord = stops[line.stops[firstRide.fromIdx]];
    if (stopCoord) {
      points.push(markers.from?.getLatLng() || [stops[0][0], stops[0][1]]);
      points.push([stopCoord[0], stopCoord[1]]);
      L.polyline(points, { color: walkColor, weight: 3, dashArray: '6,6', opacity: 0.8 }).addTo(layers);
      points.length = 0;
    }
  }

  // Transit segments
  route.steps.forEach(step => {
    if (step.walk) return; // handled separately

    if (step.line) {
      const line = lines.find(l => l.key === step.line);
      if (!line) return;

      const segmentStops = line.stops.slice(step.fromIdx, step.toIdx + 1);
      const coords = segmentStops.map(idx => stops[idx]).filter(Boolean);

      if (coords.length < 2) return;

      const color = MODE_COLORS[line.mode] || '#0d5c75';
      const latlngs = coords.map(c => [c[0], c[1]]);

      // Route line
      L.polyline(latlngs, {
        color,
        weight: 5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round'
      }).addTo(layers);

      // Stop markers
      coords.forEach((c, i) => {
        const isEnd = i === 0 || i === coords.length - 1;
        L.circleMarker([c[0], c[1]], {
          radius: isEnd ? 7 : 4,
          color,
          fillColor: isEnd ? '#fff' : color,
          fillOpacity: 1,
          weight: isEnd ? 3 : 2,
          opacity: 1
        }).addTo(layers).bindTooltip(c[2] || 'Остановка', {
          permanent: false,
          direction: 'top',
          offset: [0, -10]
        });
      });

      points.push(...latlngs);
    }
  });

  // Walk from last stop
  const lastRide = [...route.steps].reverse().find(s => s.line);
  if (lastRide) {
    const line = lines.find(l => l.key === lastRide.line);
    const stopCoord = stops[line.stops[lastRide.toIdx]];
    if (stopCoord && markers.to) {
      L.polyline([[stopCoord[0], stopCoord[1]], markers.to.getLatLng()], {
        color: walkColor, weight: 3, dashArray: '6,6', opacity: 0.8
      }).addTo(layers);
    }
  }

  // Fit bounds
  fitToPoints(map, points.concat(
    markers.from?.getLatLng() || [],
    markers.to?.getLatLng() || []
  ));
}

export function fitToPoints(map, points) {
  const valid = points.filter(p => p && Array.isArray(p) && p.length === 2);
  if (valid.length < 2) return;

  const bounds = L.latLngBounds(valid);
  map.fitBounds(bounds.pad(0.15), { animate: true, duration: 0.8 });
}