import * as THREE from 'three';
import { buildTerrainMesh, sampleHeight } from './terrain.js';

const C = { road: 0x2c2f36, park: 0x3f6b34, water: 0x2a6f97, forest: 0x2c5230, farmland: 0x8a7b46, wetland: 0x3a5a4a, sand: 0xc9b78c, rock: 0x6b6b6b, green: 0x3f6b34, building: 0xc8c2b6 };

export function buildWorld(scene, world) {
  const groups = { terrain: new THREE.Group(), roads: new THREE.Group(), natural: new THREE.Group(), project: new THREE.Group(), context: new THREE.Group(), amenities: new THREE.Group(), layout: new THREE.Group(), unitGrid: new THREE.Group(), nightLights: new THREE.Group() };
  for (const g of Object.values(groups)) scene.add(g);
  const colliders = [];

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
  for (const b of world.project.blocks || []) {
    addBox(groups.project, b, C[facadeColor(b.facade)] ?? C.building, H);
    colliders.push({ x: b.center.x, z: b.center.z, w: b.footprint.w, d: b.footprint.d, base: H(b.center.x, b.center.z), h: b.heightM });
    addUnitGrid(groups.unitGrid, b, H);          // visualize accurate unit partitioning + floors
    addNightLightsFor(groups.nightLights, b, H);  // interior lights + glowing windows at night
  }
  // bungalows
  for (const b of world.project.bungalows || []) {
    addBungalow(groups.project, b, H);
    colliders.push({ x: b.center.x, z: b.center.z, w: b.footprint.w, d: b.footprint.d, base: H(b.center.x, b.center.z), h: b.heightM });
  }

  // existing OSM context
  for (const b of (world.existingContext || [])) {
    addContext(groups.context, b, H);
    const c = b.center; if (c) { const bb = bbox(b.polygon); colliders.push({ x: (bb.minX + bb.maxX) / 2, z: (bb.minZ + bb.maxZ) / 2, w: Math.max(1, bb.maxX - bb.minX), d: Math.max(1, bb.maxZ - bb.minZ), base: 0, h: b.heightM || 6 }); }
  }

  // amenities markers
  for (const a of world.amenities.placements || []) addAmenity(groups.amenities, a, H);

  // streetlights along roads (night)
  addStreetlights(groups.nightLights, world.layout.roads || [], H);
  groups.unitGrid.visible = false;
  groups.nightLights.visible = false;

  return { groups, heightAt: H, colliders };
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

// ---- plan-driven unit partitioning + night lighting ----
function addUnitGrid(group, b, H) {
  const base = H(b.center.x, b.center.z); const w = b.footprint.w, d = b.footprint.d, h = b.heightM;
  const floors = b.floors || Math.round(h / 3); const upf = b.unitsPerFloor || 2; const floorH = h / floors;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x1b2230 });
  // vertical party walls between units per floor band (simplified)
  for (let f = 1; f < floors; f++) {
    const y = base + f * floorH;
    const ring = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, floorH, d)), lineMat);
    ring.position.set(b.center.x, y - floorH / 2, b.center.z); group.add(ring);
  }
  // unit split along width
  const split = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, d), new THREE.MeshBasicMaterial({ color: 0x22304a }));
  split.position.set(b.center.x, base + h / 2, b.center.z); group.add(split);
}

function addNightLightsFor(group, b, H) {
  const base = H(b.center.x, b.center.z); const w = b.footprint.w, d = b.footprint.d, h = b.heightM;
  const floors = b.floors || Math.round(h / 3); const floorH = h / floors;
  // glowing window bands
  const winMat = new THREE.MeshStandardMaterial({ color: 0xffe9b0, emissive: 0xffcf6b, emissiveIntensity: 1.4, roughness: 0.4 });
  for (let f = 1; f < floors; f++) {
    const y = base + f * floorH;
    for (const [dx, dz, rw, rd] of [[w / 2 + 0.02, 0, 0.05, d * 0.7], [-w / 2 - 0.02, 0, 0.05, d * 0.7], [0, d / 2 + 0.02, w * 0.7, 0.05], [0, -d / 2 - 0.02, w * 0.7, 0.05]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(rw, floorH * 0.45, rd), winMat);
      m.position.set(b.center.x + dx, y, b.center.z + dz); group.add(m);
    }
  }
  // a few interior point lights (budgeted)
  const lightCount = Math.min(6, floors);
  for (let i = 0; i < lightCount; i++) {
    const y = base + (i + 0.5) * (h / lightCount);
    const l = new THREE.PointLight(0xffd9a0, 0.0, w + d, 1.2); // intensity set by atmosphere/night
    l.position.set(b.center.x, y, b.center.z); l.userData.interior = true; group.add(l);
  }
}

function addStreetlights(group, roads, H) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x44484f });
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2c0, emissive: 0xffe08a, emissiveIntensity: 1.0 });
  let placed = 0;
  for (const r of roads) {
    const pts = r.points || [];
    for (let i = 0; i < pts.length - 1 && placed < 120; i++) {
      const a = pts[i], b = pts[i + 1]; const len = Math.hypot(b.x - a.x, b.z - a.z); if (len < 8) continue;
      const n = Math.floor(len / 24);
      for (let k = 1; k <= n && placed < 120; k++) {
        const t = k / (n + 1); const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; const y = H(x, z);
        const off = (r.width || 8) / 2 + 1; const ang = Math.atan2(b.x - a.x, b.z - a.z);
        const px = x + Math.cos(ang) * off, pz = z - Math.sin(ang) * off;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 6, 6), poleMat); pole.position.set(px, y + 3, pz); group.add(pole);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), bulbMat); bulb.position.set(px, y + 6, pz); group.add(bulb);
        const l = new THREE.PointLight(0xffe6a8, 0.0, 22, 1.4); l.position.set(px, y + 6, pz); l.userData.street = true; group.add(l);
        placed++;
      }
    }
  }
}

function bbox(poly) { let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9; for (const p of poly || []) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); } return { minX, maxX, minZ, maxZ }; }

// toggle helpers
export function setNightLights(root, on, intensity = 1) {
  root.traverse((o) => {
    if (o.isPointLight && (o.userData.interior || o.userData.street)) o.intensity = on ? (o.userData.interior ? 0.9 * intensity : 1.1 * intensity) : 0;
    if (o.isMesh && o.material && o.material.emissiveIntensity !== undefined && o.material.emissive) {
      // leave base; emissiveIntensity handled by material on windows; simple approach:
    }
  });
}
