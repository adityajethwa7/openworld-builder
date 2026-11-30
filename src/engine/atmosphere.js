import * as THREE from 'three';

// Applies time-of-day + weather presets to lights, fog, sky, and manages precipitation particles.
export class Atmosphere {
  constructor(scene, renderer, world) {
    this.scene = scene; this.renderer = renderer; this.world = world;
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.position.set(200, 300, 150); this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 2000;
    const s = 400; this.sun.shadow.camera.left = -s; this.sun.shadow.camera.right = s; this.sun.shadow.camera.top = s; this.sun.shadow.camera.bottom = -s;
    this.moon = new THREE.DirectionalLight(0x9fb4ff, 0.2); this.moon.position.set(-200, 250, -150);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.5);
    this.hemi = new THREE.HemisphereLight(0x9fc4ff, 0x3a3326, 0.4);
    scene.add(this.sun, this.moon, this.ambient, this.hemi);
    scene.fog = new THREE.FogExp2(0xbfd9f2, 0.0006);
    this.time = 'noon'; this.weather = 'clear'; this.autoCycle = false; this.clock = 0; this.dayLength = world.atmosphere.dayLengthSeconds || 600;
    this.precip = null; this._mkPrecip();
  }

  times() { return Object.keys(this.world.atmosphere.timesOfDay); }
  weathers() { return Object.keys(this.world.atmosphere.weather); }

  setTime(key) { this.time = key; this.apply(); }
  setWeather(key) { this.weather = key; this.apply(); }
  setAutoCycle(v) { this.autoCycle = v; }

  _mkPrecip() {
    const N = 4000; const geo = new THREE.BufferGeometry(); const pos = new Float32Array(N * 3); const area = 500, top = 200;
    for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * area; pos[i * 3 + 1] = Math.random() * top; pos[i * 3 + 2] = (Math.random() - 0.5) * area; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.precip = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xaac4e6, size: 1.2, transparent: true, opacity: 0.7 }));
    this.precip.visible = false; this.scene.add(this.precip); this.precipN = N; this.precipArea = area; this.precipTop = top;
  }

  apply() {
    const T = this.world.atmosphere.timesOfDay[this.time];
    const W = this.world.atmosphere.weather[this.weather];
    const skyTop = new THREE.Color(T.skyTop), skyBottom = new THREE.Color(T.skyBottom);
    const bg = skyBottom.clone().lerp(skyTop, 0.5);
    this.scene.background = bg;
    this.scene.fog.color.copy(new THREE.Color(T.fogColor));
    this.scene.fog.density = T.fogDensity * W.fogMul;

    // sun direction from elevation/azimuth
    const el = THREE.MathUtils.degToRad(T.sunElevation), az = THREE.MathUtils.degToRad(T.sunAzimuth);
    const r = 400; this.sun.position.set(r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
    this.sun.intensity = T.sunIntensity * W.sunMul; this.sun.visible = T.sunElevation > -2;
    this.moon.intensity = (T.moonIntensity || 0); this.moon.visible = T.stars;
    this.ambient.intensity = T.ambient * W.ambientMul; this.hemi.intensity = 0.4 * W.ambientMul;
    this.renderer.toneMappingExposure = (T.exposure || 1) * (W.rain ? 0.95 : 1);

    // precipitation
    const rain = W.rain > 0, snow = W.snow > 0;
    this.precip.visible = rain || snow;
    this.precip.material.color.set(snow ? 0xffffff : 0xaac4e6); this.precip.material.size = snow ? 2.4 : 1.2;
    this.precip.material.opacity = snow ? 0.85 : 0.7;
    this._snow = snow; this._rainRate = W.rain; this._snowRate = W.snow;
    this._lightning = W.lightning;
  }

  update(dt, camera) {
    if (this.autoCycle) {
      this.clock += dt;
      const order = ['night', 'dawn', 'morning', 'noon', 'eve', 'dusk'];
      const idx = Math.floor((this.clock / (this.dayLength / order.length)) % order.length);
      const key = order[idx]; if (key !== this.time) { this.time = key; this.apply(); }
    }
    // precipitation motion + recenter on camera
    if (this.precip.visible) {
      const arr = this.precip.geometry.attributes.position.array; const fall = (this._snow ? 12 : 140) * dt;
      for (let i = 0; i < this.precipN; i++) {
        arr[i * 3 + 1] -= fall * (this._snow ? 1 : 1) * (this._snow ? (0.6 + (i % 5) * 0.1) : 1);
        if (this._snow) arr[i * 3] += Math.sin(this.clock + i) * dt * 2;
        if (arr[i * 3 + 1] < 0) { arr[i * 3 + 1] = this.precipTop; arr[i * 3] = (Math.random() - 0.5) * this.precipArea + camera.position.x; arr[i * 3 + 2] = (Math.random() - 0.5) * this.precipArea + camera.position.z; }
      }
      this.precip.geometry.attributes.position.needsUpdate = true;
      this.precip.position.set(camera.position.x, camera.position.y - 60, camera.position.z);
      // lightning flash
      if (this._lightning && Math.random() < dt * 0.4) { const a = this.ambient.intensity; this.ambient.intensity = 1.2; setTimeout(() => { this.ambient.intensity = a; }, 90); }
    }
  }
}
