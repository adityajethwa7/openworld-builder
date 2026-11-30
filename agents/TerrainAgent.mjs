// TerrainAgent: build a heightfield + classify natural areas. Real OSM natural features inform zones;
// fine-grained DEM elevation is not fetched (documented); site plateau + gentle noise.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

export function buildTerrain(origin, extent = 800, resolution = 64, siteRadius = 120) {
  const size = resolution;
  const heights = new Array(size * size).fill(0);
  const baseElevation = origin.heightM || 0;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = (i / (size - 1) - 0.5) * extent;
      const z = (j / (size - 1) - 0.5) * extent;
      const distFromCenter = Math.hypot(x, z);
      // gentle hills away from flat site plateau
      const plateau = clamp(distFromCenter / siteRadius, 0, 1);
      const hills = (valueNoise(x / 180 + 10, z / 180 + 10) - 0.5) * 14 * plateau;
      const ripple = (valueNoise(x / 45, z / 45) - 0.5) * 1.5;
      heights[j * size + i] = baseElevation + hills + ripple;
    }
  }
  return { extent, resolution: size, origin, baseElevation, heights, coordinateSystem: 'local-ENU-meters', crs: 'EPSG:4326->local', honesty: 'Synthetic smooth heightfield; real OSM natural features placed on top. Not a measured DEM.' };
}

export function classifyNatural(territory) {
  const zones = [];
  const mapTag = (t) => {
    if (t.water || t.waterway || t.natural === 'water' || t.landuse === 'reservoir') return 'water';
    if (t.natural === 'tree' || t.natural === 'tree_row' || t.natural === 'wood' || t.landuse === 'forest') return 'forest';
    if (t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'nature_reserve' || t.landuse === 'grass' || t.landuse === 'meadow' || t.natural === 'grassland') return 'park';
    if (t.landuse === 'farmland' || t.landuse === 'orchard' || t.landuse === 'vineyard') return 'farmland';
    if (t.natural === 'wetland') return 'wetland';
    if (t.natural === 'sand' || t.natural === 'beach') return 'sand';
    if (t.natural === 'rock' || t.natural === 'bare_rock') return 'rock';
    return 'green';
  };
  for (const n of territory.natural || []) {
    const type = mapTag(n.tags || {});
    const geom = (n.geometry || []).map((g) => g.local).filter(Boolean);
    if (!geom.length) continue;
    zones.push({ type, tags: n.tags, polygon: geom, source: 'OpenStreetMap' });
  }
  return zones;
}

export async function run(ctx, origin, territory) {
  return { terrain: buildTerrain(origin, ctx.extent ?? 800, ctx.resolution ?? 64, ctx.siteRadius ?? 120), naturalZones: classifyNatural(territory) };
}
