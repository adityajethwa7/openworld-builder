import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildWorld } from './engine/scene.js';
import { Atmosphere } from './engine/atmosphere.js';
import { GTAControls } from './engine/controls.js';
import { localToLonLat } from './engine/geo.js';

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.5, 6000);
camera.position.set(0, 160, 260);

// surrounding skyline to feel like a full city (honest: procedural, not surveyed)
function addSkyline() {
  const grp = new THREE.Group(); const rng = mulberry(7);
  for (let i = 0; i < 140; i++) {
    const a = rng() * Math.PI * 2, r = 350 + rng() * 900;
    const x = Math.cos(a) * r, z = Math.sin(a) * r; const h = 8 + rng() * 70; const w = 10 + rng() * 22, d = 10 + rng() * 22;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: 0x8b8f99, roughness: 0.9 }));
    m.position.set(x, h / 2, z); m.castShadow = true; m.receiveShadow = true; grp.add(m);
  }
  scene.add(grp); return grp;
}

let world = null, built = null, atmosphere = null, controls = null, skyline = null;
const layerState = {};
const minimap = document.getElementById('minimap');
const mm = minimap.getContext('2d');

async function loadSiteList() {
  try {
    const idx = await (await fetch('/worlds/index.json')).json();
    return idx.sites;
  } catch { return null; }
}

async function loadWorld(id) {
  document.getElementById('loading').style.display = 'grid';
  const res = await fetch(`/worlds/${id}/world.json`);
  world = await res.json();

  // clear
  scene.clear();
  skyline = addSkyline();
  built = buildWorld(scene, world);
  for (const [k, g] of Object.entries(built.groups)) layerState[k] = true;

  atmosphere = new Atmosphere(scene, renderer, world);
  controls = new GTAControls(camera, canvas, built.heightAt);
  // start orbit
  const ext = world.terrain.extent; controls.orbitTarget.set(0, 10, 0); controls.orbitDist = ext * 0.9; controls.applyOrbit();

  // populate time/weather
  fillSelect('timeSelect', atmosphere.times().map((k) => [k, world.atmosphere.timesOfDay[k].label]), world.atmosphere.defaultTime);
  fillSelect('weatherSelect', atmosphere.weathers().map((k) => [k, world.atmosphere.weather[k].label]), world.atmosphere.defaultWeather);
  atmosphere.setTime(world.atmosphere.defaultTime); atmosphere.setWeather(world.atmosphere.defaultWeather);

  document.getElementById('siteName').textContent = world.site.name;
  document.getElementById('siteMeta').innerHTML = `${world.site.developer || ''} · ${world.site.area || ''}<br>${world.site.kind?.join(', ') || ''} · precision: ${world.geo.origin.precision}`;
  document.getElementById('loading').style.display = 'none';
  renderPanel(currentTab);
}

function fillSelect(id, pairs, value) {
  const sel = document.getElementById(id); sel.innerHTML = '';
  for (const [v, label] of pairs) { const o = document.createElement('option'); o.value = v; o.textContent = label; sel.appendChild(o); }
  sel.value = value;
}

// ---------- UI tabs ----------
let currentTab = 'info';
document.getElementById('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  currentTab = b.dataset.tab;
  [...document.querySelectorAll('#tabs button')].forEach((x) => x.classList.toggle('active', x === b));
  renderPanel(currentTab);
});

function renderPanel(tab) {
  const el = document.getElementById('panelBody'); if (!world) { el.innerHTML = ''; return; }
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const warn = `<div class="warn">⚠️ ${esc(world.honesty?.[0] || 'Verify before real-world use.')} Site name/developer may be recalled, not verified against an official brochure.</div>`;
  if (tab === 'info') {
    el.innerHTML = `<h3>${esc(world.site.name)}</h3>${warn}
      <table>
      <tr><td>Developer</td><td>${esc(world.site.developer)}</td></tr>
      <tr><td>Area</td><td>${esc(world.site.area)}</td></tr>
      <tr><td>Kind</td><td>${(world.site.kind || []).join(', ')}</td></tr>
      <tr><td>City / State</td><td>${esc(world.site.city)}, ${esc(world.site.state)}</td></tr>
      <tr><td>Name confidence</td><td>${esc(world.site.nameConfidence)}</td></tr>
      <tr><td>Coordinate precision</td><td>${esc(world.geo.origin.precision)}</td></tr>
      <tr><td>Blocks / towers</td><td>${world.project.blocks.length}</td></tr>
      <tr><td>Bungalows</td><td>${world.project.bungalows.length}</td></tr>
      <tr><td>Units (indicative)</td><td>${world.project.blocks.reduce((s, b) => s + b.totalUnits, 0) + world.project.bungalows.length}</td></tr>
      <tr><td>Existing OSM context</td><td>${world.existingContext.length} buildings</td></tr>
      </table>
      <h4>Verification note</h4><p class="muted">${esc(world.site.verification || '')}</p>`;
  } else if (tab === 'brochure') {
    const b = world.brochure || {}; const ex = world.extraction || {};
    el.innerHTML = `<h3>Brochure</h3>
      <p><b>Official PDF:</b> ${esc(b.status)}</p>
      <div class="warn">${esc(b.note || 'No official brochure parsed. Generated summary used.')}</div>
      <p class="muted">${esc(ex.honesty || '')}</p>
      <h4>Extraction</h4><ul>
        <li>Has official brochure: <b>${ex.hasOfficialBrochure ? 'yes' : 'no'}</b></li>
        <li>Pages parsed: ${ex.numPages || 0}</li><li>Embedded images detected: ${ex.embeddedImageCount || 0}</li>
        <li>Unit types: ${(ex.unitTypes || []).join(', ') || '—'}</li></ul>
      <h4>Generated brochure</h4>
      <p><a href="/worlds/${world.site.id}/brochure.generated.html" target="_blank">Open generated brochure (HTML)</a></p>
      <p><a href="/worlds/${world.site.id}/brochure.generated.json" target="_blank">Generated brochure (JSON)</a></p>
      <p class="muted">Drop a real project PDF into <code>data/brochures/${world.site.id}/</code> (or <code>public/brochures/${world.site.id}/</code>) and re-run <code>npm run worlds</code> to extract from it. The app does not invent official brochure visuals.</p>
      <h4>Brochure-extracted amenities</h4><ul>${(ex.amenities || []).map((a) => `<li>${esc(a)}</li>`).join('') || '<li class="muted">none parsed</li>'}</ul>`;
  } else if (tab === 'amenities') {
    const list = world.amenities.list || [];
    el.innerHTML = `<h3>Amenities (${list.length})</h3><div class="warn">${esc(world.amenities.honesty)}</div>`
      + `<ul>${list.map((a) => `<li>${esc(a.name)} ${a.sources.map((s) => `<span class="pill">${esc(s)}</span>`).join('')}</li>`).join('')}</ul>`;
  } else if (tab === 'buildings') {
    const rows = world.project.blocks.map((b) => `<tr><td>${esc(b.name)}</td><td>${b.floors}</td><td>${b.heightM}m</td><td>${b.totalUnits}</td><td>${esc(b.unitMix.join('/'))}</td></tr>`).join('');
    const bung = world.project.bungalows.slice(0, 20).map((b) => `<tr><td>${esc(b.id)}</td><td>${b.floors}</td><td>${b.heightM}m</td><td>1</td><td>bungalow</td></tr>`).join('');
    el.innerHTML = `<h3>Buildings</h3><div class="warn">${esc(world.project.honesty)}</div>
      <h4>Project massing</h4><table><tr><th>Block</th><th>Floors</th><th>Height</th><th>Units</th><th>Mix</th></tr>${rows}${bung}</table>`;
  } else if (tab === 'geo') {
    const g = world.geo; const o = g.origin; const t = world.terrainMeta || {};
    el.innerHTML = `<h3>Geo &amp; CAD</h3>
      <table>
      <tr><td>Origin lat/lon</td><td>${o.lat.toFixed(6)}, ${o.lon.toFixed(6)}</td></tr>
      <tr><td>Origin height</td><td>${o.heightM} m (not surveyed)</td></tr>
      <tr><td>Coordinate precision</td><td>${o.precision}</td></tr>
      <tr><td>CRS</td><td>${g.crs} → ${g.localCrs}</td></tr>
      <tr><td>Axes</td><td>${g.lonLatToLocal}</td></tr>
      <tr><td>Units</td><td>${g.localUnits}</td></tr>
      <tr><td>Terrain</td><td>${world.terrain.resolution}² grid · ${world.terrain.extent} m extent</td></tr>
      <tr><td>Natural zones</td><td>${world.naturalZones.length}</td></tr>
      <tr><td>OSM territory</td><td>${t.counts ? `${t.counts.buildings} buildings · ${t.counts.roads} roads · ${t.counts.natural} natural` : '—'} (r=${t.radiusM || ''}m)</td></tr>
      </table>
      <h4>Export</h4>
      <p><button id="exportGltf">Export glTF (.glb)</button></p>
      <p><a href="/worlds/${world.site.id}/model.obj" download>Download OBJ (CAD)</a></p>
      <p><a href="/worlds/${world.site.id}/geojson.json" download>Download GeoJSON</a></p>
      <p><a href="/worlds/${world.site.id}/world.json" target="_blank">world.json (scene graph)</a></p>
      <p class="muted">CAD/Blender alternative: <code>blender/build_world.py</code> rebuilds this scene in Blender for photoreal rendering. Same geo + massing.</p>
      <h4>Live readout</h4><p class="muted">Local + WGS84 lat/lon + height shown in HUD. Territory from OpenStreetMap (ODbL).</p>`;
    document.getElementById('exportGltf')?.addEventListener('click', exportGltf);
  } else if (tab === 'layers') {
    el.innerHTML = `<h3>Layers</h3>` + Object.keys(built.groups).map((k) =>
      `<label class="chk"><input type="checkbox" data-layer="${k}" ${layerState[k] ? 'checked' : ''}/> ${k}</label>`).join('') +
      `<label class="chk"><input type="checkbox" data-layer="__skyline" checked/> procedural skyline</label>`;
    el.querySelectorAll('input[data-layer]').forEach((inp) => inp.addEventListener('change', () => {
      const k = inp.dataset.layer; if (k === '__skyline') { skyline.visible = inp.checked; return; }
      layerState[k] = inp.checked; built.groups[k].visible = inp.checked;
    }));
  }
}

function exportGltf() {
  const exporter = new GLTFExporter();
  exporter.parse(scene, (result) => {
    const blob = new Blob([result], { type: 'model/gltf-binary' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${world.site.id}.glb`; a.click();
  }, (err) => console.error(err), { binary: true });
}

// ---------- events ----------
document.getElementById('enterBtn').addEventListener('click', () => controls?.enterPointerLock());
document.getElementById('siteSelect').addEventListener('change', (e) => loadWorld(e.target.value));
document.getElementById('timeSelect').addEventListener('change', (e) => { atmosphere?.setTime(e.target.value); document.getElementById('timeLabel').textContent = atmosphere.time; });
document.getElementById('weatherSelect').addEventListener('change', (e) => { atmosphere?.setWeather(e.target.value); document.getElementById('weatherLabel').textContent = atmosphere.weather; });
document.getElementById('autoCycle').addEventListener('change', (e) => atmosphere?.setAutoCycle(e.target.checked));

window.addEventListener('resize', resize); resize();
function resize() { const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }

// ---------- minimap ----------
function drawMinimap() {
  if (!world) return; const W = minimap.width, H = minimap.height; mm.clearRect(0, 0, W, H);
  mm.fillStyle = '#0c1118'; mm.fillRect(0, 0, W, H);
  const ext = world.terrain.extent, scale = (W - 16) / ext, ox = W / 2, oy = H / 2;
  const P = (x, z) => [ox + x * scale, oy + z * scale];
  // natural
  for (const z of world.naturalZones) { if ((z.polygon || []).length < 3) continue; mm.fillStyle = z.type === 'water' ? '#2a6f97' : '#2c5230'; path(z.polygon); mm.fill(); }
  // roads
  mm.strokeStyle = '#445'; mm.lineWidth = 1; for (const r of world.layout.roads || []) { mm.beginPath(); r.points.forEach((p, i) => { const [X, Y] = P(p.x, p.z); i ? mm.lineTo(X, Y) : mm.moveTo(X, Y); }); mm.stroke(); }
  // layout
  mm.strokeStyle = '#3a6b4a'; for (const s of world.layout.openSpaces || []) { path(s.polygon); mm.stroke(); }
  // site bound
  mm.strokeStyle = '#5db1ff'; mm.lineWidth = 1.5; mm.strokeRect(ox - (world.layout.siteSize / 2) * scale, oy - (world.layout.siteSize / 2) * scale, world.layout.siteSize * scale, world.layout.siteSize * scale);
  // context
  mm.fillStyle = '#5a5f6a'; for (const b of world.existingContext || []) { if ((b.polygon || []).length >= 3) { path(b.polygon); mm.fill(); } }
  // project
  mm.fillStyle = '#e8e2d6'; for (const b of world.project.blocks) { const c = b.center, w = b.footprint.w * scale, d = b.footprint.d * scale, [X, Y] = P(c.x, c.z); mm.fillRect(X - w / 2, Y - d / 2, w, d); }
  for (const b of world.project.bungalows) { const [X, Y] = P(b.center.x, b.center.z); mm.fillStyle = '#e8e0d4'; mm.fillRect(X - 2, Y - 2, 4, 4); }
  // amenities
  mm.fillStyle = '#ffd166'; for (const a of world.amenities.placements || []) { const [X, Y] = P(a.x, a.z); mm.beginPath(); mm.arc(X, Y, 1.8, 0, 7); mm.fill(); }
  // player + heading
  const cam = camera.position; const [px, py] = P(cam.x, cam.z); const head = controls ? controls.headingDeg() : 0;
  mm.fillStyle = '#ff5d5d'; mm.beginPath(); mm.arc(px, py, 3, 0, 7); mm.fill();
  mm.strokeStyle = '#ff5d5d'; mm.beginPath(); mm.moveTo(px, py); mm.lineTo(px + Math.sin(head * Math.PI / 180) * 8, py + Math.cos(head * Math.PI / 180) * 8); mm.stroke();
  // label
  mm.fillStyle = '#8aa0bb'; mm.font = '9px sans-serif'; mm.fillText('construction minimap · territory', 6, H - 6);
  function path(poly) { mm.beginPath(); poly.forEach((p, i) => { const [X, Y] = P(p.x, p.z); i ? mm.lineTo(X, Y) : mm.moveTo(X, Y); }); mm.closePath(); }
}

// ---------- HUD ----------
function updateHud() {
  if (!world || !controls) return;
  const cam = camera.position; const origin = world.geo.origin;
  document.getElementById('coords').textContent = `x ${cam.x.toFixed(1)} · y ${cam.y.toFixed(1)} · z ${cam.z.toFixed(1)} m`;
  const ll = localToLonLat(cam.x, cam.z, origin); const h = built.heightAt(cam.x, cam.z);
  document.getElementById('geocoords').textContent = `lat ${ll.lat.toFixed(6)} · lon ${ll.lon.toFixed(6)} · h ${cam.y.toFixed(1)} m (ground ${h.toFixed(1)})`;
  const card = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']; const head = controls.headingDeg();
  document.getElementById('compass').textContent = `heading ${head.toFixed(0)}° ${card[Math.round(head / 45) % 8]}`;
  document.getElementById('mode').textContent = controls.mode + (controls.locked ? ' · locked' : '');
  document.getElementById('timeLabel').textContent = atmosphere.time; document.getElementById('weatherLabel').textContent = atmosphere.weather;
}

// ---------- loop ----------
let last = performance.now();
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  controls?.update(dt); atmosphere?.update(dt, camera); updateHud(); drawMinimap();
  renderer.render(scene, camera);
}

// ---------- boot ----------
(async () => {
  const sites = await loadSiteList();
  const sel = document.getElementById('siteSelect');
  let first = null;
  if (sites && sites.length) {
    for (const s of sites) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; sel.appendChild(o); }
    first = sites[0].id;
  } else {
    // fallback: try known ids
    const ids = ['adani-the-urban-park', 'kalpataru-ardour', 'rustomjee-vanaha'];
    for (const id of ids) { const o = document.createElement('option'); o.value = id; o.textContent = id; sel.appendChild(o); }
    first = ids[0];
  }
  await loadWorld(first); animate();
})();

function mulberry(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
