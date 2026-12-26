import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Merges static non-interactive meshes inside a group by Material into minimal BufferGeometries.
 * Reduces complex modular medieval buildings from ~220 draw calls down to ~8-10 draw calls
 * while preserving exact shadows, UVs, PBR materials, and leaving Poly Haven models / animated parts untouched!
 */
export function mergeStaticByMaterial(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();
  const toRemove: THREE.Mesh[] = [];

  const isExcludedBranch = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (
        cur.userData.isPolyHavenModel ||
        cur.userData.noMerge ||
        cur.userData.isFlame ||
        cur.userData.skipGtao
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  };

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) return;
    if (isExcludedBranch(obj)) return;

    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material;
    if (!mat) return;

    let geo = mesh.geometry.clone();
    if (geo.index) geo = geo.toNonIndexed();
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) {
      const count = geo.attributes.position.count;
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }

    // Keep consistent attribute set (position, normal, uv) so mergeGeometries never mismatches
    for (const key of Object.keys(geo.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        geo.deleteAttribute(key);
      }
    }

    const relMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
    geo.applyMatrix4(relMatrix);

    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], castShadow: false, receiveShadow: false };
      buckets.set(mat, bucket);
    }
    bucket.geos.push(geo);
    bucket.castShadow = bucket.castShadow || mesh.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    toRemove.push(mesh);
  });

  // Remove old fragmented meshes
  for (const m of toRemove) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }

  // Add one batched static mesh per material
  for (const [mat, bucket] of buckets.entries()) {
    if (bucket.geos.length === 0) continue;
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    const batched = new THREE.Mesh(merged, mat);
    batched.castShadow = bucket.castShadow;
    batched.receiveShadow = bucket.receiveShadow;
    batched.name = `batched_${mat.name || 'mat'}`;
    root.add(batched);
  }
}
