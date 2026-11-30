#!/usr/bin/env node
// DiscoveryAgent: read seeds -> geocode (OSM) -> hunt brochure PDFs (Bing) -> emit research JSON.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bingSearch, geocode } from './lib/search.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const seed = JSON.parse(await readFile(`${ROOT}/data/seeds/projects.seed.json`, 'utf8'));
const outDir = `${ROOT}/data/research`;
await mkdir(outDir, { recursive: true });

function looksLikePdf(url) { return /\.pdf(\?|#|$)/i.test(url); }

async function huntBrochure(name, area) {
  const queries = [
    `"${name}" brochure pdf`,
    `"${name}" ${area} pdf`,
    `${name} ${area} brochure download`,
  ];
  const found = [];
  for (const q of queries) {
    try {
      const results = await bingSearch(q, 8);
      for (const r of results) {
        const hay = `${r.link} ${r.title} ${r.description}`.toLowerCase();
        const isPdf = looksLikePdf(r.link);
        const mentionsBrochure = /brochure|factsheet|fact sheet|leaflet|price list|unit plan/.test(hay);
        if (isPdf || mentionsBrochure) found.push({ ...r, isPdf, query: q });
      }
    } catch (e) { /* record nothing, keep going */ }
  }
  // de-dup by link
  const seen = new Set();
  return found.filter((f) => (seen.has(f.link) ? false : (seen.add(f.link), true)));
}

const projects = [];
for (const p of seed.projects) {
  const rec = { ...p, discoveredAt: new Date().toISOString(), geocoding: null, brochureCandidates: [] };

  // Geocode: try project+area, then fall back to area alone. Record precision honestly.
  let geo = [];
  try { geo = await geocode(`${p.name}, ${p.area}, India`); } catch {}
  let precision = 'project';
  if (!geo.length) { try { geo = await geocode(`${p.area}, India`); precision = 'area'; } catch {} }
  if (geo.length) rec.geocoding = { precision, best: geo[0], alternatives: geo.slice(1) };
  else rec.geocoding = { precision: 'none', best: null };

  try { rec.brochureCandidates = await huntBrochure(p.name, p.area); } catch {}
  projects.push(rec);
  console.error(`[discover] ${p.name}: geo=${rec.geocoding.precision} brochures=${rec.brochureCandidates.length}`);
}

const out = { generatedAt: new Date().toISOString(), region: seed.region, projects };
await writeFile(`${outDir}/discovery.json`, JSON.stringify(out, null, 2));
console.error(`[discover] wrote ${outDir}/discovery.json`);
