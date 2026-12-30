import * as THREE from 'three';
import type { WaterSurface } from './waterSurface';

/** Šipky toku na hladině, jedna na čtverec. */
export class Arrows {
  readonly mesh: THREE.InstancedMesh;
  constructor(max: number) {
    this.mesh = new THREE.InstancedMesh(arrowGeometry(), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }), max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }
  /** Rozmístí šipky po hladině o w × h čtvercích. */
  update(surface: WaterSurface, w: number, h: number): void {
    let n = 0;
    const m = new THREE.Matrix4();
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const a = surface.arrow(x, y);
      if (!a) continue;
      const s = THREE.MathUtils.clamp(0.35 + a.speed * 0.35, 0.35, 0.95);
      const f = new THREE.Vector3(a.u, a.slope, a.v).normalize();
      const side = new THREE.Vector3(-a.v, 0, a.u);
      const up = new THREE.Vector3().crossVectors(side, f);
      m.makeBasis(f.multiplyScalar(s), up, side.multiplyScalar(s)).setPosition(a.x, a.h + 0.07, a.y);
      this.mesh.setMatrixAt(n++, m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
function arrowGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const p = [-0.45, 0.06, 0.1, 0.06, 0.1, -0.06, -0.45, -0.06, 0.1, 0.2, 0.45, 0, 0.1, -0.2];
  const v: number[] = [];
  for (const i of [0, 1, 2, 0, 2, 3, 4, 5, 6]) v.push(p[i * 2]!, 0, p[i * 2 + 1]!);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return g;
}
