import * as THREE from 'three';
import type { Crash, Missile, Shot } from '../sim/army/battle';
import type { At } from '../sim/army/field';
import { flight } from '../sim/army/shooting';
import { arrow } from './unitParts';

/** Letící a zabodnuté šípy a šipky a obrysy míst, kam se oddíl postaví. Společné oběma mapám. */
const MOST = 400;
const PLACES = 150;

export class Shots {
  readonly group = new THREE.Group();
  private readonly kinds: Record<Shot['missile'], THREE.InstancedMesh>;
  private readonly flames: THREE.InstancedMesh;
  private readonly dust: THREE.InstancedMesh;
  private readonly places: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly away = new THREE.Vector3();
  private any = false;

  constructor(prepare: <M extends THREE.Material>(m: M) => M = (m) => m) {
    const wood = prepare(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const make = (g: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(g, mat, n); o.count = 0; o.frustumCulled = false; this.group.add(o); return o; };
    this.kinds = { sip: make(arrow('sip'), wood, MOST), sipka: make(arrow('sipka'), wood, MOST), strela: make(arrow('sip', 0.62, true).scale(1, 2.4, 2.4), wood, 60), kamen: make(new THREE.DodecahedronGeometry(0.085), prepare(new THREE.MeshLambertMaterial({ color: '#8d8b86' })), 60) };
    this.flames = make(new THREE.ConeGeometry(0.035, 0.12, 6).rotateZ(Math.PI / 2).translate(-0.05, 0, 0), prepare(new THREE.MeshBasicMaterial({ color: '#ff9a2e' })), MOST);
    this.dust = make(new THREE.IcosahedronGeometry(0.07, 1), prepare(new THREE.MeshLambertMaterial({ color: '#ece0c4', transparent: true, opacity: 0.42, depthWrite: false })), MOST);
    // Kroužek pod nohama a šipka, kam se bude dívat.
    const at: number[] = [];
    const n = 16;
    for (let i = 0; i < n; i++) { const [a, b] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2]; const p = (f: number, r: number): number[] => [Math.cos(f) * r, 0, Math.sin(f) * r]; at.push(...p(a, 0.075), ...p(b, 0.105), ...p(a, 0.105), ...p(a, 0.075), ...p(b, 0.075), ...p(b, 0.105)); }
    at.push(0.12, 0, -0.05, 0.12, 0, 0.05, 0.19, 0, 0);
    this.places = make(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)), prepare(new THREE.MeshBasicMaterial({ color: '#ffe27a', depthTest: false, transparent: true, opacity: 0.85, side: THREE.DoubleSide })), PLACES);
    this.places.renderOrder = 4;
  }

  /** Vrátí true, dokud je na co se dívat. */
  update({ shots, crashes }: { shots: readonly Shot[]; crashes: readonly Crash[] }): boolean {
    if (shots.length + crashes.length === 0 && !this.any) return false;
    this.any = shots.length + crashes.length > 0;
    // Prach a drny kolem místa nárazu.
    this.dust.count = 0;
    for (const { at, age } of crashes) for (let i = 0; i < 7 && this.dust.count < MOST; i++) {
      const [f, t] = [i * 2.4 + at.x * 9, age / 0.6];
      const r = 0.06 + 0.26 * Math.sqrt(t);
      this.dust.setMatrixAt(this.dust.count++, this.m.compose(this.away.set(at.x + Math.cos(f) * r, at.h + 0.05 + 0.16 * t, at.y + Math.sin(f) * r), this.q.identity(), new THREE.Vector3().setScalar(Math.max(0.01, (0.5 + t) * (1 - t) * 1.5))));
    }
    this.dust.instanceMatrix.needsUpdate = true;
    const count: Record<Missile | 'flames', number> = { sip: 0, sipka: 0, strela: 0, kamen: 0, flames: 0 };
    for (const o of shots) {
      if (count[o.missile] >= this.kinds[o.missile].instanceMatrix.count) continue;
      const t = Math.min(1, o.age / o.time);
      const at = (k: number): THREE.Vector3 => new THREE.Vector3(o.from.x + (o.to.x - o.from.x) * k, flight(o.from, o.to, o.arc, k), o.from.y + (o.to.y - o.from.y) * k);
      const back = Math.max(0, t - 0.03);
      const now = at(t);
      const way = now.clone().sub(at(back)).normalize();
      // Zásah zmizí v těle, mine zůstane zabodnuté špičkou v zemi.
      this.q.setFromUnitVectors(FORWARD, way);
      this.m.compose(now, this.q, ONE);
      this.kinds[o.missile].setMatrixAt(count[o.missile]++, this.m);
      if (o.flame && t < 1 && count.flames < MOST) this.flames.setMatrixAt(count.flames++, this.m);
    }
    for (const k of Object.keys(this.kinds) as Missile[]) { this.kinds[k].count = count[k]; this.kinds[k].instanceMatrix.needsUpdate = true; }
    this.flames.count = count.flames;
    this.flames.instanceMatrix.needsUpdate = true;
    return true;
  }

  /** Obrysy míst, kam se kdo postaví; prázdný seznam je schová. */
  show(list: readonly At[], facing: number | null): void {
    this.places.count = Math.min(PLACES, list.length);
    this.q.setFromAxisAngle(UP, -(facing ?? 0));
    for (let i = 0; i < this.places.count; i++) { const p = list[i]!; this.places.setMatrixAt(i, this.m.compose(this.away.set(p.x, p.h + 0.035, p.y), this.q, ONE)); }
    this.places.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { for (const o of [...Object.values(this.kinds), this.flames, this.dust, this.places]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } }
}
const FORWARD = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
