// GeoAgent: resolve precise coordinates + pull real OSM territory around the site.
import { getJson } from '../scripts/lib/http.mjs';
import { geocode } from '../scripts/lib/search.mjs';
import { lonLatToLocal } from './lib/geo.mjs';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const OVERPASS_MIRRORS = [OVERPASS, 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.openstreetmap.ru/api/interpreter'];

export async function resolveSite(site) {
  let best = null, precision = 'none';
  try {
    const g = await geocode(site.geoHint.query);
    if (g.length) { best = g[0]; precision = 'area'; }
  } catch {}
  if (!best) { best = { lat: site.geoHint.fallback.lat, lon: site.geoHint.fallback.lon, displayName: 'fallback' }; precision = 'fallback'; }
  return { lat: best.lat, lon: best.lon, heightM: site.siteGuess?.heightM ?? 12, precision, osmDisplayName: best.displayName || null, osmId: best.osmId ?? null };
}

function overpassQuery(lat, lon, radiusM) {
  const a = `(around:${radiusM},${lat},${lon})`;
  return `[out:json][timeout:60];
(
  way["building"]${a};
  way["highway"]${a};
  way["natural"]${a};
  way["landuse"]${a};
  way["leisure"]${a};
  way["water"]${a};
  way["waterway"]${a};
  way["amenity"]${a};
  node["natural"]${a};
  node["amenity"]${a};
  node["tourism"]${a};
);
out body;>;out skel qt;`;
}

const EMPTY = () => ({ buildings: [], roads: [], natural: [], amenitiesOsm: [], counts: { buildings: 0, roads: 0, natural: 0 } });

export async function fetchTerritory(origin, radiusM = 600) {
  const q = overpassQuery(origin.lat, origin.lon, radiusM);
  let json = null;
  let lastErr = null;
  const tries = [...OVERPASS_MIRRORS, ...OVERPASS_MIRRORS];
  for (let attempt = 0; attempt < tries.length; attempt++) {
    const url = `${tries[attempt]}?data=${encodeURIComponent(q)}`;
    try { json = await getJson(url, { timeout: 90000, headers: { 'User-Agent': 'openworld-builder/1.0' } }); break; }
    catch (e) { lastErr = e; await new Promise((r) => setTimeout(r, 2000 + 1500 * attempt)); }
  }
  if (!json) { console.error('[geo] Overpass unavailable, empty territory:', lastErr?.message); return { radiusM, origin, ...EMPTY(), attribution: 'OpenStreetMap unavailable; synthetic terrain only.', osmError: lastErr?.message || null }; }

  const nodes = new Map();
  const ways = [];
  const points = [];
  for (const el of json.elements || []) {
    if (el.type === 'node') {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
      if (el.tags && (el.tags.natural || el.tags.amenity || el.tags.tourism)) {
        points.push({ id: el.id, tags: el.tags, local: lonLatToLocal(el.lon, el.lat, origin), lat: el.lat, lon: el.lon });
      }
    }
  }
  for (const el of json.elements || []) {
    if (el.type !== 'way') continue;
    const geom = (el.nodes || []).map((id) => nodes.get(id)).filter(Boolean).map((n) => ({ lat: n.lat, lon: n.lon, local: lonLatToLocal(n.lon, n.lat, origin) }));
    if (!geom.length) continue;
    ways.push({ id: el.id, tags: el.tags || {}, geometry: geom });
  }

  const pick = (pred) => ways.filter(pred);
  return {
    radiusM,
    origin,
    buildings: pick((w) => !!w.tags.building),
    roads: pick((w) => !!w.tags.highway),
    natural: pick((w) => w.tags.natural || w.tags.landuse || w.tags.leisure || w.tags.water || w.tags.waterway).concat(
      points.filter((p) => p.tags.natural).map((p) => ({ id: p.id, tags: p.tags, geometry: [{ lat: p.lat, lon: p.lon, local: p.local }] }))
    ),
    amenitiesOsm: pick((w) => !!w.tags.amenity).map(simplifyCentroid).concat(points.filter((p) => p.tags.amenity).map((p) => ({ id: p.id, tags: p.tags, local: p.local }))),
    counts: {
      buildings: ways.filter((w) => !!w.tags.building).length,
      roads: ways.filter((w) => !!w.tags.highway).length,
      natural: ways.filter((w) => w.tags.natural || w.tags.landuse || w.tags.leisure || w.tags.water || w.tags.waterway).length,
    },
    attribution: '© OpenStreetMap contributors, ODbL 1.0. https://www.openstreetmap.org/copyright',
  };
}

function simplifyCentroid(w) {
  const c = centroid(w.geometry);
  return { id: w.id, tags: w.tags, local: c };
}

export function centroid(geom) {
  if (!geom.length) return { x: 0, z: 0 };
  let x = 0, z = 0;
  for (const p of geom) { x += p.local?.x ?? 0; z += p.local?.z ?? 0; }
  return { x: x / geom.length, z: z / geom.length };
}

export async function run(ctx, site) {
  const origin = await resolveSite(site);
  const territory = await fetchTerritory(origin, ctx.radiusM ?? 600);
  return { origin, territory };
}
