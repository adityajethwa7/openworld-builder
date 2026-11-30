import * as THREE from 'three';

// Character controller: a visible avatar, proper WASD movement + mouse-look + SPACE JUMP,
// gravity, ground clamping, simple AABB collision. Mouse is used ONLY for view (pointer-lock),
// never for movement; a keyboard-only mode disables the mouse entirely.
//
// Scheme (default): pointer-lock; MOUSE -> look; WASD -> move; SHIFT sprint; SPACE jump.
// keyboardOnly: no mouse; ARROW keys / Q,E turn; WASD move; SPACE jump.

export class GTAControls {
  constructor(camera, dom, getGroundY) {
    this.camera = camera; this.dom = dom; this.getGroundY = getGroundY;
    this.mode = 'orbit'; // 'orbit' | 'walk' | 'fly' | 'vehicle'
    this.keys = {};
    this.locked = false;
    this.keyboardOnly = false;

    // character
    this.pos = camera.position.clone(); this.pos.y = 0;
    this.velY = 0; this.onGround = true; this.characterYaw = 0;
    this.walkSpeed = 4.5; this.sprintMul = 1.7; this.jumpSpeed = 8.0; this.gravity = -22;
    this.eyeHeight = 1.7;

    // camera orbit around character
    this.yaw = 0.4; this.pitch = 0.25; this.orbitDist = 7;
    this.flySpeed = 24;

    // orbit (building inspect) fallback
    this.orbitTarget = new THREE.Vector3(0, 10, 0); this.orbitYaw = 0.6; this.orbitPitch = 0.5; this.orbitCamDist = 260; this._drag = null;

    // vehicle
    this.vehicleSpeed = 0; this.vehicleYaw = 0; this.vehiclePos = new THREE.Vector3();

    this.colliders = []; // {x,z,w,d,base,h}
    this._bind();
    this.applyOrbit();
  }

  // ---- collision data ----
  setColliders(list) { this.colliders = list || []; }

  // ---- input ----
  _bind() {
    document.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'Space') e.preventDefault();
      if (e.code === 'KeyF') this.toggleFly();
      if (e.code === 'KeyV') this.toggleVehicle();
    });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });

    this.dom.addEventListener('click', () => { if (this.mode !== 'orbit' && !this.keyboardOnly) this.lock(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.dom; });

    document.addEventListener('mousemove', (e) => {
      if (this.keyboardOnly) return; // disable mouse
      if (this.locked && this.mode !== 'orbit') {
        const s = 0.0022;
        this.yaw -= e.movementX * s; this.pitch -= e.movementY * s;
        this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch));
      } else if (this._drag && this.mode === 'orbit') {
        this.orbitYaw -= e.movementX * 0.005; this.orbitPitch -= e.movementY * 0.005;
        this.orbitPitch = Math.max(0.05, Math.min(1.45, this.orbitPitch)); this.applyOrbit();
      }
    });
    this.dom.addEventListener('mousedown', (e) => { if (this.mode === 'orbit') this._drag = { x: e.clientX, y: e.clientY }; });
    document.addEventListener('mouseup', () => { this._drag = null; });
    this.dom.addEventListener('wheel', (e) => { if (this.mode === 'orbit') { this.orbitCamDist = Math.max(20, Math.min(2000, this.orbitCamDist * (1 + Math.sign(e.deltaY) * 0.1))); this.applyOrbit(); } }, { passive: true });
  }

  lock() { if (!this.keyboardOnly) { try { this.dom.requestPointerLock?.(); } catch { /* pointer-lock needs a real user gesture; harmless */ } } }
  enterPointerLock() { if (this.mode === 'orbit') this.setMode('walk'); if (!this.keyboardOnly) this.lock(); else this._placeCam(); }
  setKeyboardOnly(v) { this.keyboardOnly = v; if (v && document.pointerLockElement === this.dom) document.exitPointerLock(); }

  toggleFly() { if (this.mode === 'vehicle') return; this.setMode(this.mode === 'fly' ? 'walk' : 'fly'); }
  toggleVehicle() { if (this.mode === 'vehicle') this.setMode('walk'); else { this.vehiclePos.copy(this.pos); this.vehicleYaw = this.characterYaw; this.setMode('vehicle'); } }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'orbit') this.applyOrbit();
    else this._placeCam();
  }

  _placeCam() { this.pos.y = this.getGroundY(this.pos.x, this.pos.z); this.velY = 0; }

  // ---- orbit fallback (inspect) ----
  applyOrbit() {
    const x = this.orbitTarget.x + this.orbitCamDist * Math.cos(this.orbitPitch) * Math.sin(this.orbitYaw);
    const y = this.orbitTarget.y + this.orbitCamDist * Math.sin(this.orbitPitch);
    const z = this.orbitTarget.z + this.orbitCamDist * Math.cos(this.orbitPitch) * Math.cos(this.orbitYaw);
    this.camera.position.set(x, y, z); this.camera.lookAt(this.orbitTarget);
  }

  // ---- main update ----
  update(dt) {
    // keyboard turning (always available; required in keyboardOnly mode)
    const turn = ((this.keys['ArrowLeft'] || this.keys['KeyQ']) ? 1 : 0) - ((this.keys['ArrowRight'] || this.keys['KeyE']) ? 1 : 0);
    if (turn) this.yaw += turn * dt * 1.8;

    if (this.mode === 'orbit') return;

    if (this.mode === 'vehicle') { this._updateVehicle(dt); return; }

    // movement intent relative to camera yaw
    const k = this.keys;
    const fwd = (k['KeyW'] || k['ArrowUp'] ? 1 : 0) - (k['KeyS'] || k['ArrowDown'] ? 1 : 0);
    const strafe = (k['KeyD'] ? 1 : 0) - (k['KeyA'] ? 1 : 0);
    const sprint = (k['ShiftLeft'] || k['ShiftRight']) ? this.sprintMul : 1;

    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let mx = (sin * fwd + cos * strafe);
    let mz = (cos * fwd - sin * strafe);
    const len = Math.hypot(mx, mz); if (len > 0) { mx /= len; mz /= len; }

    if (this.mode === 'fly') {
      const speed = this.flySpeed * sprint * dt;
      this.pos.x += mx * speed; this.pos.z += mz * speed;
      const up = (k['Space'] ? 1 : 0) - ((k['ControlLeft'] || k['ControlRight']) ? 1 : 0);
      this.pos.y += up * speed;
      this.characterYaw = Math.atan2(mx, mz);
      this._placeCamKeep(); this._thirdPersonCam(); return;
    }

    // WALK with gravity + jump + collision
    const speed = this.walkSpeed * sprint * dt;
    let nx = this.pos.x + mx * speed; let nz = this.pos.z + mz * speed;
    if (len > 0) this.characterYaw = Math.atan2(mx, mz);

    // horizontal collision resolve vs AABBs
    const resolved = this._collide(nx, nz, this.pos.x, this.pos.z);
    nx = resolved.x; nz = resolved.z;
    this.pos.x = nx; this.pos.z = nz;

    // vertical: gravity + jump
    const groundY = this.getGroundY(this.pos.x, this.pos.z);
    if (k['Space'] && this.onGround) { this.velY = this.jumpSpeed; this.onGround = false; }
    this.velY += this.gravity * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= groundY) { this.pos.y = groundY; this.velY = 0; this.onGround = true; } else this.onGround = false;
    // also collide head/feet with building tops minimally: don't fall through ground inside footprints handled by groundY

    this._thirdPersonCam();
  }

  _placeCamKeep() {}

  _thirdPersonCam() {
    const target = new THREE.Vector3(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z);
    const dist = this.orbitDist;
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const camPos = new THREE.Vector3(
      target.x - Math.sin(this.yaw) * cp * dist,
      target.y + sp * dist + 0.5,
      target.z - Math.cos(this.yaw) * cp * dist,
    );
    // keep camera above ground
    const g = this.getGroundY(camPos.x, camPos.z); if (camPos.y < g + 0.5) camPos.y = g + 0.5;
    this.camera.position.copy(camPos); this.camera.lookAt(target);
  }

  _updateVehicle(dt) {
    const k = this.keys;
    const accel = (k['KeyW'] || k['ArrowUp']) ? 1 : (k['KeyS'] || k['ArrowDown']) ? -0.6 : 0;
    this.vehicleSpeed += accel * 30 * dt; this.vehicleSpeed *= 0.96; this.vehicleSpeed = Math.max(-15, Math.min(45, this.vehicleSpeed));
    const turn = ((k['KeyA'] || k['ArrowLeft']) ? 1 : 0) - ((k['KeyD'] || k['ArrowRight']) ? 1 : 0);
    this.vehicleYaw += turn * dt * 1.6 * (Math.abs(this.vehicleSpeed) / 10 || 0.2);
    const dir = new THREE.Vector3(Math.sin(this.vehicleYaw), 0, Math.cos(this.vehicleYaw));
    const nx = this.vehiclePos.x + dir.x * this.vehicleSpeed * dt, nz = this.vehiclePos.z + dir.z * this.vehicleSpeed * dt;
    const r = this._collide(nx, nz, this.vehiclePos.x, this.vehiclePos.z); this.vehiclePos.x = r.x; this.vehiclePos.z = r.z;
    const gy = this.getGroundY(this.vehiclePos.x, this.vehiclePos.z); this.vehiclePos.y = gy;
    const camPos = this.vehiclePos.clone().add(new THREE.Vector3(-dir.x * 12, 6, -dir.z * 12)); camPos.y = gy + 6;
    this.camera.position.lerp(camPos, 0.1); this.camera.lookAt(this.vehiclePos.x, gy + 1.5, this.vehiclePos.z);
    this.pos.copy(this.vehiclePos); this.pos.y = gy + 1.2; this.characterYaw = this.vehicleYaw;
  }

  // simple AABB horizontal collision vs building footprints
  _collide(nx, nz, ox, oz) {
    const r = 0.4;
    let x = nx, z = nz;
    for (const c of this.colliders) {
      const halfW = c.w / 2 + r, halfD = c.d / 2 + r;
      const cx = c.x, cz = c.z;
      if (x > cx - halfW && x < cx + halfW && z > cz - halfD && z < cz + halfD) {
        // push out along smallest penetration axis relative to previous pos
        const fromX = ox <= cx - halfW || ox >= cx + halfW;
        const fromZ = oz <= cz - halfD || oz >= cz + halfD;
        const penX = halfW - Math.abs(x - cx); const penZ = halfD - Math.abs(z - cz);
        if (fromX && !fromZ) { x = ox; }
        else if (fromZ && !fromX) { z = oz; }
        else if (penX < penZ) { x = (x < cx ? cx - halfW : cx + halfW); }
        else { z = (z < cz ? cz - halfD : cz + halfD); }
      }
    }
    return { x, z };
  }

  headingDeg() {
    if (this.mode === 'vehicle') return ((THREE.MathUtils.radToDeg(this.vehicleYaw) % 360) + 360) % 360;
    const h = ((-THREE.MathUtils.radToDeg(this.yaw) % 360) + 360) % 360; return h;
  }

  // character facing (for avatar)
  characterFacingDeg() { return ((THREE.MathUtils.radToDeg(this.characterYaw) % 360) + 360) % 360; }
}
