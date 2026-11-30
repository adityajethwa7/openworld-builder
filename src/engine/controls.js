import * as THREE from 'three';

// GTA-style controller: pointer-lock first-person/fly + optional vehicle + orbit fallback.
export class GTAControls {
  constructor(camera, dom, getGroundY) {
    this.camera = camera; this.dom = dom; this.getGroundY = getGroundY;
    this.mode = 'orbit'; // 'orbit' | 'fly' | 'walk' | 'vehicle'
    this.keys = {}; this.yaw = 0; this.pitch = 0; this.speed = 40; this.sprint = 2.2;
    this.pos = camera.position.clone(); this.vel = new THREE.Vector3();
    this.locked = false;
    // orbit
    this.orbitTarget = new THREE.Vector3(0, 10, 0); this.orbitDist = 260; this.orbitYaw = 0.6; this.orbitPitch = 0.5; this._drag = null;
    // vehicle
    this.vehicleSpeed = 0; this.vehicleYaw = 0; this.vehiclePos = new THREE.Vector3();
    this._bind();
    this.applyOrbit();
  }

  _bind() {
    document.addEventListener('keydown', (e) => { this.keys[e.code] = true; if (e.code === 'KeyF') this.toggleFly(); if (e.code === 'KeyV') this.toggleVehicle(); });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    this.dom.addEventListener('click', () => { if (this.mode !== 'orbit') this.lock(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.dom; });
    document.addEventListener('mousemove', (e) => {
      if (this.locked && this.mode !== 'orbit') {
        const s = 0.0022;
        if (this.mode === 'vehicle') { /* mouse not needed for vehicle */ }
        else { this.yaw -= e.movementX * s; this.pitch -= e.movementY * s; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch)); }
      } else if (this._drag && this.mode === 'orbit') {
        this.orbitYaw -= e.movementX * 0.005; this.orbitPitch -= e.movementY * 0.005; this.orbitPitch = Math.max(0.05, Math.min(1.45, this.orbitPitch)); this.applyOrbit();
      }
    });
    this.dom.addEventListener('mousedown', (e) => { if (this.mode === 'orbit') this._drag = { x: e.clientX, y: e.clientY }; });
    document.addEventListener('mouseup', () => { this._drag = null; });
    this.dom.addEventListener('wheel', (e) => { if (this.mode === 'orbit') { this.orbitDist = Math.max(20, Math.min(2000, this.orbitDist * (1 + Math.sign(e.deltaY) * 0.1))); this.applyOrbit(); } }, { passive: true });
  }

  lock() { this.dom.requestPointerLock?.(); }
  enterPointerLock() { if (this.mode === 'orbit') this.setMode('fly'); this.lock(); }

  toggleFly() { if (this.mode === 'vehicle') return; this.setMode(this.mode === 'fly' ? 'walk' : 'fly'); }
  toggleVehicle() {
    if (this.mode === 'vehicle') { this.setMode('walk'); }
    else { this.vehiclePos.copy(this.pos); this.vehicleYaw = this.yaw; this.setMode('vehicle'); }
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'orbit') { this.applyOrbit(); }
    else { this.pos.copy(this.camera.position); }
  }

  applyOrbit() {
    const x = this.orbitTarget.x + this.orbitDist * Math.cos(this.orbitPitch) * Math.sin(this.orbitYaw);
    const y = this.orbitTarget.y + this.orbitDist * Math.sin(this.orbitPitch);
    const z = this.orbitTarget.z + this.orbitDist * Math.cos(this.orbitPitch) * Math.cos(this.orbitYaw);
    this.camera.position.set(x, y, z); this.camera.lookAt(this.orbitTarget);
  }

  update(dt) {
    if (this.mode === 'orbit') return;
    const k = this.keys;
    const fwd = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.sin(this.yaw + Math.PI / 2), 0, Math.cos(this.yaw + Math.PI / 2));

    if (this.mode === 'vehicle') {
      const accel = (k['KeyW'] || k['ArrowUp']) ? 1 : (k['KeyS'] || k['ArrowDown']) ? -0.6 : 0;
      this.vehicleSpeed += accel * 30 * dt; this.vehicleSpeed *= 0.96; this.vehicleSpeed = Math.max(-15, Math.min(45, this.vehicleSpeed));
      const turn = ((k['KeyA'] || k['ArrowLeft']) ? 1 : 0) - ((k['KeyD'] || k['ArrowRight']) ? 1 : 0);
      this.vehicleYaw += turn * dt * 1.6 * (this.vehicleSpeed / 10 || 0.2);
      const dir = new THREE.Vector3(Math.sin(this.vehicleYaw), 0, Math.cos(this.vehicleYaw));
      this.vehiclePos.addScaledVector(dir, this.vehicleSpeed * dt);
      const gy = this.getGroundY(this.vehiclePos.x, this.vehiclePos.z);
      // camera chase
      const camPos = this.vehiclePos.clone().add(new THREE.Vector3(-dir.x * 12, 6, -dir.z * 12));
      camPos.y = gy + 6; this.camera.position.lerp(camPos, 0.1);
      this.camera.lookAt(this.vehiclePos.x, gy + 1.5, this.vehiclePos.z);
      this.pos.copy(this.vehiclePos); this.pos.y = gy + 1.2; return;
    }

    // fly / walk
    let move = new THREE.Vector3();
    if (k['KeyW'] || k['ArrowUp']) move.add(fwd);
    if (k['KeyS'] || k['ArrowDown']) move.sub(fwd);
    if (k['KeyA'] || k['ArrowLeft']) move.sub(right);
    if (k['KeyD'] || k['ArrowRight']) move.add(right);
    if (this.mode === 'fly') {
      if (k['Space']) move.y += 1; if (k['ControlLeft'] || k['ControlRight']) move.y -= 1;
    }
    const sprint = (k['ShiftLeft'] || k['ShiftRight']) ? this.sprint : 1;
    move.normalize().multiplyScalar(this.speed * sprint * dt);
    this.pos.add(move);
    // orient
    const dir = new THREE.Vector3(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.pos.clone().add(dir));
    // ground clamp for walk
    if (this.mode === 'walk') { const gy = this.getGroundY(this.pos.x, this.pos.z) + 1.7; this.pos.y = gy; this.camera.position.y = gy; }
  }

  headingDeg() {
    if (this.mode === 'vehicle') return ((THREE.MathUtils.radToDeg(this.vehicleYaw) % 360) + 360) % 360;
    return ((-THREE.MathUtils.radToDeg(this.yaw) % 360) + 360) % 360;
  }
}
