// BuildingAgent: produce 3D building descriptors (massing, floors, heights, tenements/bungalows, units).
// Real OSM buildings are added as "existing context". Project blocks are generated + honest.
const FLOOR_H = 3.0;

export function buildProject(site, kinds, layout, extraction) {
  const project = { blocks: [], bungalows: [], source: 'generated-massing', honesty: 'Illustrative massing; not surveyed. Unit mix/areas indicative unless extracted from an official brochure.' };

  const floors = pickFloors(extraction);
  const wantsTenements = kinds.includes('tenements') || kinds.includes('towers') || kinds.includes('township') || !kinds.length;
  const size = layout.siteSize;

  if (wantsTenements) {
    const cols = 2, rows = 2;
    let bi = 0;
    const cellW = 46, cellD = 46;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = -size / 2 + 28 + c * (cellW + 26);
        const cz = -size / 2 + 28 + r * (cellD + 26);
        if (cx > -34 && cx < 34 && cz > -34 && cz < 34) continue; // keep central garden clear
        const f = floors + ((r + c) % 3) - 1;
        const floorsN = Math.max(3, f);
        const block = {
          id: `block-${++bi}`,
          name: `${site.name} Block ${String.fromCharCode(64 + bi)}`,
          kind: 'tenement-tower',
          center: { x: cx, z: cz },
          footprint: { w: cellW, d: cellD },
          floors: floorsN,
          floorHeight: FLOOR_H,
          heightM: round(floorsN * FLOOR_H, 1),
          unitsPerFloor: 4,
          totalUnits: floorsN * 4,
          facade: facadeFor(bi),
          roof: 'flat-parapet',
          unitMix: unitMix(extraction),
        };
        project.blocks.push(block);
      }
    }
  }

  // bungalows from layout plots
  for (const plot of layout.plots || []) {
    const c = centroid(plot.polygon);
    project.bungalows.push({
      id: plot.id, kind: 'bungalow', center: c, footprint: { w: 12, d: 11 }, floors: 2, floorHeight: FLOOR_H,
      heightM: round(2 * FLOOR_H, 1), garden: true, roof: 'pitched', facade: 'plaster', plotPolygon: plot.polygon,
    });
  }
  return project;
}

export function osmContextBuildings(territory, limit = 400) {
  const out = [];
  for (const b of (territory.buildings || []).slice(0, limit)) {
    const geom = (b.geometry || []).map((g) => g.local).filter(Boolean);
    if (geom.length < 3) continue;
    const levels = parseInt(b.tags?.['building:levels'] || '', 10);
    const heightTag = parseFloat(b.tags?.height || '');
    const floors = Number.isFinite(levels) ? levels : (Number.isFinite(heightTag) ? Math.max(1, Math.round(heightTag / FLOOR_H)) : guessFloors(b.tags?.building));
    const c = centroid(geom);
    out.push({
      id: `osm-${b.id}`, name: b.tags?.name || null, kind: 'existing-osm',
      polygon: geom, center: c, floors, floorHeight: FLOOR_H, heightM: round(floors * FLOOR_H, 1),
      buildingType: b.tags?.building || 'yes', source: 'OpenStreetMap', tags: b.tags,
    });
  }
  return out;
}

function guessFloors(type) {
  if (type === 'apartments' || type === 'commercial') return 4;
  if (type === 'house' || type === 'bungalow' || type === 'detached') return 2;
  return 2;
}
function pickFloors(extraction) { const f = extraction?.numbers?.floors; if (f && f.length) return Math.max(3, Math.min(60, f[0])); return 12; }
function facadeFor(i) { return ['glass', 'concrete', 'brick', 'stone', 'composite'][i % 5]; }
function unitMix(extraction) {
  const t = extraction?.unitTypes?.filter((u) => /BHK/.test(u));
  if (t && t.length) return t;
  return ['2 BHK', '3 BHK', '3 BHK', '4 BHK'];
}
function centroid(poly) { let x = 0, z = 0; for (const p of poly) { x += p.x; z += p.z; } return { x: x / poly.length, z: z / poly.length }; }
function round(v, d = 1) { const k = 10 ** d; return Math.round(v * k) / k; }
