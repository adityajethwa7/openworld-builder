import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildWorld, setNightLights } from './engine/scene.js';
import { Atmosphere } from './engine/atmosphere.js';
import { GTAControls } from './engine/controls.js';
import { createCharacter, animateCharacter } from './engine/character.js';
import { localToLonLat } from './engine/geo.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 6000);
camera.position.set(0, 160, 260);

const raycaster = new THREE.Raycaster();
const SQM = 0.09290304;

function addSkyline() {
  const grp = new THREE.Group(); const rng = mulberry(7);
  for (let i = 0; i < 140; i++) {
    const a = rng() * Math.PI * 2, r = 350 + rng() * 900; const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 8 + rng() * 70, w = 10 + rng() * 22, d = 10 + rng() * 22;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0x8b8f99, roughness: 0.9 }));
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  scene.add(grp); return grp;
}

let world = null, built = null, atmosphere = null, controls = null, skyline = null, character = null;
let currentTab = 'info', completion = false, nightOverride = null;
const layerState = {};
const minimap = document.getElementById('minimap'); const mm = minimap.getContext('2d');

// ---------- site loading ----------
async function loadSiteList() { try { return (await (await fetch('/worlds/index.json')).json()).sites; } catch { return null; } }

async function loadWorld(id) {
  document.getElementById('loading').style.display = 'grid';
  world = await (await fetch(`/worlds/${id}/world.json`)).json();
  scene.clear();
  skyline = addSkyline();
  built = buildWorld(scene, world);
  for (const k of Object.keys(built.groups)) layerState[k] = true;
  layerState.unitGrid = false; layerState.nightLights = false;

  atmosphere = new Atmosphere(scene, renderer, world);
  controls = new GTAControls(camera, canvas, built.heightAt);
  controls.setColliders(built.colliders);
  controls.orbitTarget.set(0, 10, 0); controls.orbitCamDist = world.terrain.extent * 0.9; controls.applyOrbit();
  // spawn character at origin on ground
  character = createCharacter(); scene.add(character);
  controls.pos.set(0, built.heightAt(0, 0), 0); syncCharacter(0);

  fillSelect('timeSelect', atmosphere.times().map((k) => [k, world.atmosphere.timesOfDay[k].label]), world.atmosphere.defaultTime);
  fillSelect('weatherSelect', atmosphere.weathers().map((k) => [k, world.atmosphere.weather[k].label]), world.atmosphere.defaultWeather);
  atmosphere.setTime(world.atmosphere.defaultTime); atmosphere.setWeather(world.atmosphere.defaultWeather);

  document.getElementById('siteName').textContent = world.site.name;
  document.getElementById('siteMeta').innerHTML = `${world.site.developer || ''} · ${world.site.area || ''}<br>${(world.site.kind || []).join(', ')} · precision: ${world.geo.origin.precision}`;
  document.getElementById('loading').style.display = 'none';
  renderPanel(currentTab);
}

function fillSelect(id, pairs, value) { const sel = document.getElementById(id); sel.innerHTML = ''; for (const [v, l] of pairs) { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); } sel.value = value; }

// ---------- tabs ----------
document.getElementById('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; currentTab = b.dataset.tab;
  [...document.querySelectorAll('#tabs button')].forEach((x) => x.classList.toggle('active', x === b)); renderPanel(currentTab);
});

function esc(s) { return String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])); }

function renderPanel(tab) {
  const el = document.getElementById('panelBody'); if (!world) { el.innerHTML = ''; return; }
  const warn = `<div class="warn">⚠️ Site name/developer may be recalled, not verified against an official brochure. Coordinate precision recorded; exact parcel not measured.</div>`;
  if (tab === 'info') {
    el.innerHTML = `<h3>${esc(world.site.name)}</h3>${warn}<table>
      <tr><td>Developer</td><td>${esc(world.site.developer)}</td></tr><tr><td>Area</td><td>${esc(world.site.area)}</td></tr>
      <tr><td>Kind</td><td>${(world.site.kind || []).join(', ')}</td></tr><tr><td>City / State</td><td>${esc(world.site.city)}, ${esc(world.site.state)}</td></tr>
      <tr><td>Name confidence</td><td>${esc(world.site.nameConfidence)}</td></tr><tr><td>Coordinate precision</td><td>${esc(world.geo.origin.precision)}</td></tr>
      <tr><td>Towers / blocks</td><td>${world.project.blocks.length}</td></tr><tr><td>Bungalows</td><td>${world.project.bungalows.length}</td></tr>
      <tr><td>Units (accurate, plan-derived)</td><td>${totalUnits()}</td></tr>
      <tr><td>Total carpet area</td><td>${totalCarpetSqFt().toLocaleString()} sq ft · ${Math.round(totalCarpetSqFt() * SQM).toLocaleString()} m²</td></tr>
      <tr><td>Existing OSM context</td><td>${world.existingContext.length} buildings</td></tr></table>
      <h4>Verification</h4><p class="muted">${esc(world.site.verification || '')}</p>`;
  } else if (tab === 'brochure') {
    const b = world.brochure || {}, ex = world.extraction || {};
    el.innerHTML = `<h3>Brochure</h3><p><b>Official PDF:</b> ${esc(b.status)}</p><div class="warn">${esc(b.note || 'No official brochure parsed. Generated summary used.')}</div>
      <p class="muted">${esc(ex.honesty || '')}</p><h4>Extraction</h4><ul>
      <li>Has official brochure: <b>${ex.hasOfficialBrochure ? 'yes' : 'no'}</b></li><li>Pages parsed: ${ex.numPages || 0}</li>
      <li>Embedded images detected: ${ex.embeddedImageCount || 0}</li><li>Unit types: ${(ex.unitTypes || []).join(', ') || '—'}</li></ul>
      <p><a href="/worlds/${world.site.id}/brochure.generated.html" target="_blank">Generated brochure (HTML)</a> · <a href="/worlds/${world.site.id}/brochure.generated.json" target="_blank">JSON</a></p>
      <p class="muted">Drop a real project PDF into <code>data/brochures/${world.site.id}/</code> and re-run <code>npm run worlds</code>. Brochure visuals are not invented.</p>
      <h4>Brochure-extracted amenities</h4><ul>${(ex.amenities || []).map((a) => `<li>${esc(a)}</li>`).join('') || '<li class="muted">none parsed</li>'}</ul>`;
  } else if (tab === 'amenities') {
    el.innerHTML = `<h3>Amenities (${world.amenities.list.length})</h3><div class="warn">${esc(world.amenities.honesty)}</div><ul>${world.amenities.list.map((a) => `<li>${esc(a.name)} ${a.sources.map((s) => `<span class="pill">${esc(s)}</span>`).join('')}</li>`).join('')}</ul>`;
  } else if (tab === 'buildings') renderBuildings(el);
  else if (tab === 'geo') renderGeo(el);
  else if (tab === 'layers') renderLayers(el);
}

function totalUnits() { return world.project.blocks.reduce((s, b) => s + b.totalUnits, 0) + world.project.bungalows.length; }
function totalCarpetSqFt() { return world.project.blocks.reduce((s, b) => s + (b.totalCarpetSqFt || 0), 0) + world.project.bungalows.reduce((s, b) => s + (b.totalCarpetSqFt || 0), 0); }

// ---- buildings + detailed plan view ----
function renderBuildings(el) {
  const rows = world.project.blocks.map((b, i) => `<tr class="row" data-i="${i}"><td>${esc(b.name)}</td><td>${esc(b.bhk)}</td><td>${b.floors}</td><td>${b.heightM}m</td><td>${b.totalUnits}</td><td>${(b.carpetSqFtPerUnit || 0).toLocaleString()} sqft</td></tr>`).join('');
  const bung = world.project.bungalows.slice(0, 20).map((b) => `<tr><td>${esc(b.id)}</td><td>4 BHK</td><td>${b.floors}</td><td>${b.heightM}m</td><td>1</td><td>${(b.carpetSqFtPerUnit || 0).toLocaleString()} sqft</td></tr>`).join('');
  el.innerHTML = `<h3>Buildings <span class="muted">(click a tower for detailed plan)</span></h3><div class="warn">${esc(world.project.honesty)}</div>
    <table><tr><th>Block</th><th>BHK</th><th>Floors</th><th>Height</th><th>Units</th><th>sq ft/unit</th></tr>${rows}${bung}</table>
    <h4>Totals</h4><p>${world.project.blocks.length} towers · ${world.project.bungalows.length} bungalows · <b>${totalUnits()} units</b> · <b>${totalCarpetSqFt().toLocaleString()} sq ft</b> (${Math.round(totalCarpetSqFt() * SQM).toLocaleString()} m²) carpet · follows plan: <b>${world.project.followsPlan ? 'yes' : 'no'}</b></p>`;
  el.querySelectorAll('tr.row').forEach((tr) => tr.addEventListener('click', () => renderDetail(world.project.blocks[+tr.dataset.i], el)));
}

// accurate floor-plan SVG + tables
function planSvg(p) {
  const W = p.w || p.unitBoxFt?.w || 1, D = p.h || p.unitBoxFt?.d || 1;
  const rooms = p.rooms || []; const scale = 6; const pad = 8;
  const rects = rooms.map((r) => `<rect x="${pad + r.x * scale}" y="${pad + r.y * scale}" width="${r.w * scale}" height="${r.h * scale}" fill="${roomColor(r.type)}" stroke="#222" stroke-width="1"/><text x="${pad + (r.x + r.w / 2) * scale}" y="${pad + (r.y + r.h / 2) * scale}" font-size="7" text-anchor="middle" fill="#111">${esc(short(r.name))}</text><text x="${pad + (r.x + r.w / 2) * scale}" y="${pad + (r.y + r.h / 2) * scale + 8}" font-size="6" text-anchor="middle" fill="#444">${r.sqft} ft²</text>`).join('');
  return `<svg viewBox="0 0 ${W * scale + pad * 2} ${D * scale + pad * 2}" width="100%" style="background:#f7f5f0;border-radius:8px">${rects}<rect x="${pad}" y="${pad}" width="${W * scale}" height="${D * scale}" fill="none" stroke="#000" stroke-width="2"/></svg>`;
}
function roomColor(t) { return { living: '#e8d9c0', kitchen: '#cfe3cf', bedroom: '#d6e0f0', bath: '#d9d2e8', utility: '#e3e3e3', circulation: '#f0efe9', balcony: '#cfe8e8' }[t] || '#eee'; }
function short(s) { return s.replace('Bedroom', 'Bed').replace('Living + Dining', 'Living').slice(0, 12); }

function renderDetail(b, el) {
  const p = b.unitPlan || {};
  el.innerHTML = `<button id="backBtn">← buildings</button><h3>${esc(b.name)}</h3>
    <div class="warn">Detailed view — geometry follows the building plan. Square footage computed from room geometry and verified. Not a measured survey; verify official plan.</div>
    <table>
    <tr><td>Type</td><td>${esc(b.kind)} · ${esc(b.bhk)}</td></tr><tr><td>Bedrooms / Baths per unit</td><td>${p.bedrooms} / ${p.baths}</td></tr>
    <tr><td>Floors</td><td>${b.floors}</td></tr><tr><td>Floor-to-floor</td><td>${b.floorHeight} m</td></tr><tr><td>Height</td><td>${b.heightM} m</td></tr>
    <tr><td>Footprint</td><td>${b.footprint.w} × ${b.footprint.d} m</td></tr><tr><td>Units/floor</td><td>${b.unitsPerFloor ?? 1}</td></tr><tr><td>Total units</td><td>${b.totalUnits ?? 1}</td></tr>
    <tr><td>Unit size (box)</td><td>${p.unitBoxM ? p.unitBoxM.w + ' × ' + p.unitBoxM.d + ' m' : '—'} · ${p.unitBoxFt ? p.unitBoxFt.w + ' × ' + p.unitBoxFt.d + ' ft' : ''}</td></tr>
    <tr><td><b>Carpet / saleable area</b></td><td><b>${p.carpetSqFt?.toLocaleString()} sq ft · ${p.carpetSqM} m²</b></td></tr>
    <tr><td>Super built-up (+25%)</td><td>${p.superBuiltUpSqFt?.toLocaleString()} sq ft</td></tr><tr><td>Balcony</td><td>${p.balconySqFt} sq ft</td></tr>
    <tr><td>Total carpet (block)</td><td>${(b.totalCarpetSqFt || 0).toLocaleString()} sq ft · ${(b.totalCarpetSqM || 0).toLocaleString()} m²</td></tr>
    <tr><td>Plan verified</td><td>${p.planVerified ? '✓ Σrooms = carpet, no overlap' : '—'}</td></tr><tr><td>Facade / roof</td><td>${esc(b.facade)} / ${esc(b.roof)}</td></tr>
    </table>
    <h4>Unit floor plan (typical) — ${esc(p.bhk || '')} · ${p.carpetSqFt || 0} sq ft</h4>${planSvg(p)}
    <h4>Rooms</h4><table><tr><th>Room</th><th>Type</th><th>ft</th><th>sq ft</th><th>m²</th></tr>${(p.rooms || []).map((r) => `<tr><td>${esc(r.name)}</td><td>${r.type}</td><td>${r.w}×${r.h}</td><td>${r.sqft}</td><td>${r.sqm}</td></tr>`).join('')}</table>`;
  el.querySelector('#backBtn').addEventListener('click', () => renderBuildings(el));
}

function renderGeo(el) {
  const g = world.geo, o = g.origin, t = world.terrainMeta || {};
  el.innerHTML = `<h3>Geo &amp; CAD</h3><table>
    <tr><td>Origin lat/lon</td><td>${o.lat.toFixed(6)}, ${o.lon.toFixed(6)}</td></tr><tr><td>Origin height</td><td>${o.heightM} m (not surveyed)</td></tr>
    <tr><td>Coordinate precision</td><td>${o.precision}</td></tr><tr><td>CRS</td><td>${g.crs} → ${g.localCrs}</td></tr>
    <tr><td>Axes</td><td>${g.lonLatToLocal}</td></tr><tr><td>Units</td><td>${g.localUnits}</td></tr>
    <tr><td>Terrain</td><td>${world.terrain.resolution}² · ${world.terrain.extent} m</td></tr><tr><td>Natural zones</td><td>${world.naturalZones.length}</td></tr>
    <tr><td>OSM territory</td><td>${t.counts ? `${t.counts.buildings} bldg · ${t.counts.roads} roads · ${t.counts.natural} natural` : '—'} r=${t.radiusM || ''}m</td></tr></table>
    <h4>Export</h4><p><button id="exportGltf">Export glTF (.glb)</button></p>
    <p><a href="/worlds/${world.site.id}/model.obj" download>OBJ (CAD)</a> · <a href="/worlds/${world.site.id}/geojson.json" download>GeoJSON</a> · <a href="/worlds/${world.site.id}/world.json" target="_blank">world.json</a></p>
    <p class="muted">CAD/Blender: <code>blender/build_world.py</code>. Live WGS84 + local + height in HUD. Territory © OpenStreetMap (ODbL).</p>`;
  el.querySelector('#exportGltf')?.addEventListener('click', exportGltf);
}

function renderLayers(el) {
  el.innerHTML = `<h3>Layers</h3>` + Object.keys(built.groups).map((k) => `<label class="chk"><input type="checkbox" data-layer="${k}" ${layerState[k] ? 'checked' : ''}/> ${k}</label>`).join('') +
    `<label class="chk"><input type="checkbox" data-layer="__skyline" checked/> procedural skyline</label>`;
  el.querySelectorAll('input[data-layer]').forEach((inp) => inp.addEventListener('change', () => { const k = inp.dataset.layer; if (k === '__skyline') { skyline.visible = inp.checked; return; } layerState[k] = inp.checked; built.groups[k].visible = inp.checked; }));
}

function exportGltf() { new GLTFExporter().parse(scene, (res) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([res], { type: 'model/gltf-binary' })); a.download = `${world.site.id}.glb`; a.click(); }, (e) => console.error(e), { binary: true }); }

// ---------- night lights + completion ----------
function applyNight() {
  const T = world.atmosphere.timesOfDay[atmosphere.time]; const night = (T.sunElevation < 3) || nightOverride === true;
  const on = nightOverride === null ? night : nightOverride;
  built.groups.nightLights.visible = on || completion; // street + interior at night
  setNightLights(built.groups.nightLights, on, 1);
}
document.getElementById('nightBtn')?.addEventListener('click', () => { nightOverride = nightOverride === null ? true : (nightOverride ? false : null); applyNight(); });
document.getElementById('completionBtn')?.addEventListener('click', () => {
  completion = !completion;
  atmosphere.setTime(completion ? 'noon' : atmosphere.time); if (completion) atmosphere.setWeather('clear');
  built.groups.unitGrid.visible = completion; layerState.unitGrid = completion;
  scene.fog.density = completion ? 0.0002 : world.atmosphere.timesOfDay[atmosphere.time].fogDensity * world.atmosphere.weather[atmosphere.weather].fogMul;
  document.getElementById('completionBtn').classList.toggle('active', completion);
  currentTab = 'buildings'; renderPanel('buildings');
  [...document.querySelectorAll('#tabs button')].forEach((x) => x.classList.toggle('active', x.dataset.tab === 'buildings'));
});

// ---------- inspect click (mouse only for view; click a tower for detail) ----------
canvas.addEventListener('click', (e) => {
  if (controls?.locked || !built) return;
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(built.groups.project.children, true);
  const hit = hits.find((h) => h.object.userData && (h.object.userData.unitPlan || h.object.userData.kind === 'bungalow'));
  if (hit) { currentTab = 'buildings'; renderBuildings(document.getElementById('panelBody')); renderDetail(hit.object.userData.unitPlan ? hit.object.userData : { ...hit.object.userData, unitPlan: hit.object.userData.unitPlan }, document.getElementById('panelBody')); [...document.querySelectorAll('#tabs button')].forEach((x) => x.classList.toggle('active', x.dataset.tab === 'buildings')); }
});

// ---------- events ----------
document.getElementById('enterBtn').addEventListener('click', () => controls?.enterPointerLock());
document.getElementById('siteSelect').addEventListener('change', (e) => loadWorld(e.target.value));
document.getElementById('timeSelect').addEventListener('change', (e) => { atmosphere?.setTime(e.target.value); applyNight(); });
document.getElementById('weatherSelect').addEventListener('change', (e) => atmosphere?.setWeather(e.target.value));
document.getElementById('autoCycle').addEventListener('change', (e) => atmosphere?.setAutoCycle(e.target.checked));
document.getElementById('keyboardOnly')?.addEventListener('change', (e) => controls?.setKeyboardOnly(e.target.checked));
window.addEventListener('resize', resize); resize();
function resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

// ---------- minimap ----------
function drawMinimap() {
  if (!world) return; const W = minimap.width, H = minimap.height; mm.clearRect(0, 0, W, H); mm.fillStyle = '#0c1118'; mm.fillRect(0, 0, W, H);
  const ext = world.terrain.extent, scale = (W - 16) / ext, ox = W / 2, oy = H / 2; const P = (x, z) => [ox + x * scale, oy + z * scale];
  for (const z of world.naturalZones) { if ((z.polygon || []).length < 3) continue; mm.fillStyle = z.type === 'water' ? '#2a6f97' : '#2c5230'; path(z.polygon); mm.fill(); }
  mm.strokeStyle = '#445'; mm.lineWidth = 1; for (const r of world.layout.roads || []) { mm.beginPath(); r.points.forEach((p, i) => { const [X, Y] = P(p.x, p.z); i ? mm.lineTo(X, Y) : mm.moveTo(X, Y); }); mm.stroke(); }
  mm.strokeStyle = '#3a6b4a'; for (const s of world.layout.openSpaces || []) { path(s.polygon); mm.stroke(); }
  mm.strokeStyle = '#5db1ff'; mm.lineWidth = 1.5; mm.strokeRect(ox - (world.layout.siteSize / 2) * scale, oy - (world.layout.siteSize / 2) * scale, world.layout.siteSize * scale, world.layout.siteSize * scale);
  mm.fillStyle = '#5a5f6a'; for (const b of world.existingContext || []) { if ((b.polygon || []).length >= 3) { path(b.polygon); mm.fill(); } }
  mm.fillStyle = '#e8e2d6'; for (const b of world.project.blocks) { const c = b.center, w = b.footprint.w * scale, d = b.footprint.d * scale, [X, Y] = P(c.x, c.z); mm.fillRect(X - w / 2, Y - d / 2, w, d); }
  for (const b of world.project.bungalows) { const [X, Y] = P(b.center.x, b.center.z); mm.fillStyle = '#e8e0d4'; mm.fillRect(X - 2, Y - 2, 4, 4); }
  mm.fillStyle = '#ffd166'; for (const a of world.amenities.placements || []) { const [X, Y] = P(a.x, a.z); mm.beginPath(); mm.arc(X, Y, 1.8, 0, 7); mm.fill(); }
  const src = controls?.mode === 'vehicle' ? controls.vehiclePos : controls?.pos; const [px, py] = P(src?.x || 0, src?.z || 0); const head = controls ? controls.headingDeg() : 0;
  mm.fillStyle = '#ff5d5d'; mm.beginPath(); mm.arc(px, py, 3, 0, 7); mm.fill(); mm.strokeStyle = '#ff5d5d'; mm.beginPath(); mm.moveTo(px, py); mm.lineTo(px + Math.sin(head * Math.PI / 180) * 8, py + Math.cos(head * Math.PI / 180) * 8); mm.stroke();
  mm.fillStyle = '#8aa0bb'; mm.font = '9px sans-serif'; mm.fillText('construction minimap · territory', 6, H - 6);
  function path(poly) { mm.beginPath(); poly.forEach((p, i) => { const [X, Y] = P(p.x, p.z); i ? mm.lineTo(X, Y) : mm.moveTo(X, Y); }); mm.closePath(); }
}

// ---------- HUD + character ----------
let lastSpeed = 0;
function updateHud() {
  if (!world || !controls) return; const cam = camera.position, origin = world.geo.origin;
  document.getElementById('coords').textContent = `x ${cam.x.toFixed(1)} · y ${cam.y.toFixed(1)} · z ${cam.z.toFixed(1)} m`;
  const ll = localToLonLat(cam.x, cam.z, origin); const h = built.heightAt(cam.x, cam.z);
  document.getElementById('geocoords').textContent = `lat ${ll.lat.toFixed(6)} · lon ${ll.lon.toFixed(6)} · h ${cam.y.toFixed(1)} m (ground ${h.toFixed(1)})`;
  const card = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']; const head = controls.headingDeg();
  document.getElementById('compass').textContent = `heading ${head.toFixed(0)}° ${card[Math.round(head / 45) % 8]}`;
  document.getElementById('mode').textContent = controls.mode + (controls.locked ? ' · locked' : '') + (controls.keyboardOnly ? ' · kbd-only' : '') + (controls.onGround === false && controls.mode === 'walk' ? ' · air' : '');
  document.getElementById('timeLabel').textContent = atmosphere.time; document.getElementById('weatherLabel').textContent = atmosphere.weather;
}
function syncCharacter(dt) {
  if (!character || !controls) return;
  character.visible = controls.mode !== 'orbit' && controls.mode !== 'fly';
  const p = controls.mode === 'vehicle' ? controls.vehiclePos : controls.pos;
  character.position.set(p.x, p.y, p.z); character.rotation.y = controls.characterFacingDeg() * Math.PI / 180 + Math.PI;
  animateCharacter(character, lastSpeed, dt);
}

// ---------- loop ----------
let last = performance.now(), prevPos = new THREE.Vector3();
function animate() {
  requestAnimationFrame(animate); const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (controls) { const before = controls.pos.clone(); controls.update(dt); lastSpeed = before.distanceTo(controls.pos) / Math.max(dt, 0.001); }
  syncCharacter(dt); atmosphere?.update(dt, camera); if (atmosphere && built) applyNight();
  updateHud(); drawMinimap(); renderer.render(scene, camera);
}

// ---------- boot ----------
(async () => {
  const sites = await loadSiteList(); const sel = document.getElementById('siteSelect'); let first = null;
  const list = sites && sites.length ? sites : ['adani-the-urban-park', 'kalpataru-ardour', 'rustomjee-vanaha'].map((id) => ({ id, name: id }));
  for (const s of list) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; sel.appendChild(o); } first = list[0].id;
  await loadWorld(first); animate();
})();

function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
