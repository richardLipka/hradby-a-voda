import * as THREE from 'three';
import type { Blaze, Cloud, Crash, Missile, Shot } from '../sim/army/battle';
import type { Splash } from '../sim/army/chores';
import type { At } from '../sim/army/field';
import { flight } from '../sim/army/shooting';
import { MeshBuilder } from './meshBuilder';
import { RangeRings } from './rangeRings';
import { arrow, hex } from './unitParts';

/** Letící a zabodnuté šípy a šipky a obrysy míst, kam se oddíl postaví. Společné oběma mapám. */
const MOST = 400;
const PLACES = 150;
/** Mrtvá kráva letí nohama napřed. */
function cow(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  const [white, brown, pink] = [hex('#efe6d6'), hex('#8a5230'), hex('#d99a8c')];
  b.box(0, 0, 0.26, 0.13, -0.065, 0.07, white);
  b.box(0.05, 0, 0.1, 0.136, -0.03, 0.074, brown);
  b.box(-0.09, 0, 0.06, 0.134, -0.05, 0.03, brown);
  b.box(0.18, 0, 0.1, 0.085, 0.0, 0.085, brown);
  b.box(0.235, 0, 0.03, 0.07, 0.0, 0.045, pink);
  for (const z of [-0.045, 0.045]) { for (const x of [-0.1, 0.1]) b.box(x, z, 0.03, 0.03, -0.17, -0.06, white); b.box(0.17, z * 1.3, 0.02, 0.02, 0.085, 0.12, hex('#e8d9a8')); }
  return b.build();
}

export class Shots {
  readonly group = new THREE.Group();
  private readonly kinds: Record<Shot['missile'], THREE.InstancedMesh>;
  private readonly flames: THREE.InstancedMesh;
  private readonly dust: THREE.InstancedMesh;
  private readonly blaze: THREE.InstancedMesh;
  private readonly smoke: THREE.InstancedMesh;
  private readonly stink: THREE.InstancedMesh;
  private readonly water: THREE.InstancedMesh;
  private readonly steam: THREE.InstancedMesh;
  readonly rings: RangeRings;
  private readonly ropes: THREE.InstancedMesh;
  private clock = 0;
  private readonly places: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly away = new THREE.Vector3();
  private any = false;

  constructor(prepare: <M extends THREE.Material>(m: M) => M = (m) => m) {
    const wood = prepare(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const make = (g: THREE.BufferGeometry, mat: THREE.Material, n: number): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(g, mat, n); o.count = 0; o.frustumCulled = false; this.group.add(o); return o; };
    this.kinds = { sip: make(arrow('sip'), wood, MOST), sipka: make(arrow('sipka'), wood, MOST), strela: make(arrow('sip', 0.62, true).scale(1, 2.4, 2.4), wood, 60), kamen: make(new THREE.DodecahedronGeometry(0.085), prepare(new THREE.MeshLambertMaterial({ color: '#8d8b86' })), 60), ohen: make(new THREE.DodecahedronGeometry(0.1), prepare(new THREE.MeshBasicMaterial({ color: '#d9531e' })), 60), krava: make(cow(), wood, 60) };
    const puff = (color: string, opacity: number, n: number): THREE.InstancedMesh => make(new THREE.IcosahedronGeometry(1, 1), prepare(new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false })), n);
    this.blaze = make(new THREE.ConeGeometry(0.3, 1, 7).translate(0, 0.5, 0), prepare(new THREE.MeshBasicMaterial({ color: '#ffffff' })), MOST);
    this.smoke = puff('#5b5653', 0.4, MOST);
    this.water = puff('#8ccdf0', 0.85, MOST);
    this.steam = puff('#f4f6f7', 0.45, MOST);
    this.stink = puff('#d3dc4e', 0.17, 900);
    this.rings = new RangeRings(prepare);
    this.ropes = make(new THREE.CylinderGeometry(0.012, 0.012, 1, 5).translate(0, 0.5, 0), prepare(new THREE.MeshLambertMaterial({ color: '#d8c397' })), 160);
    this.group.add(this.rings.mesh);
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
  update({ ropes, shots, crashes, blazes, clouds, ill, splashes, clock }: { ropes: readonly (readonly [At, At])[]; shots: readonly Shot[]; crashes: readonly Crash[]; blazes: readonly Blaze[]; clouds: readonly Cloud[]; ill: readonly At[]; splashes: readonly Splash[]; clock: number }): boolean {
    const much = shots.length + crashes.length + blazes.length + clouds.length + ill.length + splashes.length;
    if (much === 0 && !this.any) return false;
    this.any = much > 0;
    this.clock = clock;
    this.fires(blazes);
    this.tie(ropes);
    this.reek(clouds, ill);
    this.pour(splashes);
    // Prach a drny kolem místa nárazu.
    this.dust.count = 0;
    for (const { at, age } of crashes) for (let i = 0; i < 7 && this.dust.count < MOST; i++) {
      const [f, t] = [i * 2.4 + at.x * 9, age / 0.6];
      const r = 0.06 + 0.26 * Math.sqrt(t);
      this.dust.setMatrixAt(this.dust.count++, this.m.compose(this.away.set(at.x + Math.cos(f) * r, at.h + 0.05 + 0.16 * t, at.y + Math.sin(f) * r), this.q.identity(), new THREE.Vector3().setScalar(Math.max(0.01, (0.5 + t) * (1 - t) * 1.5))));
    }
    this.dust.instanceMatrix.needsUpdate = true;
    const count: Record<Missile | 'flames', number> = { sip: 0, sipka: 0, strela: 0, kamen: 0, ohen: 0, krava: 0, flames: 0 };
    for (const o of shots) {
      if (count[o.missile] >= this.kinds[o.missile].instanceMatrix.count) continue;
      const t = Math.min(1, o.age / o.time);
      const at = (k: number): THREE.Vector3 => new THREE.Vector3(o.from.x + (o.to.x - o.from.x) * k, flight(o.from, o.to, o.arc, k), o.from.y + (o.to.y - o.from.y) * k);
      const back = Math.max(0, t - 0.03);
      const now = at(t);
      const way = now.clone().sub(at(back)).normalize();
      // Zásah zmizí v těle, mine zůstane zabodnuté špičkou v zemi.
      this.q.setFromUnitVectors(FORWARD, way);
      // Kráva se v letu převrací.
      if (o.missile === 'krava') this.q.multiply(SPIN.setFromAxisAngle(SIDE, t < 1 ? o.age * 7 : 2.6));
      this.m.compose(now, this.q, ONE);
      this.kinds[o.missile].setMatrixAt(count[o.missile]++, this.m);
      if (o.flame && t < 1 && count.flames < MOST) this.flames.setMatrixAt(count.flames++, o.missile === 'ohen' ? this.m.compose(now, this.q, BIG) : this.m);
    }
    for (const k of Object.keys(this.kinds) as Missile[]) { this.kinds[k].count = count[k]; this.kinds[k].instanceMatrix.needsUpdate = true; }
    this.flames.count = count.flames;
    this.flames.instanceMatrix.needsUpdate = true;
    return true;
  }

  private put(o: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy = sx): void { if (o.count < o.instanceMatrix.count && sx > 0) o.setMatrixAt(o.count++, this.m.compose(this.away.set(x, y, z), this.q.identity(), new THREE.Vector3(sx, sy, sx))); }
  /** Plameny a kouř na hořících strojích. */
  /** Lana od lodí k molu nebo ke břehu. */
  private tie(ropes: readonly (readonly [At, At])[]): void {
    const o = this.ropes;
    o.count = Math.min(o.instanceMatrix.count, ropes.length);
    for (let i = 0; i < o.count; i++) {
      const [a, b] = ropes[i]!;
      const d = new THREE.Vector3(b.x - a.x, b.h - a.h, b.y - a.y);
      const l = Math.max(0.01, d.length());
      o.setMatrixAt(i, this.m.compose(this.away.set(a.x, a.h, a.y), this.q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)), new THREE.Vector3(1, l, 1)));
    }
    o.instanceMatrix.needsUpdate = true;
  }
  private fires(blazes: readonly Blaze[]): void {
    this.blaze.count = this.smoke.count = 0;
    for (const { id, at, tall, level } of blazes) {
      const n = 4 + Math.round(level * 9);
      for (let i = 0; i < n; i++) {
        const [f, r] = [i * 2.4 + id, 0.08 + 0.26 * Math.sqrt(((i * 0.618) % 1))];
        const tongue = (0.16 + 0.3 * level) * (0.75 + 0.25 * Math.sin(this.clock * 9 + i * 1.9));
        const k = this.blaze.count;
        this.put(this.blaze, at.x + Math.cos(f) * r, at.h + ((i * 0.37) % 1) * tall * 0.7 * (0.4 + level * 0.6), at.y + Math.sin(f) * r, tongue * 0.8, tongue);
        if (k < this.blaze.count) this.blaze.setColorAt(k, FIRE[i % 3]!);
      }
      for (let i = 0; i < 5; i++) { const t = (this.clock * 0.35 + i / 5) % 1; this.put(this.smoke, at.x + 0.2 * t + 0.08 * Math.sin(i * 3), at.h + tall * 0.6 + t * 1.5, at.y + 0.08 * Math.cos(i * 5), (0.1 + 0.25 * t) * (1 - t * 0.6) * (0.5 + level * 0.5)); }
    }
    this.blaze.instanceMatrix.needsUpdate = this.smoke.instanceMatrix.needsUpdate = true;
    if (this.blaze.instanceColor) this.blaze.instanceColor.needsUpdate = true;
  }
  /** Voda letí z kbelíku obloukem; kde uhasila, zvedne se pára. */
  private pour(splashes: readonly Splash[]): void {
    this.water.count = this.steam.count = 0;
    for (const { from, to, age, hit } of splashes) for (let i = 0; i < 9; i++) {
      const t = age / 0.35 - (i % 4) * 0.12;
      const [dx, dy] = [Math.cos(i * 2.4) * 0.14, Math.sin(i * 2.4) * 0.14];
      if (t > 0 && t < 1) this.put(this.water, from.x + (to.x - from.x) * t + dx * t, from.h + 0.3 + (to.h + 0.1 - from.h - 0.3) * t + 0.7 * t * (1 - t), from.y + (to.y - from.y) * t + dy * t, 0.022 + 0.014 * (i % 3));
      const s = (age - 0.35) / 0.45;
      if (hit && s > 0) this.put(this.steam, to.x + dx * (1 + 2 * s), to.h + 0.15 + 0.6 * s + 0.05 * (i % 3), to.y + dy * (1 + 2 * s), (0.08 + 0.14 * s) * (1 - s));
    }
    this.water.instanceMatrix.needsUpdate = this.steam.instanceMatrix.needsUpdate = true;
  }
  /** Zelený smrad kolem mrtvé krávy a obláčky nad hlavami otrávených. */
  private reek(clouds: readonly Cloud[], ill: readonly At[]): void {
    this.stink.count = 0;
    for (const { at, age, foul } of clouds) {
      const fade = Math.min(1, age * 1.5) * Math.min(1, (foul.last - age) / 3);
      for (let i = 0; i < 44; i++) {
        const [f, r] = [i * 2.4 + this.clock * 0.15, foul.radius * Math.sqrt((i + 0.5) / 44) * 0.92];
        this.put(this.stink, at.x + Math.cos(f) * r, at.h + 0.16 + 0.1 * Math.sin(this.clock * 1.1 + i * 1.7) + ((i * 0.618) % 1) * 0.22, at.y + Math.sin(f) * r, (0.34 + 0.2 * ((i * 0.37) % 1)) * fade, (0.14 + 0.12 * ((i * 0.71) % 1)) * fade);
      }
    }
    for (const a of ill) for (let i = 0; i < 2; i++) { const t = (this.clock * 0.8 + i / 2) % 1; this.put(this.stink, a.x + 0.05 * Math.sin(t * 7 + a.x), a.h + 0.42 + 0.2 * t, a.y, 0.06 * (1 - t * 0.6)); }
    this.stink.instanceMatrix.needsUpdate = true;
  }

  /** Obrysy míst, kam se kdo postaví; prázdný seznam je schová. */
  show(list: readonly At[], facing: number | null): void {
    this.places.count = Math.min(PLACES, list.length);
    this.q.setFromAxisAngle(UP, -(facing ?? 0));
    for (let i = 0; i < this.places.count; i++) { const p = list[i]!; this.places.setMatrixAt(i, this.m.compose(this.away.set(p.x, p.h + 0.035, p.y), this.q, ONE)); }
    this.places.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.rings.dispose(); for (const o of [...Object.values(this.kinds), this.flames, this.dust, this.blaze, this.smoke, this.stink, this.places]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } }
}
const FORWARD = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const BIG = new THREE.Vector3(3, 3, 3);
const SIDE = new THREE.Vector3(0, 0, 1);
const SPIN = new THREE.Quaternion();
const FIRE = ['#ffe27a', '#ff9a2e', '#f0531f'].map((c) => new THREE.Color(c));
