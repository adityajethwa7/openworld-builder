import * as THREE from 'three';
import { buildTerrainMesh, sampleHeight } from './terrain.js';

const C = { road: 0x2c2f36, park: 0x3f6b34, water: 0x2a6f97, forest: 0x2c5230, farmland: 0x8a7b46, wetland: 0x3a5a4a, sand: 0xc9b78c, rock: 0x6b6b6b, green: 0x3f6b34, building: 0xc8c2b6 };

export function buildWorld(scene, world) {
  const groups = { terrain: new THREE.Group(), roads: new THREE.Group(), natural: new THREE.Group(), project: new THREE.Group(), context: new THREE.Group(), amenities: new THREE.Group(), layout: new THREE.Group() };
  for (const g of Object.values(groups)) scene.add(g);

  // terrain
  const terrain = buildTerrainMesh(world.terrain);
  groups.terrain.add(terrain);
  const H = (x, z) => sampleHeight(world.terrain, x, z);

  // natural zones (flat overlays slightly above ground; water sinks)
  for (const z of world.naturalZones || []) {
    if ((z.polygon || []).length < 3) continue;
    const color = C[z.type] ?? C.green;
    const isWater = z.type === 'water' || z.type === 'wetland';
    const poly = z.polygon.map((p) => new THREE.Vector2(p.x, p.z));
    try {
      const shape = new THREE.Shape(poly);
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(Math.PI / 2); // shape in XY -> XZ
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: isWater, opacity: isWater ? 0.85 : 1 }));
      m.position.y = isWater ? (world.terrain.baseElevation || 0) + 0.05 : averageY(z.polygon, H) + 0.06;
      m.receiveShadow = true; m.name = `natural-${z.type}`;
      groups.natural.add(m);
      if (z.type === 'forest') scatterTrees(groups.natural, z.polygon, H);
    } catch {}
  }

  // roads
  for (const r of world.layout.roads || []) addRoad(groups.roads, r, H);
  // open spaces
  for (const s of world.layout.openSpaces || []) addFlat(groups.layout, s.polygon, C.park, H, 0.04, s.name);

  // project blocks
  for (const b of world.project.blocks || []) addBox(groups.project, b, C[facadeColor(b.facade)] ?? C.building, H);
  // bungalows
  for (const b of world.project.bungalows || []) addBungalow(groups.project, b, H);

  // existing OSM context
  for (const b of (world.existingContext || [])) addContext(groups.context, b, H);

  // amenities markers
  for (const a of world.amenities.placements || []) addAmenity(groups.amenities, a, H);

  return { groups, heightAt: H };
}

function facadeColor(f) { return f === 'glass' ? 'building' : 'building'; }

function addRoad(group, r, H) {
  const pts = r.points || []; if (pts.length < 2) return;
  const w = r.width || 8;
  // build ribbon quads between segments
  const shape = new THREE.Shape();
  // simple: thick line via boxes per segment
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 0.01) continue;
    const cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2;
    const ang = Math.atan2(b.x - a.x, b.z - a.z);
    const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, len + w), new THREE.MeshStandardMaterial({ color: C.road, roughness: 0.95 }));
    seg.position.set(cx, H(cx, cz) + 0.07, cz); seg.rotation.y = ang; seg.receiveShadow = true; seg.name = 'road';
    group.add(seg);
  }
}

function addFlat(group, polygon, color, H, lift, name) {
  if (!polygon || polygon.length < 3) return;
  try {
    const shape = new THREE.Shape(polygon.map((p) => new THREE.Vector2(p.x, p.z)));
    const g = new THREE.ShapeGeometry(shape); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.position.y = averageY(polygon, H) + (lift || 0.04); m.receiveShadow = true; m.name = name || 'flat';
    group.add(m);
  } catch {}
}

function addBox(group, b, color, H) {
  const base = H(b.center.x, b.center.z);
  const w = b.footprint.w, d = b.footprint.d, h = b.heightM;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: b.facade === 'glass' ? 0.4 : 0.05 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(b.center.x, base + h / 2, b.center.z); mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = b.name; mesh.userData = b;
  group.add(mesh);
  // roof parapet
  const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.8, d + 0.6), new THREE.MeshStandardMaterial({ color: 0xa9a49a, roughness: 0.9 }));
  par.position.set(b.center.x, base + h + 0.4, b.center.z); par.castShadow = true; group.add(par);
  // windows: emissive strips
  const winMat = new THREE.MeshStandardMaterial({ color: 0x9fd0ff, emissive: 0x22405a, emissiveIntensity: 0.4, roughness: 0.3, metalness: 0.5 });
  const floors = b.floors || Math.round(h / 3);
  for (let f = 1; f < floors; f++) {
    const y = base + f * (h / floors);
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h / floors * 0.45, d + 0.05), winMat);
    band.position.set(b.center.x, y, b.center.z); group.add(band);
  }
}

function addBungalow(group, b, H) {
  const base = H(b.center.x, b.center.z); const w = b.footprint.w, d = b.footprint.d, h = b.heightM;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0xe8e0d4, roughness: 0.8 }));
  body.position.set(b.center.x, base + h / 2, b.center.z); body.castShadow = true; body.receiveShadow = true; body.name = b.id; body.userData = b; group.add(body);
  // pitched roof
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.75, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0x8a4b3a, roughness: 0.9 }));
  roof.position.set(b.center.x, base + h + 1.1, b.center.z); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, d / w); roof.castShadow = true; group.add(roof);
}

function addContext(group, b, H) {
  if (!b.polygon || b.polygon.length < 3) return;
  try {
    const shape = new THREE.Shape(b.polygon.map((p) => new THREE.Vector2(p.x, p.z)));
    const h = Math.max(2, b.heightM || 6); const base = averageY(b.polygon, H);
    const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    g.rotateX(Math.PI / 2); // extrude along +z -> up; shape XY->XZ
    // After rotateX(+PI/2): extrusion depth +z maps to +y? adjust base:
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: b.buildingType === 'apartments' ? 0xbfc4cc : C.building, roughness: 0.85 }));
    m.position.y = base + h; m.castShadow = true; m.receiveShadow = true; m.name = b.name || 'osm'; m.userData = b;
    group.add(m);
  } catch {}
}

function addAmenity(group, a, H) {
  const base = H(a.x, a.z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 8), new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x6b5300 }));
  pole.position.set(a.x, base + 3, a.z); pole.castShadow = true; group.add(pole);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 0.1), new THREE.MeshStandardMaterial({ color: 0xff6b6b, emissive: 0x5a1e1e }));
  flag.position.set(a.x + 1.6, base + 5.4, a.z); group.add(flag);
  const label = makeLabel(a.name); label.position.set(a.x, base + 8, a.z); group.add(label);
}

function makeLabel(text) {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
  const ctx = canvas.getContext('2d'); ctx.fillStyle = 'rgba(10,14,22,.85)'; roundRect(ctx, 4, 8, 248, 48, 10); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '24px sans-serif'; ctx.textBaseline = 'middle'; ctx.fillText(text.slice(0, 22), 14, 34);
  const tex = new THREE.CanvasTexture(canvas); const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  sprite.scale.set(10, 2.5, 1); return sprite;
}
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

function scatterTrees(group, polygon, H) {
  const c = centroid(polygon); const n = Math.min(40, Math.floor(area(polygon) / 80) + 4);
  for (let i = 0; i < n; i++) {
    const p = insidePolygon(polygon, i); const base = H(p.x, p.z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.2, 6), new THREE.MeshStandardMaterial({ color: 0x5a3f2a }));
    trunk.position.set(p.x, base + 1.1, p.z); group.add(trunk);
    const leaves = new THREE.Mesh(new THREE.ConeGeometry(1.8, 3.6, 8), new THREE.MeshStandardMaterial({ color: 0x2c5230, roughness: 1 }));
    leaves.position.set(p.x, base + 4, p.z); leaves.castShadow = true; group.add(leaves);
  }
}

function averageY(poly, H) { let s = 0; for (const p of poly) s += H(p.x, p.z); return s / poly.length; }
function centroid(poly) { let x = 0, z = 0; for (const p of poly) { x += p.x; z += p.z; } return { x: x / poly.length, z: z / poly.length }; }
function area(poly) { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p.x * q.z - q.x * p.z; } return Math.abs(a) / 2; }
function insidePolygon(poly, i) { const c = centroid(poly); const p = poly[i % poly.length]; return { x: c.x + (p.x - c.x) * 0.6 + ((i * 37) % 7 - 3) * 1.5, z: c.z + (p.z - c.z) * 0.6 + ((i * 53) % 7 - 3) * 1.5 }; }
