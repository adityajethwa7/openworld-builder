// LayoutAgent: site plotting. Exact parcel boundary is not known from public data,
// so a clean generated layout is produced on top of real territory (honest).
const rand = (seed) => { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; }; };

export function buildLayout(site, kinds) {
  const r = rand(hashId(site.id));
  const siteSize = 160; // meters (generated footprint, not measured)
  const roads = [
    { name: `${site.name} Ring Road`, width: 14, points: closeRing(rect(-siteSize / 2, -siteSize / 2, siteSize, siteSize)) },
    { name: 'Central Avenue', width: 10, points: [{ x: -siteSize / 2, z: 0 }, { x: siteSize / 2, z: 0 }] },
    { name: 'Park Avenue', width: 8, points: [{ x: 0, z: -siteSize / 2 }, { x: 0, z: siteSize / 2 }] },
    { name: 'Entrance Link', width: 12, points: [{ x: 0, z: siteSize / 2 + 60 }, { x: 0, z: siteSize / 2 }] },
  ];
  const openSpaces = [
    { name: 'Central Garden', type: 'park', polygon: rect(-30, -30, 60, 60) },
    { name: 'Entry Plaza', type: 'plaza', polygon: rect(-18, siteSize / 2 - 18, 36, 24) },
    { name: `${site.name} Clubhouse Lawn`, type: 'lawn', polygon: rect(-55, 30, 50, 34) },
  ];
  const hasBungalows = kinds.includes('bungalows') || kinds.includes('villas') || kinds.includes('plots');
  const plots = [];
  if (hasBungalows) {
    // bungalow strip on south-east quadrant
    let i = 0;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        plots.push({ id: `plot-${i + 1}`, polygon: rect(45 + col * 22, 20 + row * 22, 18, 18), kind: 'bungalow', jitter: r() });
        i++;
      }
    }
  }
  return { siteSize, roads, openSpaces, plots, honesty: 'Generated plotting; exact parcel boundary not measured from public data.' };
}

function rect(x, z, w, h) { return [{ x, z }, { x: x + w, z }, { x: x + w, z: z + h }, { x, z: z + h }]; }
function closeRing(p) { return [...p, p[0]]; }
function hashId(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 100000; return h || 1; }
