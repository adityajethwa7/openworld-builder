// RenderAgent: compose final scene-graph world.json + GeoJSON + OBJ (CAD) + generated brochure.
import { mkdir, writeFile } from 'node:fs/promises';
import { localToLonLat } from './lib/geo.mjs';

export async function run(ctx, payload, outDir) {
  await mkdir(outDir, { recursive: true });
  const world = compose(payload);
  await writeFile(`${outDir}/world.json`, JSON.stringify(world, null, 2));
  await writeFile(`${outDir}/geojson.json`, JSON.stringify(toGeoJson(world), null, 2));
  await writeFile(`${outDir}/model.obj`, toObj(world));
  await writeFile(`${outDir}/brochure.generated.json`, JSON.stringify(generateBrochure(world), null, 2));
  await writeFile(`${outDir}/brochure.generated.html`, generateBrochureHtml(world));
  return world;
}

function compose(p) {
  return {
    schemaVersion: '1.0.0',
    generatedAt: new Date().toISOString(),
    site: p.site,
    geo: {
      origin: p.origin, crs: 'EPSG:4326', localCrs: 'local-ENU-meters',
      localUnits: 'meters', heightReference: 'meters above local origin (MSL-ish); not surveyed',
      lonLatToLocal: 'x=east, z=south(=-north), y=up', webMercatorCorrection: 'cos(origin.lat)',
      attribution: 'Territory © OpenStreetMap contributors, ODbL 1.0. Synthetic terrain + generated massing otherwise.',
    },
    terrain: p.terrain,
    naturalZones: p.naturalZones,
    layout: p.layout,
    project: p.project,
    existingContext: p.existingContext,
    amenities: p.amenities,
    atmosphere: p.atmosphere,
    brochure: p.brochure,
    extraction: p.extraction,
    territoryMeta: p.territoryMeta,
    cad: {
      obj: 'model.obj', gltf: 'app: Export glTF (GLTFExporter) or run Blender script blender/build_world.py',
      blenderScript: 'blender/build_world.py', note: 'Same scene rebuildable in Blender/CAD for photoreal rendering.',
    },
    honesty: [
      'Site name/developer may be recalled, not verified against an official brochure.',
      'Coordinate precision recorded in geo.origin.precision (project/area/fallback); exact parcel not measured.',
      'Terrain is synthetic; natural areas + context buildings are real OSM where available.',
      'Project massing + unit mix are illustrative unless extracted from a real brochure; see extraction.honesty.',
      'Weather/day-night are presets, not live meteorology.',
    ],
  };
}

function toGeoJson(world) {
  const o = world.geo.origin;
  const feats = [];
  const pt = (x, z) => { const ll = localToLonLat(x, z, o); return [ll.lon, ll.lat]; };
  const poly = (p) => { const ring = p.map((q) => pt(q.x, q.z)); if (ring.length) ring.push(ring[0]); return ring; };
  for (const b of world.project.blocks) {
    const hw = b.footprint.w / 2, hd = b.footprint.d / 2, c = b.center;
    feats.push(feat('project-block', b.name, poly([{ x: c.x - hw, z: c.z - hd }, { x: c.x + hw, z: c.z - hd }, { x: c.x + hw, z: c.z + hd }, { x: c.x - hw, z: c.z + hd }]), { heightM: b.heightM, floors: b.floors, units: b.totalUnits }));
  }
  for (const b of world.project.bungalows) feats.push(feat('bungalow', b.id, poly(b.plotPolygon || []), { heightM: b.heightM }));
  for (const z of world.naturalZones) if (z.polygon.length >= 3) feats.push(feat('natural', z.type, poly(z.polygon), { tags: z.tags }));
  for (const a of world.amenities.placements) feats.push({ type: 'Feature', properties: { kind: 'amenity', name: a.name, sources: a.sources }, geometry: { type: 'Point', coordinates: pt(a.x, a.z) } });
  return { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } }, features: feats };
}
function feat(kind, name, ring, props) { return { type: 'Feature', properties: { kind, name, ...props }, geometry: { type: 'Polygon', coordinates: [ring] } }; }

function toObj(world) {
  const lines = ['# OpenWorld Builder OBJ export', `# site ${world.site.name}`, 'o site'];
  let v = 1;
  const addBox = (cx, cz, base, w, d, h) => {
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y0 = base, y1 = base + h;
    const verts = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    for (const vv of verts) lines.push(`v ${fmt(vv[0])} ${fmt(vv[1])} ${fmt(vv[2])}`);
    const f = (a, b, c, dd) => lines.push(`f ${v + a} ${v + b} ${v + c} ${v + dd}`);
    f(0, 1, 2, 3); f(4, 7, 6, 5); f(0, 4, 5, 1); f(1, 5, 6, 2); f(2, 6, 7, 3); f(3, 7, 4, 0);
    v += 8;
  };
  const baseY = world.terrain.baseElevation || 0;
  for (const b of world.project.blocks) addBox(b.center.x, b.center.z, baseY, b.footprint.w, b.footprint.d, b.heightM);
  for (const b of world.project.bungalows) addBox(b.center.x, b.center.z, baseY, b.footprint.w, b.footprint.d, b.heightM);
  return lines.join('\n') + '\n';
}
function fmt(n) { return Number(n).toFixed(3); }

function generateBrochure(w) {
  return {
    title: `${w.site.name} — Generated Summary`,
    honesty: 'Generated from available data. NOT an official developer brochure. Verify everything.',
    site: w.site, kind: w.site.kind, geo: w.geo.origin,
    buildings: { blocks: w.project.blocks.length, bungalows: w.project.bungalows.length, totalUnitsApprox: w.project.blocks.reduce((s, b) => s + b.totalUnits, 0) + w.project.bungalows.length },
    unitMix: [...new Set(w.project.blocks.flatMap((b) => b.unitMix))],
    amenities: w.amenities.list.map((a) => a.name),
    officialBrochure: w.brochure.status,
    extractionSummary: w.extraction.honesty,
  };
}

function generateBrochureHtml(w) {
  const b = generateBrochure(w);
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  return `<!doctype html><meta charset="utf-8"><title>${esc(b.title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 20px;color:#111}h1{font-size:28px}.tag{background:#fff3cd;padding:8px 12px;border-radius:8px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.card{border:1px solid #ddd;border-radius:10px;padding:14px}li{margin:4px 0}</style>
<h1>${esc(b.title)}</h1><p class="tag">⚠️ ${esc(b.honesty)}</p>
<div class="grid">
<div class="card"><h3>Site</h3><p>${esc(b.site.name)}<br>${esc(b.site.developer || '')}<br>${esc(b.site.area || '')}<br>${esc(b.geo.lat)}, ${esc(b.geo.lon)} · ±${esc(b.geo.precision)}</p></div>
<div class="card"><h3>Massing</h3><p>${b.buildings.blocks} towers · ${b.buildings.bungalows} bungalows · ~${b.buildings.totalUnitsApprox} units (indicative)</p><p>Unit mix: ${esc(b.unitMix.join(', '))}</p></div>
</div>
<h3>Amenities</h3><ul>${b.amenities.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>
<h3>Brochure status</h3><p>Official PDF: <b>${esc(b.officialBrochure)}</b>. ${esc(b.extractionSummary)}</p>`;
}
