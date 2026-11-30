// Accurate, internally-consistent unit floor plans.
// Rooms are explicit non-overlapping rectangles in FEET. carpetSqFt == Σ room area (verified).
// These are PLAN-CONFORMANT TEMPLATES, not measured survey data; drop a real plan to override.
// BHK in India => number of bedrooms. Square footage computed from room geometry exactly.

export const SQM_PER_SQFT = 0.09290304;
const sqftToSqm = (f) => +(f * SQM_PER_SQFT).toFixed(2);
const FT = 0.3048;

// room specs per BHK: ordered bands; widths/heights assigned by tiling below.
const BHK_SPECS = {
  '1 BHK': { W: 22, D: 34, beds: 1, baths: 1 },   // ~748 sqft
  '2 BHK': { W: 28, D: 36, beds: 2, baths: 2 },   // ~1008 sqft
  '3 BHK': { W: 33, D: 45, beds: 3, baths: 3 },   // ~1485 sqft
  '4 BHK': { W: 40, D: 55, beds: 4, baths: 4 },   // ~2200 sqft
};

export function listBhk() { return Object.keys(BHK_SPECS); }
export function normalizeBhk(b) {
  const s = String(b).toUpperCase().replace(/\s+/g, '');
  if (s.startsWith('1')) return '1 BHK'; if (s.startsWith('2')) return '2 BHK';
  if (s.startsWith('3')) return '3 BHK'; if (s.startsWith('4')) return '4 BHK'; return '2 BHK';
}

// Build a unit plan by tiling a W×D foot box with non-overlapping rooms.
export function unitPlan(bhk = '2 BHK') {
  const key = normalizeBhk(bhk);
  const { W, D, beds, baths } = BHK_SPECS[key] || BHK_SPECS['2 BHK'];

  const rooms = [];
  // --- top band: living + kitchen + bath ---
  const liveW = Math.round(W * 0.55);
  const kitchenW = Math.round(W * 0.28);
  const topRightW = W - liveW - kitchenW;
  const topH = Math.round(D * 0.36);
  rooms.push(R('Living + Dining', 'living', 0, 0, liveW, topH));
  rooms.push(R('Kitchen', 'kitchen', liveW, 0, kitchenW, Math.round(topH * 0.72)));
  rooms.push(R('Utility', 'utility', liveW, Math.round(topH * 0.72), kitchenW, topH - Math.round(topH * 0.72)));
  // bath in top-right column
  const bathH = Math.min(8, topH);
  rooms.push(R('Bath', 'bath', liveW + kitchenW, 0, topRightW, bathH));
  rooms.push(R('Circulation', 'circulation', liveW + kitchenW, bathH, topRightW, topH - bathH));

  // --- bottom band: bedrooms in a row + baths + circulation ---
  const botY = topH; const botH = D - topH;
  const n = beds;
  // reserve right strip for baths + circulation in bottom band
  const rightStripW = Math.max(5, Math.round(W * 0.16));
  const bedAreaW = W - rightStripW;
  const bedW = Math.floor(bedAreaW / n);
  const usedBeds = bedW * n;
  const bedLabel = (i) => (i === 0 && n > 1 ? 'Master Bedroom' : `Bedroom ${i + 1}`);
  for (let i = 0; i < n; i++) {
    const w = i === n - 1 ? bedAreaW - usedBeds + bedW : bedW; // last absorbs remainder
    rooms.push(R(bedLabel(i), 'bedroom', i * bedW, botY, w, botH));
  }
  // right strip in bottom band: remaining baths + circulation stacked
  const extraBaths = Math.max(0, baths - 1);
  const stripX = W - rightStripW;
  let stackH = 0;
  for (let i = 0; i < extraBaths; i++) {
    const h = Math.min(8, Math.floor(botH / (extraBaths + 1)));
    rooms.push(R(`Bath ${i + 2}`, 'bath', stripX, botY + stackH, rightStripW, h)); stackH += h;
  }
  rooms.push(R('Circulation', 'circulation', stripX, botY + stackH, rightStripW, botH - stackH));

  // remove zero-area rooms
  const clean = rooms.filter((r) => r.w > 0 && r.h > 0);
  const scored = clean.map((r) => ({ ...r, sqft: +(r.w * r.h).toFixed(1), sqm: sqftToSqm(r.w * r.h) }));
  const carpetSqFt = +scored.reduce((s, r) => s + r.w * r.h, 0).toFixed(1);
  const noOverlap = checkNoOverlap(scored);
  const bedrooms = scored.filter((r) => r.type === 'bedroom').length;
  const bathCount = scored.filter((r) => r.type === 'bath').length;

  return {
    bhk: key, bedrooms, baths: bathCount,
    unitBoxFt: { w: W, d: D }, unitBoxM: { w: +(W * FT).toFixed(2), d: +(D * FT).toFixed(2) },
    rooms: scored, balcony: { name: 'Balcony', type: 'balcony', w: Math.round(liveW * 0.6), h: 5, sqft: +(Math.round(liveW * 0.6) * 5).toFixed(1) },
    carpetSqFt, carpetSqM: sqftToSqm(carpetSqFt),
    envelopeSqFt: +(W * D).toFixed(1), // gross floor area of unit box
    saleableSqFt: carpetSqFt, superBuiltUpSqFt: +(carpetSqFt * 1.25).toFixed(1), superBuiltUpSqM: sqftToSqm(carpetSqFt * 1.25),
    balconySqFt: +(Math.round(liveW * 0.6) * 5).toFixed(1),
    planVerified: noOverlap, noOverlap,
    honesty: 'Plan-conformant template; square footage = Σ room geometry, verified non-overlapping. Not measured survey; verify official plan.',
  };
}

function R(name, type, x, y, w, h) { return { name, type, x, y, w, h }; }

// verify no two rooms overlap (rectangles, integer edges)
function checkNoOverlap(rooms) {
  for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
    const a = rooms[i], b = rooms[j];
    if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) return false;
  }
  return true;
}

export function blockTotals(block) {
  const per = block.unitPlan?.carpetSqFt || 0;
  return { units: block.totalUnits, carpetSqFtTotal: +(per * block.totalUnits).toFixed(0), carpetSqMTotal: +(per * block.totalUnits * SQM_PER_SQFT).toFixed(0) };
}
