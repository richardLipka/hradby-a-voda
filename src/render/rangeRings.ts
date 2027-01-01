import * as THREE from 'three';
import type { Edge } from '../sim/army/ranges';

/** Barvy obrysů dostřelu; stejné má vysvětlivka v panelu. */
export const RANGE_COLORS = { least: '#ff5a47', aimed: '#7dff5c', far: '#ffc22e' } as const;
const WIDE = 0.045;

/** Obrysy dostřelu vybraných střelců a strojů, položené na terén. Největší dostřel je čárkovaný. */
export class RangeRings {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  constructor(prepare: <M extends THREE.Material>(m: M) => M = (m) => m) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), prepare(new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true, opacity: 0.85, side: THREE.DoubleSide })));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }
  show(edges: readonly Edge[]): void {
    const [at, color]: [number[], number[]] = [[], []];
    edges.forEach(({ zone, a, b }, i) => {
      if (zone === 'far' && i % 3 === 2) return;
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [nx, nz] = [(-(b.y - a.y) / d) * WIDE, ((b.x - a.x) / d) * WIDE];
      const p = (q: Edge['a'], s: number): number[] => [q.x + nx * s, q.h + 0.05, q.y + nz * s];
      at.push(...p(a, -1), ...p(b, -1), ...p(b, 1), ...p(a, -1), ...p(b, 1), ...p(a, 1));
      const c = new THREE.Color(RANGE_COLORS[zone]);
      for (let k = 0; k < 6; k++) color.push(c.r, c.g, c.b);
    });
    this.mesh.geometry.dispose();
    this.mesh.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    this.mesh.visible = at.length > 0;
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
