/* ============================================================
   Router Module — RAPTOR algorithm for public transport
   ============================================================ */

import { findNearestStops, distance, MODE_SPEED } from './transport.js';

const WALK_SPEED = 75; // m/min
const MAX_TRANSFERS = 3;
const MAX_VARIANTS = 15;
const WALK_THRESHOLD = 2500; // max walk to/from stop

export async function findVariants(fromCoord, toCoord, stops, lines, stopNeighbors, activeModes) {
  // Find nearest stops to from/to
  const fromStops = findNearestStops(fromCoord, stops, 1000, 6);
  const toStops = findNearestStops(toCoord, stops, 1000, 6);
  const toStopSet = new Map(toStops.map(s => [s.index, s.dist]));

  // RAPTOR
  let prevLabels = new Map();
  fromStops.forEach(s => {
    prevLabels.set(s.index, { time: s.dist / WALK_SPEED, walk: s.dist, parent: null, ride: null });
  });

  let bestArrival = null;
  let bestLabel = null;

  for (let round = 1; round <= MAX_TRANSFERS + 1; round++) {
    const currLabels = new Map(prevLabels);
    const changed = [];

    for (const line of lines) {
      if (!activeModes[line.mode]) continue;

      let boarding = null; // { stopIdx, boardTime, label }

      for (let i = 0; i < line.stops.length; i++) {
        const stopIdx = line.stops[i];

        // Alight: if we're on a vehicle, can get off here
        if (boarding) {
          const arrivalTime = boarding.boardTime + line.times[i] - line.times[boarding.stopIdx];
          const existing = currLabels.get(stopIdx);
          if (!existing || arrivalTime < existing.time - 0.01) {
            currLabels.set(stopIdx, {
              time: arrivalTime,
              walk: 0,
              parent: boarding.label,
              ride: { line: line.key, fromIdx: boarding.stopIdx, toIdx: i }
            });
            changed.push(stopIdx);
          }
        }

        // Board: if we have a label at this stop
        const label = prevLabels.get(stopIdx);
        if (label) {
          const boardTime = label.time + line.interval / 2; // wait half interval
          if (!boarding || boardTime < boarding.boardTime + line.times[i] - line.times[boarding.stopIdx]) {
            boarding = { stopIdx: i, boardTime, label };
          }
        }
      }
    }

    // Walking transfers
    changed.forEach(stopIdx => {
      const label = currLabels.get(stopIdx);
      if (!label || label.ride) return; // only propagate walk from non-ride states
      for (const [nIdx, dist] of stopNeighbors[stopIdx]) {
        const arrival = label.time + dist / WALK_SPEED;
        const existing = currLabels.get(nIdx);
        if (!existing || arrival < existing.time - 0.01) {
          currLabels.set(nIdx, { time: arrival, walk: dist, parent: label, ride: null });
        }
      }
    });

    // Check if reached destination
    for (const [stopIdx, walkDist] of toStopSet) {
      const label = currLabels.get(stopIdx);
      if (label) {
        const totalTime = label.time + walkDist / WALK_SPEED;
        if (!bestArrival || totalTime < bestArrival - 0.01) {
          bestArrival = totalTime;
          bestLabel = { ...label, finalWalk: walkDist, destStop: stopIdx };
        }
      }
    }

    prevLabels = currLabels;
    if (round > 1 && changed.length === 0) break; // converged
  }

  if (!bestLabel) return [];

  // Reconstruct path
  const path = [];
  let curr = bestLabel;
  while (curr) {
    path.unshift(curr);
    curr = curr.parent;
  }

  // Build segments
  const segments = [];
  let walkStart = path[0]?.walk || 0;

  path.forEach((p, i) => {
    if (p.ride) {
      segments.push({ type: 'ride', ...p.ride });
    } else if (p.walk && i > 0) {
      segments.push({ type: 'walk', dist: p.walk });
    }
  });

  const walkEnd = bestLabel.finalWalk || 0;

  // Generate variants by banning lines
  const variants = new Map();
  const queue = [new Set()];

  while (queue.length && variants.size < MAX_VARIANTS) {
    const banned = queue.shift();
    const key = [...banned].sort().join(',');
    if (variants.has(key)) continue;

    const variant = findSingleVariant(fromCoord, toCoord, stops, lines, stopNeighbors, activeModes, banned, fromStops, toStopSet);
    if (variant) {
      const sig = variant.rides.map(r => `${r.line}:${r.from}-${r.to}`).join('>');
      if (!variants.has(sig)) variants.set(sig, variant);
      variant.rides.forEach(r => {
        const nb = new Set(banned);
        nb.add(r.line);
        queue.push(nb);
      });
    }
  }

  const all = [...variants.values()];
  if (!all.length) return [];

  const bestTime = Math.min(...all.map(v => v.totalTime));
  return all
    .filter(v => v.totalTime <= bestTime + 60) // within 1 hour of best
    .sort((a, b) => Math.abs(a.totalTime - b.totalTime) < 2 ? a.transfers - b.transfers : a.totalTime - b.totalTime)
    .slice(0, 5);
}

function findSingleVariant(fromCoord, toCoord, stops, lines, stopNeighbors, activeModes, banned, fromStops, toStopSet) {
  let prevLabels = new Map();
  fromStops.forEach(s => prevLabels.set(s.index, { time: s.dist / WALK_SPEED, walk: s.dist, parent: null, ride: null }));

  let best = null;

  for (let round = 1; round <= MAX_TRANSFERS + 1; round++) {
    const currLabels = new Map(prevLabels);
    const changed = [];

    for (const line of lines) {
      if (!activeModes[line.mode] || banned.has(line.key)) continue;

      let boarding = null;
      for (let i = 0; i < line.stops.length; i++) {
        const stopIdx = line.stops[i];

        if (boarding) {
          const arrival = boarding.boardTime + line.times[i] - line.times[boarding.stopIdx];
          const existing = currLabels.get(stopIdx);
          if (!existing || arrival < existing.time - 0.01) {
            currLabels.set(stopIdx, { time: arrival, walk: 0, parent: boarding.label, ride: { line: line.key, fromIdx: boarding.stopIdx, toIdx: i } });
            changed.push(stopIdx);
          }
        }

        const label = prevLabels.get(stopIdx);
        if (label) {
          const boardTime = label.time + line.interval / 2;
          if (!boarding || boardTime < boarding.boardTime + line.times[i] - line.times[boarding.stopIdx]) {
            boarding = { stopIdx: i, boardTime, label };
          }
        }
      }
    }

    changed.forEach(stopIdx => {
      const label = currLabels.get(stopIdx);
      if (!label || label.ride) return;
      for (const [nIdx, dist] of stopNeighbors[stopIdx]) {
        const arrival = label.time + dist / WALK_SPEED;
        const existing = currLabels.get(nIdx);
        if (!existing || arrival < existing.time - 0.01) {
          currLabels.set(nIdx, { time: arrival, walk: dist, parent: label, ride: null });
        }
      }
    });

    for (const [stopIdx, walkDist] of toStopSet) {
      const label = currLabels.get(stopIdx);
      if (label) {
        const total = label.time + walkDist / WALK_SPEED;
        if (!best || total < best.time - 0.01) {
          best = { ...label, time: total, finalWalk: walkDist, destStop: stopIdx };
        }
      }
    }

    prevLabels = currLabels;
  }

  if (!best) return null;

  // Reconstruct
  const path = [];
  let curr = best;
  while (curr) { path.unshift(curr); curr = curr.parent; }

  const rides = [];
  let walkStart = path[0]?.walk || 0;
  let transfers = 0;

  path.forEach(p => {
    if (p.ride) {
      rides.push(p.ride);
      transfers++;
    }
  });

  return {
    totalTime: best.time,
    transfers: Math.max(0, transfers - 1),
    rides,
    walkStart,
    walkEnd: best.finalWalk,
    steps: buildSteps(path, rides)
  };
}

function buildSteps(path, rides) {
  const steps = [];
  if (path[0]?.walk) steps.push({ walk: path[0].walk });

  rides.forEach((ride, i) => {
    if (i > 0) {
      // find walk between rides
      const idx = path.findIndex(p => p.ride && p.ride.line === ride.line && p.ride.fromIdx === ride.fromIdx);
      if (idx > 0 && path[idx - 1].walk) steps.push({ walk: path[idx - 1].walk });
    }
    steps.push({ line: ride.line, fromIdx: ride.fromIdx, toIdx: ride.toIdx });
  });

  if (path[path.length - 1]?.finalWalk) steps.push({ walk: path[path.length - 1].finalWalk });

  return steps;
}

// ============================================================
// Formatting helpers
// ============================================================

export function formatDuration(minutes) {
  const m = Math.round(minutes);
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} ч ${rem} мин` : `${h} ч`;
}

export function formatTime(minutesFromNow, baseTime = null) {
  const base = baseTime ? parseTime(baseTime) : Date.now();
  const target = base + Math.round(minutesFromNow) * 60000;
  const d = new Date(target);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function parseTime(str) {
  const [h, m] = str.split(':').map(Number);
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export function pluralize(n, one, few, many) {
  n = Math.abs(n) % 100;
  if (n >= 11 && n <= 19) return `${n} ${many}`;
  n = n % 10;
  if (n === 1) return `${n} ${one}`;
  if (n >= 2 && n <= 4) return `${n} ${few}`;
  return `${n} ${many}`;
}