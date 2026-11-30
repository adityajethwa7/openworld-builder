import * as THREE from 'three';

// Simple articulated character avatar (capsule body + head + limbs), no external assets.
export function createCharacter() {
  const g = new THREE.Group(); g.name = 'character';
  const skin = new THREE.MeshStandardMaterial({ color: 0xd9a679, roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.7 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x33384a, roughness: 0.8 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0x222, roughness: 0.6 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.55, 4, 8), shirt); torso.position.y = 1.15; torso.castShadow = true; g.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), skin); head.position.y = 1.78; head.castShadow = true; g.add(head);
  // nose/facing indicator
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 6), skin); nose.position.set(0, 1.78, 0.22); nose.rotation.x = Math.PI / 2; g.add(nose);

  const armGeo = new THREE.CapsuleGeometry(0.09, 0.45, 4, 6);
  const legGeo = new THREE.CapsuleGeometry(0.11, 0.5, 4, 6);
  const armL = new THREE.Mesh(armGeo, shirt); armL.position.set(-0.34, 1.15, 0); g.add(armL);
  const armR = new THREE.Mesh(armGeo, shirt); armR.position.set(0.34, 1.15, 0); g.add(armR);
  const legL = new THREE.Mesh(legGeo, pants); legL.position.set(-0.13, 0.42, 0); g.add(legL);
  const legR = new THREE.Mesh(legGeo, pants); legR.position.set(0.13, 0.42, 0); g.add(legR);
  const footL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), shoe); footL.position.set(-0.13, 0.06, 0.04); g.add(footL);
  const footR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.24), shoe); footR.position.set(0.13, 0.06, 0.04); g.add(footR);

  g.userData = { armL, armR, legL, legR, _phase: 0 };
  return g;
}

// simple walk-cycle animation
export function animateCharacter(ch, speed, dt) {
  const u = ch.userData; u._phase += dt * (4 + speed * 1.5);
  const swing = Math.sin(u._phase) * Math.min(0.5, 0.15 + speed * 0.05);
  u.armL.rotation.x = swing; u.armR.rotation.x = -swing; u.legL.rotation.x = -swing; u.legR.rotation.x = swing;
}
