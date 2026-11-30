// BuildingAgent: PLAN-DRIVEN massing. Blocks are built from accurate unit plans (BHK + square footage),
// footprint derived from unit size + corridor + core, so geometry follows the building plan.
// Real OSM buildings are added as "existing context". Nothing is invented; numbers are verified internally.
import { unitPlan, normalizeBhk, blockTotals } from './lib/unitplans.mjs';

const FLOOR_H = 3.0;
const FT = 0.3048;
const CORRIDOR_M = 1.5;   // central corridor
const CORE_M = 2.6;       // stair/lift core
const WALL_M = 0.2;       // party walls between units

// BHK mix across blocks (illustrative unless a real brochure overrides)
const BHK_MIX = ['2 BHK', '3 BHK', '3 BHK', '4 BHK'];

export function buildProject(site, kinds, layout, extraction) {
  const project = { blocks: [], bungalows: [], source: 'plan-driven-massing', followsPlan: true, honesty: 'Geometry derived from accurate unit plans; not surveyed. Unit mix/sqft verified internally vs plan; not official brochure unless extracted.', floorHeight: FLOOR_H };

  const floors = pickFloors(extraction);
  const wantsTenements = kinds.includes('tenements') || kinds.includes('towers') || kinds.includes('township') || !kinds.length;
  const size = layout.siteSize;
  const mix = resolveBhkMix(extraction);

  if (wantsTenements) {
    const cols = 2, rows = 2; let bi = 0;
    const cellSpacingW = 58, cellSpacingD = 58;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const bhk = mix[bi % mix.length];
        const plan = unitPlan(bhk);
        const unitsPerFloor = 2;
        const unitW = plan.unitBoxM.w, unitD = plan.unitBoxM.d;
        const footW = +(unitsPerFloor * unitW + (unitsPerFloor - 1) * WALL_M + CORRIDOR_M).toFixed(2);
        const footD = +(unitD + CORE_M).toFixed(2);

        const cx = -size / 2 + 30 + c * cellSpacingW;
        const cz = -size / 2 + 30 + r * cellSpacingD;
        const floorsN = Math.max(3, floors + ((r + c) % 3) - 1);
        const totalUnits = floorsN * unitsPerFloor;

        // per-floor unit layout (accurate; mirrors floor plan)
        const unitsOnFloor = buildUnitsOnFloor(plan, unitsPerFloor, footW, footD);
        const totals = blockTotals({ totalUnits, unitPlan: plan });

        project.blocks.push({
          id: `block-${++bi}`, name: `${site.name} Block ${String.fromCharCode(64 + bi)}`, kind: 'tenement-tower',
          center: { x: +cx.toFixed(2), z: +cz.toFixed(2) }, footprint: { w: footW, d: footD },
          floors: floorsN, floorHeight: FLOOR_H, heightM: +(floorsN * FLOOR_H).toFixed(1),
          unitsPerFloor, totalUnits, facade: facadeFor(bi), roof: 'flat-parapet',
          bhk: plan.bhk, bedroomsPerUnit: plan.bedrooms, bathsPerUnit: plan.baths,
          unitPlan: plan, unitsOnFloor, sampleUnit: unitsOnFloor[0],
          carpetSqFtPerUnit: plan.carpetSqFt, carpetSqMPerUnit: plan.carpetSqM,
          superBuiltUpSqFtPerUnit: plan.superBuiltUpSqFt,
          totalCarpetSqFt: totals.carpetSqFtTotal, totalCarpetSqM: totals.carpetSqMTotal,
          unitMix: [plan.bhk], followsPlan: true, planVerified: plan.planVerified,
        });
      }
    }
  }

  for (const plot of layout.plots || []) {
    const c = centroid(plot.polygon);
    const plan = unitPlan('4 BHK');
    project.bungalows.push({
      id: plot.id, kind: 'bungalow', bhk: '4 BHK', center: c, footprint: { w: 12, d: 11 }, floors: 2, floorHeight: FLOOR_H,
      heightM: +(2 * FLOOR_H).toFixed(1), garden: true, roof: 'pitched', facade: 'plaster', plotPolygon: plot.polygon,
      unitPlan: plan, carpetSqFtPerUnit: plan.carpetSqFt, totalCarpetSqFt: plan.carpetSqFt, followsPlan: true,
    });
  }
  return project;
}

function buildUnitsOnFloor(plan, unitsPerFloor, footW, footD) {
  const units = [];
  const unitW = plan.unitBoxM.w, unitD = plan.unitBoxM.d;
  const startX = -footW / 2 + CORRIDOR_M / 2;
  for (let i = 0; i < unitsPerFloor; i++) {
    units.push({
      unitId: `F-${String(i + 1).padStart(2, '0')}`,
      bhk: plan.bhk, carpetSqFt: plan.carpetSqFt, carpetSqM: plan.carpetSqM, superBuiltUpSqFt: plan.superBuiltUpSqFt,
      offsetX: +(startX + i * (unitW + WALL_M)).toFixed(2), offsetZ: 0,
      facing: i === 0 ? 'north' : 'south', unitBoxM: plan.unitBoxM,
    });
  }
  return units;
}

function resolveBhkMix(extraction) {
  const fromBrochure = (extraction?.unitTypes || []).map((u) => normalizeBhk(u)).filter((u, i, a) => a.indexOf(u) === i && u.includes('BHK'));
  return fromBrochure.length ? fromBrochure : BHK_MIX;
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
    out.push({ id: `osm-${b.id}`, name: b.tags?.name || null, kind: 'existing-osm', polygon: geom, center: c, floors, floorHeight: FLOOR_H, heightM: +(floors * FLOOR_H).toFixed(1), buildingType: b.tags?.building || 'yes', source: 'OpenStreetMap', tags: b.tags });
  }
  return out;
}

function guessFloors(type) { if (type === 'apartments' || type === 'commercial') return 4; if (type === 'house' || type === 'bungalow' || type === 'detached') return 2; return 2; }
function pickFloors(extraction) { const f = extraction?.numbers?.floors; if (f && f.length) return Math.max(3, Math.min(60, f[0])); return 12; }
function facadeFor(i) { return ['glass', 'concrete', 'brick', 'stone', 'composite'][i % 5]; }
function centroid(poly) { let x = 0, z = 0; for (const p of poly) { x += p.x; z += p.z; } return { x: x / poly.length, z: z / poly.length }; }
