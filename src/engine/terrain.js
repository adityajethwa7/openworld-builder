import * as THREE from 'three';

export function buildTerrainMesh(terrain) {
  const { extent, resolution, heights, baseElevation = 0 } = terrain;
  const geo = new THREE.PlaneGeometry(extent, extent, resolution - 1, resolution - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  // PlaneGeometry after rotateX has vertices ordered row by row; match heightfield grid.
  for (let j = 0; j < resolution; j++) {
    for (let i = 0; i < resolution; i++) {
      const idx = j * resolution + i;
      pos.setY(idx, (heights[idx] ?? baseElevation));
    }
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a6b3a, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}

// bilinear height sample at local (x,z)
export function sampleHeight(terrain, x, z) {
  const { extent, resolution, heights, baseElevation = 0 } = terrain;
  const half = extent / 2;
  const u = ((x + half) / extent) * (resolution - 1);
  const v = ((z + half) / extent) * (resolution - 1);
  const i = Math.max(0, Math.min(resolution - 2, Math.floor(u)));
  const j = Math.max(0, Math.min(resolution - 2, Math.floor(v)));
  const fu = u - i, fv = v - j;
  const h = (a, b) => heights[b * resolution + a] ?? baseElevation;
  return h(i, j) * (1 - fu) * (1 - fv) + h(i + 1, j) * fu * (1 - fv) + h(i, j + 1) * (1 - fu) * fv + h(i + 1, j + 1) * fu * fv;
}
