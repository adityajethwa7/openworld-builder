#!/usr/bin/env node
// Orchestrator: runs the multi-agent pipeline per site, in dependency order.
//   Discovery -> Geo(+Territory) -> Brochure -> Extraction -> Terrain/Layout -> Building -> Amenities -> Atmosphere -> Render
import { readFile, readdir, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as GeoAgent from './GeoAgent.mjs';
import * as BrochureAgent from './BrochureAgent.mjs';
import * as ExtractionAgent from './ExtractionAgent.mjs';
import * as TerrainAgent from './TerrainAgent.mjs';
import * as LayoutAgent from './LayoutAgent.mjs';
import * as BuildingAgent from './BuildingAgent.mjs';
import * as AmenitiesAgent from './AmenitiesAgent.mjs';
import * as AtmosphereAgent from './AtmosphereAgent.mjs';
import * as RenderAgent from './RenderAgent.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sitesDir = `${ROOT}/data/sites`;
const only = process.argv[2];

const files = (await readdir(sitesDir)).filter((f) => f.endsWith('.json') && (!only || f === `${only}.json` || f === only));
if (!files.length) { console.error('No sites found', only || ''); process.exit(1); }

for (const f of files) {
  const site = JSON.parse(await readFile(`${sitesDir}/${f}`, 'utf8'));
  const id = site.id;
  console.error(`\n=== ${site.name} (${id}) ===`);
  const outDir = `${ROOT}/data/worlds/${id}`;
  const ctx = { radiusM: 700, extent: 900, resolution: 72, siteRadius: 120 };

  // Geo + territory (with on-disk cache to survive Overpass flakiness)
  const geoCacheDir = `${ROOT}/data/geo`; await mkdir(geoCacheDir, { recursive: true });
  const cacheFile = `${geoCacheDir}/${id}.json`;
  let { origin, territory } = await GeoAgent.run(ctx, site);
  if (territory.counts.buildings + territory.counts.roads + territory.counts.natural === 0) {
    try { const cached = JSON.parse(await readFile(cacheFile, 'utf8')); if (cached.territory) { territory = cached.territory; origin = cached.origin || origin; console.error('[geo] reused cached territory'); } } catch {}
  } else {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(cacheFile, JSON.stringify({ origin, territory }, null, 2));
  }
  console.error(`[geo] ${origin.lat.toFixed(5)},${origin.lon.toFixed(5)} precision=${origin.precision} ` +
    `buildings=${territory.counts.buildings} roads=${territory.counts.roads} natural=${territory.counts.natural}`);

  // Brochure + extraction
  const brochureDir = `${ROOT}/data/brochures/${id}`;
  await mkdir(brochureDir, { recursive: true });
  const brochure = await BrochureAgent.run(ctx, site, brochureDir);
  // allow user-dropped PDFs in data/brochures/<id>/ or public/brochures/<id>/
  const extraPdfs = await collectPdfs(brochureDir).catch(() => []);
  const publicPdfs = await collectPdfs(`${ROOT}/public/brochures/${id}`).catch(() => []);
  ctx.extraPdfs = [...extraPdfs, ...publicPdfs];
  const extraction = await ExtractionAgent.run(ctx, site, brochure);
  console.error(`[brochure] ${brochure.status}; extraction hasOfficial=${extraction.hasOfficialBrochure} amenities=${extraction.amenities.length}`);

  // Terrain + natural + layout + buildings + amenities + atmosphere
  const { terrain, naturalZones } = await TerrainAgent.run(ctx, origin, territory);
  const kinds = site.kind || [];
  const layout = LayoutAgent.buildLayout(site, kinds);
  const project = BuildingAgent.buildProject(site, kinds, layout, extraction);
  const existingContext = BuildingAgent.osmContextBuildings(territory);
  const amenities = AmenitiesAgent.buildAmenities(site, kinds, extraction, territory);
  const atmosphere = await AtmosphereAgent.run(ctx, naturalZones);
  console.error(`[world] blocks=${project.blocks.length} bungalows=${project.bungalows.length} existing=${existingContext.length} amenities=${amenities.list.length}`);

  const world = await RenderAgent.run(ctx, { site, origin, terrain, naturalZones, layout, project, existingContext, amenities, atmosphere, brochure, extraction, territoryMeta: { counts: territory.counts, attribution: territory.attribution, radiusM: territory.radiusM } }, outDir);
  console.error(`[render] wrote ${outDir}/world.json (+geojson, model.obj, generated brochure)`);
}

async function collectPdfs(dir) { return (await readdir(dir)).filter((f) => f.toLowerCase().endsWith('.pdf')).map((f) => `${dir}/${f}`); }
