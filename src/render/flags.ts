import * as THREE from 'three';
import type { SideRule } from '../sim/rules';
import { MeshBuilder } from './meshBuilder';
import { TIMBER } from './houseParts';

/** Jedna vlajka na žerdi; side null = budovu nikdo nedrží, visí na půl žerdi nebarvená. */
export interface Flag { x: number; y: number; z: number; side: number | null; size: number }

const [POLE, LONG, TALL] = [0.86, 0.44, 0.29];
const [NX, NY] = [22, 14];

/** Leží bod látky (u od žerdi, v shora, obojí 0 až 1) na znaku strany? */
export function onEmblem(kind: SideRule['emblem'], u: number, v: number): boolean {
  const [x, y] = [(u - 0.5) * (LONG / TALL), v - 0.5];
  switch (kind) {
    case 'pruh': return Math.abs(y) < 0.14;
    case 'kriz': return Math.abs(y) < 0.11 || Math.abs(x + 0.18) < 0.11;
    case 'krokev': { const d = 0.62 - Math.abs(y) * 1.1 - u; return d > 0 && d < 0.24; }
    case 'kosoctverec': return Math.abs(x) * 0.8 + Math.abs(y) < 0.36;
  }
}

/** Vlajky na budovách, na rovné mapě i na křivé síti stejné. Látka je společná, takže vlnění stojí jeden výpočet pro všechny. */
export class Flags {
  readonly group = new THREE.Group();
  private readonly cloth: THREE.BufferAttribute;
  private readonly normal: THREE.BufferAttribute;
  private cloths: THREE.BufferGeometry[] = [];
  private readonly pole: THREE.BufferGeometry;
  private readonly mat: THREE.MeshLambertMaterial;
  private readonly depth: THREE.MeshDepthMaterial;
  private items: Flag[] = [];
  private turn = 0.5;
  private last = 0;
  /** Kam vlna došla; přičítá se, aby změna větru látkou netrhla. */
  private flow = 0;

  /** prepare upraví materiál pro danou mapu. */
  constructor(private readonly sides: () => readonly SideRule[], prepare: <M extends THREE.Material>(m: M) => M = (m) => m) {
    this.mat = prepare(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.depth = prepare(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
    const b = new MeshBuilder();
    b.branch([0, -0.12, 0], [0, POLE, 0], 0.014, 0.01, TIMBER, 5);
    b.blob(0, POLE + 0.012, 0, 0.022, 0.022, 0.022, 0, 1, new THREE.Color('#e0b84c'), 0);
    this.pole = b.build();
    const n = NX * NY * 6;
    this.cloth = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.normal = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.wave(0);
  }
  /** Látky všech stran a poslední nebarvená; vzniknou, až když je budova poprvé potřebuje. */
  private sew(): void {
    const n = NX * NY * 6;
    const paint = (at: (u: number, v: number) => THREE.Color): THREE.BufferGeometry => {
      const col = new Float32Array(n * 3);
      let k = 0;
      for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) { const c = at((i + 0.5) / NX, (j + 0.5) / NY); for (let q = 0; q < 6; q++) { c.toArray(col, k); k += 3; } }
      return new THREE.BufferGeometry().setAttribute('position', this.cloth).setAttribute('normal', this.normal).setAttribute('color', new THREE.BufferAttribute(col, 3));
    };
    this.cloths = this.sides().map((s) => { const [a, m] = [new THREE.Color(s.color), new THREE.Color(s.mark)]; return paint((u, v) => (onEmblem(s.emblem, u, v) ? m : a)); });
    const [linen, seam] = [new THREE.Color('#cfc6ae'), new THREE.Color('#b9ae92')];
    this.cloths.push(paint((_, v) => (Math.abs(v - 0.5) > 0.42 ? seam : linen)));
  }

  /** Rozestaví vlajky; vrátí true, když se něco změnilo. */
  set(items: Flag[]): boolean {
    if (JSON.stringify(items) === JSON.stringify(this.items)) return false;
    this.items = items;
    if (items.length > 0 && this.cloths.length === 0) this.sew();
    this.group.clear();
    for (const f of items) {
      const root = new THREE.Group();
      root.position.set(f.x, f.y, f.z);
      root.scale.setScalar(f.size);
      const cloth = new THREE.Mesh(f.side === null ? this.cloths.at(-1)! : this.cloths[f.side]!, this.mat);
      cloth.position.y = f.side === null ? POLE * 0.62 : POLE - 0.02;
      const pole = new THREE.Mesh(this.pole, this.mat);
      for (const m of [cloth, pole]) { m.castShadow = true; m.customDepthMaterial = this.depth; m.frustumCulled = false; root.add(m); }
      root.rotation.y = this.turn;
      this.group.add(root);
    }
    return true;
  }

  /** Vlnění a směr podle větru (síla 0 až 1 a kam fouká). Za bezvětří látka jen klidně visí od žerdi. */
  update(time: number, wind: readonly [number, number]): boolean {
    if (this.items.length === 0) return false;
    const force = Math.hypot(...wind);
    this.turn = force > 0.01 ? -Math.atan2(wind[1], wind[0]) : 0.5;
    for (const c of this.group.children) c.rotation.y = this.turn;
    this.flow += Math.min(0.1, Math.max(0, time - this.last)) * (2 + 7 * force);
    this.last = time;
    this.wave(force);
    return true;
  }
  private wave(force: number): void {
    const [swing, sag] = [0.02 + 0.045 * force, 0.1 * (1 - Math.min(1, force * 2))];
    const phase = (u: number, v: number): number => u * 7 - this.flow + v * 0.8;
    const bend = (u: number, v: number): number => Math.sin(phase(u, v)) * swing * u;
    const put = (k: number, u: number, v: number): void => {
      this.cloth.setXYZ(k, u * LONG * (1 - sag * 0.6 * u), -v * TALL - sag * u * u, bend(u, v));
      const slope = (bend(u + 0.01, v) - bend(u - 0.01, v)) / (0.02 * LONG);
      const l = Math.hypot(slope, 1);
      this.normal.setXYZ(k, -slope / l, 0, 1 / l);
    };
    let k = 0;
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
      const [u0, u1, v0, v1] = [i / NX, (i + 1) / NX, j / NY, (j + 1) / NY];
      for (const [u, v] of [[u0, v0], [u0, v1], [u1, v1], [u0, v0], [u1, v1], [u1, v0]] as const) put(k++, u, v);
    }
    this.cloth.needsUpdate = this.normal.needsUpdate = true;
  }

  dispose(): void { for (const g of [this.pole, ...this.cloths]) g.dispose(); this.mat.dispose(); this.depth.dispose(); }
}
