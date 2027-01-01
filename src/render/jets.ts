import * as THREE from 'three';
import type { V3 } from './meshBuilder';

/** Pramínek vody: teče obloukem z bodu a do bodu b a up je, o kolik se vzepne. */
export interface Jet { a: V3; b: V3; up: number }

/** Kolik kapek najednou letí v jednom prameni. */
const DROPS = 3;
const MAX = 900;
export const arcAt = ({ a, b, up }: Jet, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
/** Kde je kapka i v čase time; 0 = u chrliče, 1 = u hladiny. */
export const dropAt = (time: number, i: number, k: number): number => (((time * 1.1 + i * 0.37 + k / DROPS) % 1) + 1) % 1;
/** Kruh na hladině se rozbíhá a pak začne znovu. */
export const ringAt = (time: number, i: number): number => (((time * 0.8 + i * 0.41) % 1) + 1) % 1;

/** Jednoduchý pohyb vody v kašnách: kapky letí po oblouku a na hladině se od nich rozbíhají kruhy. Používá ho klasická hra i křivá síť. */
export class JetView {
  readonly group = new THREE.Group();
  private readonly drops: THREE.InstancedMesh;
  private readonly rings: THREE.InstancedMesh;
  private jets: readonly Jet[] = [];

  constructor(mat: THREE.Material) {
    const colored = (g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry => {
      const flat = g.index ? g.toNonIndexed() : g;
      const n = flat.getAttribute('position').count;
      const c = new THREE.Color(hex);
      flat.deleteAttribute('uv');
      flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
      return flat;
    };
    this.drops = new THREE.InstancedMesh(colored(new THREE.OctahedronGeometry(1, 0), '#dff2fa'), mat, MAX * DROPS);
    this.rings = new THREE.InstancedMesh(colored(new THREE.RingGeometry(0.78, 1, 12).rotateX(-Math.PI / 2), '#b9dfee'), mat, MAX);
    for (const m of [this.drops, this.rings]) { m.count = 0; m.frustumCulled = false; this.group.add(m); }
  }

  get count(): number { return this.jets.length; }
  show(jets: readonly Jet[]): void {
    this.jets = jets.slice(0, MAX);
    this.drops.count = this.jets.length * DROPS;
    this.rings.count = this.jets.length;
    this.group.visible = this.jets.length > 0;
  }

  /** Posune vodu na čas v sekundách. */
  update(time: number): void {
    if (this.jets.length === 0) return;
    const m = new THREE.Matrix4();
    this.jets.forEach((j, i) => {
      for (let k = 0; k < DROPS; k++) {
        const t = dropAt(time, i, k);
        const p = arcAt(j, t);
        const r = 0.015 * (0.75 + 0.35 * t);
        this.drops.setMatrixAt(i * DROPS + k, m.makeScale(r, r * 1.7, r).setPosition(...p));
      }
      const t = ringAt(time, i);
      const r = 0.012 + 0.05 * t;
      this.rings.setMatrixAt(i, m.makeScale(r, 1, r).setPosition(j.b[0], j.b[1] + 0.004 - 0.006 * t * t, j.b[2]));
    });
    this.drops.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = true;
  }
}
