/* ============================================================
   Маршруты Ярославля — Main Application Module
   ============================================================ */

import './styles/main.css';
import L from 'leaflet';
import { initMap, drawRoute, clearMap, setMarkers, fitToPoints } from './map.js';
import { loadTransportData } from './transport.js';
import { geocode, searchStreets, findStops, stopExact } from './geocoder.js';
import { findVariants, formatDuration, formatTime, pluralize } from './router.js';
import { initSnow, stopSnow } from './snow.js';
import { initPWA, showInstallPrompt } from './pwa.js';

// ============================================================
// Constants & Config
// ============================================================

const YAR_BOUNDS = { minLat: 57.50, maxLat: 57.75, minLon: 39.70, maxLon: 40.05 };
const PLACES = [
  'Ярославль-Главный',
  'Красная площадь',
  'Площадь Волкова',
  'Богоявленская площадь',
  'Привокзальная площадь'
];

// ============================================================
// State
// ============================================================

let state = {
  stops: [],
  lines: [],
  stopIndex: new Map(),
  stopNeighbors: [],
  activeModes: { bus: true, trolleybus: true, tram: true },
  fromCoord: null,
  toCoord: null,
  fromName: '',
  toName: '',
  results: [],
  selectedIndex: 0,
  map: null,
  mapLayers: null,
  markers: { from: null, to: null },
  deferredPrompt: null
};

// ============================================================
// DOM Elements
// ============================================================

const els = {
  form: document.getElementById('routeForm'),
  from: document.getElementById('from'),
  to: document.getElementById('to'),
  swapBtn: document.getElementById('swapBtn'),
  streetQuery: document.getElementById('streetQuery'),
  streetSearchBtn: document.getElementById('streetSearchBtn'),
  suggestions: document.getElementById('suggestions'),
  modeChips: document.querySelectorAll('.mode-chip input'),
  timeInput: document.getElementById('departureTime'),
  findBtn: document.getElementById('findRouteBtn'),
  status: document.getElementById('status'),
  results: document.getElementById('results'),
  routesList: document.getElementById('routesList'),
  resultsCount: document.getElementById('resultsCount'),
  installBtn: document.getElementById('installBtn'),
  installDialog: document.getElementById('installDialog'),
  map: document.getElementById('map')
};

let activeField = 'from';
let suggestTimeout = null;
let streetResults = [];

// ============================================================
// Helpers
// ============================================================

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function setStatus(text, type = '') {
  els.status.textContent = text;
  els.status.className = 'status' + (type ? ` ${type}` : '');
}

function showSuggestions(html, hideChips = false) {
  els.suggestions.innerHTML = html;
  els.suggestions.hidden = false;
}

function hideSuggestions() {
  els.suggestions.hidden = true;
  els.suggestions.innerHTML = '';
}

function renderChips() {
  return PLACES.map(p => `<button type="button" class="chip-btn" data-place="${escapeHtml(p)}">${escapeHtml(p)}</button>`).join('');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function formatDistance(m) {
  return m < 1000 ? `${Math.round(m)} м` : `${(m / 1000).toFixed(1)} км`;
}

// ============================================================
// Geocoding & Suggestions
// ============================================================

async function handleInput(field) {
  activeField = field;
  const input = els[field];
  const value = input.value.trim();

  clearTimeout(suggestTimeout);
  suggestTimeout = setTimeout(async () => {
    if (value.length < 2) {
      showSuggestions(renderHint(field), true);
      return;
    }

    // Check exact stop match first
    const exact = stopExact(value);
    if (exact) {
      setPoint(field, exact.lat, exact.lon, `${exact.name} (остановка)`);
      return;
    }

    showSuggestions('<b>Помощник</b><p>Ищу…</p>');

    try {
      const results = await geocode(value);
      if (activeField !== field || input.value.trim() !== value) return;

      if (!results.length) {
        showSuggestions(`<b>Помощник</b><p>Не нашёл «${escapeHtml(value)}». Попробуйте без «ул.» и сокращений, например «Республиканская 3». Или нажмите на карту.</p>${renderChips()}`, false);
        return;
      }

      const hasNumber = /\d/.test(value);
      const title = hasNumber ? 'Это то, что вы ищете?' : 'Выберите улицу и добавьте номер дома:';
      showSuggestions(
        `<b>Помощник</b><p>${title}</p>` +
        results.map((r, i) => `
          <button type="button" class="suggestion-item" data-geo-index="${i}">
            ${escapeHtml(shortName(r))}
            ${r.area ? `<small>${escapeHtml(r.area)}</small>` : ''}
          </button>
        `).join(''),
        false
      );

      // Store for click handlers
      els.suggestions.dataset.geoResults = JSON.stringify(results);

    } catch (e) {
      showSuggestions('<b>Помощник</b><p>Подсказки временно недоступны. Введите адрес целиком и нажмите «Найти маршрут».</p>', true);
    }
  }, 250);
}

function renderHint(field) {
  const isFrom = field === 'from';
  return `<b>Помощник</b><p>${isFrom ? 'Откуда поедем? Введите улицу и дом, например «Свободы 46», или название остановки. Можно нажать на карту.' : 'Куда едем? Введите улицу и дом, название остановки или нажмите на карту.'}</p>${renderChips()}${isFrom && navigator.geolocation ? '<button type="button" class="chip-btn" data-geo="1">📍 Я здесь</button>' : ''}`;
}

function shortName(r) {
  const a = r.address || {};
  const st = a.road || a.pedestrian || a.square || r.name || '';
  return [st, a.house_number].filter(Boolean).join(', ') || (r.display_name || 'Точка на карте').split(',').slice(0, 2).join(', ');
}

function getArea(r) {
  const a = r.address || {};
  return a.suburb || a.city_district || a.neighbourhood || '';
}

async function handleStreetSearch() {
  const value = els.streetQuery.value.trim();
  if (value.length < 2) {
    showSuggestions('<b>Помощник</b><p>Введите название улицы, например «Свободы» или «Республиканская».</p>');
    return;
  }

  showSuggestions('<b>Помощник</b><p>Ищу улицы…</p>');

  try {
    const results = await searchStreets(value);
    streetResults = results;

    if (!results.length) {
      showSuggestions(`<b>Помощник</b><p>Улицу «${escapeHtml(value)}» не нашёл. Проверьте написание или введите часть названия.</p>`);
      return;
    }

    showSuggestions(
      `<b>Помощник</b><p>Нашёл улицы. Нажмите на название, чтобы показать на карте, или сразу задайте начало и конец:</p>` +
      results.map((r, i) => `
        <div class="sr">
          <button type="button" class="suggestion-item" data-street-show="${i}">${escapeHtml(r.name)}${r.area ? `<small>${escapeHtml(r.area)}</small>` : ''}</button>
          <button type="button" class="chip-btn" data-street-from="${i}">Откуда</button>
          <button type="button" class="chip-btn" data-street-to="${i}">Куда</button>
        </div>
      `).join('')
    );
  } catch (e) {
    showSuggestions('<b>Помощник</b><p>Поиск улиц временно недоступен. Проверьте интернет и повторите.</p>');
  }
}

function setPoint(field, lat, lon, name) {
  const input = els[field];
  input.value = name;
  input.dispatchEvent(new Event('input')); // trigger clear btn
  const coord = [lat, lon];

  if (field === 'from') {
    state.fromCoord = coord;
    state.fromName = name;
  } else {
    state.toCoord = coord;
    state.toName = name;
  }

  // Update map markers
  setMarkers(state.map, state.markers, { from: state.fromCoord, to: state.toCoord });

  hideSuggestions();

  const nextField = field === 'from' ? 'to' : 'findBtn';
  if (nextField === 'to') {
    activeField = 'to';
    els.to.focus();
  } else {
    els.findBtn.focus();
  }

  // Update status
  if (state.fromCoord && state.toCoord) {
    setStatus('Готово к поиску. Нажмите «Найти маршрут».', 'success');
    els.findBtn.disabled = false;
  }
}

async function handleMapClick(e) {
  const { lat, lng } = e.latlng;
  setStatus('Определяю адрес…', 'loading');
  try {
    const result = await geocode(`${lat},${lng}`, true);
    const name = result.length ? shortName(result[0]) : 'Точка на карте';
    setPoint(activeField, lat, lng, name);
  } catch (err) {
    setPoint(activeField, lat, lng, 'Точка на карте');
  }
}

async function handleGeoLocation() {
  if (!navigator.geolocation) return;
  setStatus('Определяю местоположение…', 'loading');
  navigator.geolocation.getCurrentPosition(
    pos => handleMapClick({ latlng: { lat: pos.coords.latitude, lng: pos.coords.longitude } }),
    () => setStatus('Не удалось определить местоположение. Введите адрес вручную.', 'error'),
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function swapPoints() {
  if (!state.fromCoord || !state.toCoord) return;

  [state.fromCoord, state.toCoord] = [state.toCoord, state.fromCoord];
  [state.fromName, state.toName] = [state.toName, state.fromName];
  els.from.value = state.fromName;
  els.to.value = state.toName;

  setMarkers(state.map, state.markers, { from: state.fromCoord, to: state.toCoord });
  els.from.dispatchEvent(new Event('input'));
  els.to.dispatchEvent(new Event('input'));
}

// ============================================================
// Route Finding
// ============================================================

async function findRoutes() {
  if (!state.fromCoord || !state.toCoord) return;

  els.findBtn.disabled = true;
  setStatus('Ищу маршрут…', 'loading');

  try {
    const variants = await findVariants(
      state.fromCoord,
      state.toCoord,
      state.stops,
      state.lines,
      state.stopNeighbors,
      state.activeModes
    );

    state.results = variants;
    state.selectedIndex = 0;

    if (!variants.length) {
      setStatus('Маршрутов не найдено. Попробуйте другие адреса или включите другой транспорт.', 'error');
      els.results.hidden = true;
      clearMap(state.mapLayers);
      return;
    }

    renderResults();
    drawRoute(state.map, state.mapLayers, state.stops, state.lines, variants[0], state.markers);
    setStatus('', 'success');
    els.results.hidden = false;

  } catch (e) {
    console.error(e);
    setStatus('Ошибка поиска маршрута. Попробуйте ещё раз.', 'error');
  } finally {
    els.findBtn.disabled = false;
  }
}

function renderResults() {
  const { results, selectedIndex, stops, lines } = state;
  els.resultsCount.textContent = `Найдено вариантов: ${results.length}`;

  els.routesList.innerHTML = results.map((r, i) => renderRouteCard(r, i, stops, lines)).join('');

  // Attach click handlers
  $$('.route-card', els.routesList).forEach(card => {
    card.addEventListener('click', () => selectRoute(+card.dataset.index));
    card.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectRoute(+card.dataset.index);
      }
    });
  });
}

function renderRouteCard(r, idx, stops, lines) {
  const rides = r.steps.filter(s => s.line);
  const chipsHtml = rides.map(s => {
    const line = lines.find(l => l.key === s.line);
    const mode = line?.mode || s.line?.split(':')[0] || 'bus';
    const modeInfo = MODE_STYLES[mode];
    return `<span class="mode-chip-small" style="background:${modeInfo.color}">
      <svg viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5">${modeInfo.icon}</svg>
      ${modeInfo.short} ${line?.ref || ''}
    </span>`;
  }).join(' › ');

  const stepsHtml = buildStepsHtml(r, stops, lines);

  return `
    <button class="route-card${idx === state.selectedIndex ? ' selected' : ''}" data-index="${idx}" role="listitem" aria-pressed="${idx === state.selectedIndex}">
      <div class="route-header">
        <span class="route-time">${Math.round(r.totalTime)} мин</span>
        <div class="route-meta">
          <span class="route-arrival">прибытие ${formatTime(r.totalTime)}</span>
          <span class="route-transfers">${r.transfers === 0 ? 'без пересадок' : pluralize(r.transfers, 'пересадка', 'пересадки', 'пересадок')}</span>
        </div>
      </div>
      <div class="route-chips">${chipsHtml}</div>
      <div class="route-details">${stepsHtml}</div>
    </button>
  `;
}

const MODE_STYLES = {
  bus: { color: '#2e8f55', short: 'Авт', icon: '<path d="M18 19h-2a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/>' },
  trolleybus: { color: '#2b6fd6', short: 'Тр', icon: '<path d="M18 19h-2a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2"/><path d="M2 19h20"/><path d="M9 19v-5"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/>' },
  tram: { color: '#cf4343', short: 'Трам', icon: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M3 13h18"/><circle cx="7" cy="19" r="2"/><circle cx="17" cy="19" r="2"/>' }
};

function buildStepsHtml(r, stops, lines) {
  const firstRide = r.steps.find(s => s.line);
  if (!firstRide) return '';

  const firstLine = lines.find(l => l.key === firstRide.line);
  const firstStopName = stops[firstLine.stops[firstRide.fromIdx]]?.[2] || 'Остановка';

  let html = `<li class="route-step"><b>Пешком ${formatDistance(r.walkStart)}</b> до остановки «${escapeHtml(firstStopName)}»</li>`;

  r.steps.forEach(step => {
    if (step.walk) {
      html += `<li class="route-step"><b>Пересадка пешком ${formatDistance(step.walk)}</b></li>`;
    } else if (step.line) {
      const line = lines.find(l => l.key === step.line);
      const fromStop = stops[line.stops[step.fromIdx]]?.[2] || 'Остановка';
      const toStop = stops[line.stops[step.toIdx]]?.[2] || 'Остановка';
      const duration = Math.round(line.times[step.toIdx] - line.times[step.fromIdx]);
      const wait = Math.round(line.interval / 2);
      const stopsCount = step.toIdx - step.fromIdx;
      html += `<li class="route-step"><b>${MODE_STYLES[line.mode].short} ${line.ref}</b>: «${escapeHtml(fromStop)}» → «${escapeHtml(toStop)}»
        <small>${pluralize(stopsCount, 'остановка', 'остановки', 'остановок')}, в пути ~${duration} мин, ожидание ~${wait} мин</small></li>`;
    }
  });

  const lastRide = [...r.steps].reverse().find(s => s.line);
  const lastLine = lines.find(l => l.key === lastRide?.line);
  const lastStopName = stops[lastLine?.stops[lastRide?.toIdx]]?.[2] || 'Остановка';
  html += `<li class="route-step"><b>Пешком ${formatDistance(r.walkEnd)}</b> до адреса</li>`;

  return `<ul class="route-steps">${html}</ul>`;
}

function selectRoute(idx) {
  state.selectedIndex = idx;
  $$('.route-card', els.routesList).forEach((card, i) => {
    card.classList.toggle('selected', i === idx);
    card.setAttribute('aria-pressed', i === idx);
  });
  drawRoute(state.map, state.mapLayers, state.stops, state.lines, state.results[idx], state.markers);
}

// ============================================================
// Event Listeners
// ============================================================

function initEventListeners() {
  // Form inputs
  els.from.addEventListener('focus', () => handleInput('from'));
  els.from.addEventListener('input', () => handleInput('from'));
  els.to.addEventListener('focus', () => handleInput('to'));
  els.to.addEventListener('input', () => handleInput('to'));

  // Clear buttons
  $$('.clear-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      const field = e.currentTarget.closest('.input-wrapper').dataset.field;
      els[field].value = '';
      els[field].dispatchEvent(new Event('input'));
      if (field === 'from') state.fromCoord = null; else state.toCoord = null;
      setMarkers(state.map, state.markers, { from: state.fromCoord, to: state.toCoord });
      els[field].focus();
    });
  });

  // Show clear btn on input
  [els.from, els.to].forEach(input => {
    input.addEventListener('input', () => {
      const wrapper = input.closest('.input-wrapper');
      wrapper.classList.toggle('has-value', input.value.length > 0);
    });
  });

  // Swap
  els.swapBtn.addEventListener('click', swapPoints);

  // Street search
  els.streetSearchBtn.addEventListener('click', handleStreetSearch);
  els.streetQuery.addEventListener('keydown', e => { if (e.key === 'Enter') handleStreetSearch(); });

  // Suggestions delegation
  els.suggestions.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;

    // Geo results
    if (btn.dataset.geoIndex !== undefined) {
      const results = JSON.parse(els.suggestions.dataset.geoResults || '[]');
      const r = results[+btn.dataset.geoIndex];
      if (r) setPoint(activeField, +r.lat, +r.lon, shortName(r));
      return;
    }

    // Place chips
    if (btn.dataset.place) {
      els[activeField].value = btn.dataset.place;
      handleInput(activeField);
      return;
    }

    // Geo location
    if (btn.dataset.geo) {
      handleGeoLocation();
      return;
    }

    // Street results
    if (btn.dataset.streetShow !== undefined) {
      const s = streetResults[+btn.dataset.streetShow];
      if (s && s.geojson) {
        clearMap(state.mapLayers);
        L.geoJSON(s.geojson, { style: { color: '#d6452b', weight: 5, opacity: 0.9 } }).addTo(state.mapLayers);
        try { state.map.fitBounds(L.geoJSON(s.geojson).getBounds().pad(0.2)); } catch { state.map.setView([+s.lat, +s.lon], 15); }
      }
      return;
    }

    if (btn.dataset.streetFrom !== undefined) {
      const s = streetResults[+btn.dataset.streetFrom];
      if (s) setPoint('from', +s.lat, +s.lon, s.name);
      return;
    }

    if (btn.dataset.streetTo !== undefined) {
      const s = streetResults[+btn.dataset.streetTo];
      if (s) setPoint('to', +s.lat, +s.lon, s.name);
      return;
    }
  });

  // Mode chips
  els.modeChips.forEach(input => {
    input.addEventListener('change', () => {
      state.activeModes[input.value] = input.checked;
      if (state.results.length) findRoutes();
    });
  });

  // Time input - set to now by default
  const now = new Date();
  els.timeInput.value = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Form submit
  els.form.addEventListener('submit', e => {
    e.preventDefault();
    findRoutes();
  });

  // Map click
  state.map.on('click', handleMapClick);

  // Install button
  els.installBtn.addEventListener('click', () => showInstallPrompt(els.installDialog));

  // Dialog close
  els.installDialog.querySelector('.dialog-close').addEventListener('click', () => els.installDialog.close());
  els.installDialog.addEventListener('click', e => { if (e.target === els.installDialog) els.installDialog.close(); });

  // Keyboard: Escape closes dialog
  document.addEventListener('keydown', e => { if (e.key === 'Escape') els.installDialog.close(); });
}

// ============================================================
// Initialization
// ============================================================

async function init() {
  // Init map
  const { map, layers } = initMap(els.map);
  state.map = map;
  state.mapLayers = layers;

  // Load transport data
  setStatus('Загружаю маршруты и остановки из OpenStreetMap…', 'loading');
  try {
    const data = await loadTransportData();
    state.stops = data.stops;
    state.lines = data.lines;
    state.stopIndex = data.stopIndex;
    state.stopNeighbors = data.stopNeighbors;
    setStatus(`Загружено: ${data.lines.length} маршрутов, ${data.stops.length} остановок. Введите адреса.`, 'success');
    els.findBtn.disabled = false;
  } catch (e) {
    console.error(e);
    setStatus('Не удалось загрузить данные транспорта. Откройте в обычном браузере и обновите страницу.', 'error');
  }

  // Init events
  initEventListeners();

  // Init snow
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    initSnow(document.getElementById('snow'));
  }

  // Init PWA
  initPWA(els.installBtn);
}

// Start
init();