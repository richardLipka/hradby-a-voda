import * as THREE from 'three';
import type { Army, Fighter } from '../sim/army/army';
import type { Chore } from '../sim/army/chores';
import { has, LINE } from '../sim/army/field';
import type { SideRule } from '../sim/rules';
import { modelOf } from '../units/models';
import { MeshBuilder } from './meshBuilder';
import { all, hex, HIP, HOOVES, type Pose, SADDLE, UNIT_SCALE, type UnitShape } from './unitParts';

/** Figurka postavy: tělo v barvě strany, zbraň, kroužek vybraného, proužek životů a znak úrovně. */
export interface Figure { root: THREE.Group; /** Tělo a zbraně; jezdec se v sedle otáčí a houpe. */ upper: THREE.Group; legs: THREE.Mesh[]; horse?: THREE.Mesh; gallop: number; /** Kolik toho kůň nakráčel. */ stride?: number; ring: THREE.Mesh; tool: THREE.Mesh; bar: THREE.Group; fill: THREE.Mesh; sign: THREE.Group; kind: string; side: number; rank: number; phase: number; floor: number; shape: UnitShape; torso: THREE.Mesh; nock?: THREE.Mesh; dagger?: THREE.Mesh; shield?: THREE.Mesh; /** Kbelík a v něm voda. */ pail?: THREE.Group; pose: [number, number, number, number]; low: number }

const [BAR, LOW, MID, FULL] = [0.3, '#d4452f', '#e3a92c', '#6cbf4b'];
/** Jak dlouho padlý leží, než zmizí. */
const LIES = 3;
/** Jak dlouho září povýšený. */
const GLOWS = 1.5;
const f01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Postavy na rovné mapě i na křivé síti; kde stojí a kam jdou, si řídí každá mapa sama. */
export class Figures {
  readonly group = new THREE.Group();
  private readonly shapes = new Map<string, UnitShape>();
  private readonly body: THREE.MeshLambertMaterial;
  private readonly depth: THREE.MeshDepthMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  /** Obrys lodi trup zakrývá. */
  private readonly shipRing: THREE.MeshBasicMaterial;
  private readonly back: THREE.MeshBasicMaterial;
  private readonly fills: THREE.MeshBasicMaterial[];
  private readonly ringShape = new THREE.RingGeometry(0.15, 0.19, 24).rotateX(-Math.PI / 2);
  private readonly wideRing = new THREE.RingGeometry(0.5, 0.55, 40).rotateX(-Math.PI / 2);
  private readonly backShape = new THREE.PlaneGeometry(BAR + 0.03, 0.066);
  private readonly fillShape = new THREE.PlaneGeometry(BAR, 0.036).translate(BAR / 2, 0, 0);
  private readonly upShape = new THREE.ShapeGeometry(new THREE.Shape([[0, 0.12], [0.055, 0.055], [0.022, 0.055], [0.022, 0], [-0.022, 0], [-0.022, 0.055], [-0.055, 0.055]].map(([x, y]) => new THREE.Vector2(x! + 0.12, y)))) as THREE.BufferGeometry;
  private readonly gold: THREE.MeshBasicMaterial;
  /** Ukázat úroveň a životy u všech, nejen u vybraných. */
  all = false;
  private pail: [THREE.BufferGeometry, THREE.BufferGeometry] | null = null;
  private readonly spark = new THREE.OctahedronGeometry(0.02);
  private glows: { root: THREE.Group; age: number }[] = [];
  private falling: { root: THREE.Group; age: number; y: number }[] = [];

  constructor(private readonly sides: () => readonly SideRule[], prepare: <M extends THREE.Material>(m: M) => M = (m) => m) {
    this.body = prepare(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.shipRing = prepare(new THREE.MeshBasicMaterial({ color: '#ffe27a', transparent: true, opacity: 0.85, depthWrite: false }));
    this.depth = prepare(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    this.ringMat = prepare(new THREE.MeshBasicMaterial({ color: '#ffe27a', depthTest: false, transparent: true, opacity: 0.8 }));
    this.back = prepare(new THREE.MeshBasicMaterial({ color: '#2a241c' }));
    this.gold = prepare(new THREE.MeshBasicMaterial({ color: '#ffd34d', side: THREE.DoubleSide }));
    this.fills = [LOW, MID, FULL].map((color) => prepare(new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })));
  }

  make(kind: string, side = 0, rank = 1): Figure {
    const key = `${kind},${side},${rank}`;
    let shape = this.shapes.get(key);
    if (!shape) this.shapes.set(key, shape = modelOf(kind).shape(this.sides()[side]?.color ?? '#3566a8', Math.min(5, Math.max(1, rank))));
    const [root, upper] = [new THREE.Group(), new THREE.Group()];
    const part = (g: THREE.BufferGeometry): THREE.Mesh => { const m = new THREE.Mesh(g, this.body); m.castShadow = true; m.customDepthMaterial = this.depth; return m; };
    const tool = part(shape.tool);
    const more = (g?: THREE.BufferGeometry): THREE.Mesh | undefined => { if (!g) return undefined; const m = part(g); upper.add(m); return m; };
    const ring: THREE.Mesh = new THREE.Mesh(this.ringShape, shape.ship ? this.shipRing : this.ringMat);
    ring.position.y = 0.03;
    ring.renderOrder = 3;
    if (shape.mount) ring.scale.setScalar(1.65);
    if (shape.wide) { ring.geometry = shape.ship?.ring ?? this.wideRing; }
    const bar = new THREE.Group();
    const fill = new THREE.Mesh(this.fillShape, this.fills[2]!);
    fill.position.set(-BAR / 2, 0, 0.004);
    bar.add(new THREE.Mesh(this.backShape, this.back), fill);
    bar.position.y = shape.tall ?? 0.6 + (shape.mount ? SADDLE : 0);
    bar.visible = false;
    const sign = new THREE.Group();
    const stripes = new THREE.Mesh(chevrons(rank), this.gold);
    stripes.name = 'uroven';
    const up = new THREE.Mesh(this.upShape, this.fills[2]!);
    up.name = 'povysit';
    sign.add(stripes, up);
    sign.visible = false;
    const torso = part(shape.body);
    upper.add(torso, tool);
    root.add(upper, ring, bar, sign);
    const legs: THREE.Mesh[] = [];
    let horse: THREE.Mesh | undefined;
    if (shape.mount && shape.hoof) {
      upper.position.y = SADDLE;
      root.add(horse = part(shape.mount));
      for (const [x, z] of HOOVES) { const l = part(shape.hoof); l.position.set(x, HIP, z); root.add(l); legs.push(l); }
    }
    if (shape.wheel) for (const [x, z] of shape.axles!) { const l = part(shape.wheel); l.position.set(x, WHEEL(shape.wheel), z); root.add(l); legs.push(l); }
    for (const [x, y, z] of shape.ship?.oars ?? []) { const l = part(shape.ship!.oar!); l.position.set(x, y, z); l.rotation.order = 'YXZ'; upper.add(l); legs.push(l); }
    const [nock, dagger, shield] = [more(shape.nock), more(shape.dagger), more(shape.shield)];
    if (nock) nock.visible = false;
    if (dagger) dagger.visible = false;
    root.scale.setScalar(UNIT_SCALE);
    this.group.add(root);
    return { root, upper, legs, ...(horse ? { horse } : {}), gallop: 0, ring, tool, bar, fill, sign, kind, side, rank, phase: 0, floor: 0, shape, torso, ...(nock ? { nock } : {}), ...(dagger ? { dagger } : {}), ...(shield ? { shield } : {}), pose: [...shape.rest], low: 0 };
  }

  /** Postoj podle toho, co postava dělá: práce, nabíjení, míření, skrčení za zubem, dýka nebo pavéza. true = ještě se hýbe. */
  act<U extends Fighter>(f: Figure, army: Army<U>, u: U, working: boolean, moving: boolean, dt: number, time: number): boolean {
    const s = army.soldier(u);
    const { shape, pose } = f;
    const chore = s.stab ? undefined : s.chore;
    const stab = s.stab === true || (chore?.do === 'plunder' && chore.work > 0);
    if (shape.ship) return this.sail(f, army, u, dt);
    if (shape.work) return this.engine(f, army, u, moving, dt);
    if (chore?.do === 'douse') { this.carry(f, chore, moving, time + u.id); return true; }
    if (f.pail?.visible) { f.pail.visible = false; f.tool.visible = true; }
    if (!army.fights(u)) { place(f.tool, shape.rest); f.tool.rotation.z = working || stab ? -0.7 + Math.sin(time * 9 + u.id) * 0.7 : 0; return working || stab; }
    const fast = moving && ((s.rush ?? 1) > 1 || s.drive === true || (s.own === true && s.dash !== undefined && s.dash > 0.5));
    const aiming = !stab && !moving && s.phase !== 'load';
    // Dokud není soupeř na mapě, boj se nepočítá; kopí se přesto skloní hned, jak se řada postaví.
    const lined = shape.line !== undefined && !moving && (army.battle.inLine(u) || (has(s, LINE) && s.alert <= 0));
    const goal: Pose = aiming ? shape.aim : lined ? shape.line! : fast && shape.couch ? shape.couch : (!moving || s.own) && s.alert > 0 ? shape.load : shape.rest;
    const k = 1 - Math.exp(-dt * 10);
    let far = 0;
    for (let i = 0; i < 4; i++) { const d = goal[i]! - pose[i]!; pose[i] = pose[i]! + d * k; far += Math.abs(d); }
    if (stab && shape.swing) {
      // Rána: pomalejší nápřah a rychlý úder, každý ve svém rytmu.
      const beat = (time * 1.7 + u.id * 0.37) % 1;
      const hit = beat < 0.55 ? 1 - beat / 0.55 : Math.min(1, (beat - 0.55) / 0.16);
      const [a, b] = lined ? [shape.line!, [shape.line![0] + 0.12, shape.line![1] + 0.01, shape.line![2], shape.line![3] * 0.4] as const] : shape.swing;
      place(f.tool, [0, 1, 2, 3].map((i) => a[i]! + (b[i]! - a[i]!) * hit) as unknown as Pose);
    } else place(f.tool, pose);
    f.tool.visible = !stab || shape.swing !== undefined;
    if (f.nock) { f.nock.visible = aiming; const [nx, ny] = shape.nockAt ?? [0, 0]; f.nock.position.set(pose[0] + nx, pose[1] + ny, pose[2]); }
    if (f.dagger) { f.dagger.visible = stab && !shape.swing; f.dagger.position.set(0.1 + Math.max(0, Math.sin(time * 11 + u.id)) * 0.09, 0.24, 0.05); }
    // Za zubem se krčí, aby hlava nečouhala, a na výstřel se zvedne.
    const low = army.battle.crouched(u) ? 0.3 : 0;
    const drop = low - f.low;
    f.low += drop * k;
    f.torso.scale.y = 1 - f.low;
    f.tool.position.y *= 1 - f.low;
    if (f.shield) {
      const set = army.battle.shielded(u);
      if (set) { f.shield.position.set(0.24, 0, 0); f.shield.rotation.z = 0; f.shield.scale.setScalar(1); }
      else { f.shield.position.set(-0.13, 0.09, 0); f.shield.rotation.z = 0.05; f.shield.scale.setScalar(0.72); }
    }
    const swinging = f.horse !== undefined && this.ride(f, moving, fast, aiming && s.look ? s.look : null, dt);
    return swinging || far > 0.01 || Math.abs(drop) > 0.01 || stab || s.phase !== 'load';
  }

  /** Nese kbelík místo zbraně; u vody se pro ni sehne a u ohně ji vychrstne. */
  private carry(f: Figure, { full, work }: Chore, moving: boolean, time: number): void {
    f.pail ??= this.bucket(f.upper);
    f.pail.visible = true;
    f.tool.visible = false;
    for (const o of [f.nock, f.dagger]) if (o) o.visible = false;
    f.pail.children[1]!.visible = full === true;
    const busy = !moving && work > 0;
    // Nabírání je dřep s kbelíkem u země, vylévání rychlý rozmach dopředu.
    const swing = busy && full ? Math.min(1, work / 0.5) : 0;
    f.pail.position.set(0.1 + 0.12 * swing, busy && !full ? 0.02 + 0.03 * Math.sin(time * 5) : 0.09 + 0.16 * swing + (moving ? 0.012 * Math.sin(time * 14) : 0), 0.09);
    f.pail.rotation.z = -1.5 * swing;
  }
  private bucket(upper: THREE.Group): THREE.Group {
    if (!this.pail) {
      const [b, w] = [new MeshBuilder(), new MeshBuilder()];
      b.prism(0, 0, 9, 0.032, 0.045, 0, 0.085, all('#8a5c33'));
      b.prism(0, 0, 9, 0.041, 0.043, 0.05, 0.062, all('#6f7780'));
      for (const s of [-1, 1]) b.branch([0, 0.085, s * 0.042], [0, 0.15, 0], 0.005, 0.005, hex('#6f7780'));
      w.prism(0, 0, 9, 0.04, 0.04, 0.078, 0.089, all('#4fa3d8'));
      this.pail = [b.build(), w.build()];
    }
    const g = new THREE.Group();
    for (const s of this.pail) { const m = new THREE.Mesh(s, this.body); m.castShadow = true; m.customDepthMaterial = this.depth; g.add(m); }
    upper.add(g);
    return g;
  }

  /** Stroj: kola se točí, rameno, kláda nebo můstek se hýbe podle toho, co stroj právě dělá. */
  private engine<U extends Fighter>(f: Figure, army: Army<U>, u: U, moving: boolean, dt: number): boolean {
    const { shape, pose } = f;
    const now = army.siege.motion(u);
    const deck = now.deck / UNIT_SCALE;
    const goal = shape.work!({ ...now, deck });
    if (moving) for (const l of f.legs) l.rotation.z -= (dt * army.speed(u) * army.pace(u)) / (UNIT_SCALE * l.position.y);
    // Můstek se spouští zvolna, ostatní stroje se hýbou přesně podle své rány.
    const k = shape.grows ? 1 - Math.exp(-dt * 3) : 1;
    let far = 0;
    for (let i = 0; i < 4; i++) { const d = goal[i]! - pose[i]!; pose[i] = pose[i]! + d * k; far += Math.abs(d); }
    place(f.tool, pose);
    if (shape.grows) { const d = Math.max(1, now.docked ? (deck + 0.3) / shape.grows : 1) - f.torso.scale.y; f.torso.scale.y += d * k; far += Math.abs(d); }
    if (f.nock) { const [x, y] = shape.nockAt!; f.nock.visible = now.loaded >= 1; f.nock.position.set(pose[0] + x, pose[1] + y, pose[2]); }
    return moving || far > 0.002 || now.beat < 3 || now.loaded < 1;
  }

  /** Loď: vesla zabírají podle rychlosti, plachta se rozvine, když vypluje. Uvázaná loď má vesla složená podél boku. */
  private sail<U extends Fighter>(f: Figure, army: Army<U>, u: U, dt: number): boolean {
    const { pace, moored } = army.fleet.motion(u);
    const k = 1 - Math.exp(-dt * 2.5);
    const goal = moored && pace < 0.05 ? 0 : 1;
    f.gallop += (goal - f.gallop) * k;
    f.stride = (f.stride ?? 0) + dt * (1.2 + 4 * pace) * f.gallop;
    const [t, out] = [f.stride, f.gallop];
    for (const l of f.legs) {
      const s = l.position.z > 0 ? 1 : -1;
      // Složené veslo leží podél boku, při záběru je list ve vodě a zpátky jde vzduchem.
      l.rotation.y = (s > 0 ? 0 : Math.PI) - s * ((1 - out) * 1.35 + out * (0.1 + 0.42 * Math.cos(t)));
      l.rotation.x = (1 - out) * 0.06 + out * (0.3 - 0.26 * Math.max(0, Math.sin(t)));
    }
    f.tool.visible = f.shape.ship!.sail;
    f.tool.position.set(f.shape.rest[0], f.shape.rest[1], f.shape.rest[2]);
    f.tool.scale.set(0.5 + 0.5 * out, 0.1 + 0.9 * out, 1);
    f.upper.rotation.x = Math.sin(t * 0.5) * 0.02 * out;
    f.upper.rotation.z = Math.sin(t * 0.7) * 0.012 * out;
    return Math.abs(goal - f.gallop) > 0.01 || pace > 0;
  }
  /** Kůň kluše nebo cválá, jezdec se v sedle houpe a při střelbě za jízdy se otočí za cílem. */
  private ride(f: Figure, moving: boolean, fast: boolean, look: readonly [number, number] | null, dt: number): boolean {
    const want = !moving ? 0 : fast ? 1 : 0.62;
    f.gallop += (want - f.gallop) * (1 - Math.exp(-dt * 8));
    if (moving) f.stride = (f.stride ?? 0) + dt * (fast ? 17 : 12);
    const t = f.stride ?? 0;
    f.legs.forEach((l, i) => { const [, , lag] = HOOVES[i]!; const a = Math.sin(t + lag * Math.PI * 2); l.rotation.z = a * 0.75 * f.gallop; l.position.y = HIP + Math.max(0, Math.cos(t + lag * Math.PI * 2)) * 0.022 * f.gallop; });
    f.horse!.rotation.z = Math.sin(t + 0.6) * 0.055 * f.gallop;
    f.upper.position.y = SADDLE + Math.sin(t) * 0.012 * f.gallop;
    f.upper.rotation.z = -0.13 * Math.max(0, f.gallop - 0.62) / 0.38;
    const turn = look ? -Math.atan2(look[1], look[0]) - f.root.rotation.y : 0;
    const diff = Math.atan2(Math.sin(turn - f.upper.rotation.y), Math.cos(turn - f.upper.rotation.y));
    f.upper.rotation.y += diff * Math.min(1, dt * 12);
    return Math.abs(want - f.gallop) > 0.02 || Math.abs(diff) > 0.02;
  }

  /** Kroužek vybraného a proužek životů, který je vidět jen u vybraných a zraněných a vždycky se dívá do kamery. Krokve ukazují úroveň vybraných, šipka toho, kdo může povýšit. */
  mark(f: Figure, chosen: boolean, health: number, camera: THREE.Camera, ready = false, ranked = true): void {
    f.ring.visible = chosen;
    const [stripes, up] = f.sign.children as [THREE.Object3D, THREE.Object3D];
    stripes.visible = (chosen || this.all) && ranked;
    up.visible = ready;
    f.sign.visible = stripes.visible || ready;
    if (f.sign.visible) this.face(f, camera);
    f.bar.visible = chosen || this.all || health < 1;
    if (!f.bar.visible) return;
    f.bar.quaternion.copy(f.root.quaternion).invert().multiply(camera.quaternion);
    f.fill.scale.x = Math.max(0.001, health);
    f.fill.material = this.fills[health < 1 / 3 ? 0 : health < 2 / 3 ? 1 : 2]!;
  }

  /** Natočí znak úrovně do kamery. */
  face(f: Figure, camera: THREE.Camera): void { f.sign.position.y = (f.rank === 5 ? 0.86 : 0.65) + (f.horse ? SADDLE : 0); f.sign.quaternion.copy(f.root.quaternion).invert().multiply(camera.quaternion); }
  /** Jen krokve úrovně, bez šipky povýšení. */
  label(f: Figure): void { f.sign.visible = true; f.sign.children[1]!.visible = false; }

  /** Povýšení: kolem postavy se zvednou zlaté jiskry a na zemi se rozběhne kruh. */
  promote(f: Figure): void {
    const root = new THREE.Group();
    const ring = new THREE.Mesh(this.ringShape, this.gold);
    ring.position.y = 0.035;
    root.add(ring);
    for (let i = 0; i < 14; i++) root.add(new THREE.Mesh(this.spark, this.gold));
    f.root.add(root);
    this.glows.push({ root, age: 0 });
    this.glow(root, 0);
  }
  private glow(root: THREE.Group, t: number): void {
    const wide = f01(t * 1.6);
    root.children[0]!.scale.setScalar(t < 0.625 ? 0.8 + wide * 1.6 : 2.4 * (1 - t) / 0.375 + 0.001);
    for (let i = 1; i < root.children.length; i++) {
      const k = f01(t * 1.5 - (i % 5) * 0.1);
      const a = i * 2.4 + t * 5;
      const o = root.children[i]!;
      o.position.set(Math.cos(a) * (0.26 - 0.1 * k), 0.05 + k * 0.85, Math.sin(a) * (0.26 - 0.1 * k));
      o.scale.setScalar(Math.max(0.001, Math.sin(k * Math.PI) * 1.5));
    }
  }

  /** Odebere figurku; padlý nejdřív klesne k zemi a chvíli leží. */
  drop(f: Figure, fallen: boolean): void {
    if (!fallen || !f.root.visible) { this.group.remove(f.root); return; }
    f.ring.visible = f.bar.visible = f.sign.visible = false;
    f.root.rotation.order = 'YXZ';
    f.upper.rotation.y = 0;
    this.falling.push({ root: f.root, age: 0, y: f.root.position.y });
  }
  /** Vrátí true, dokud někdo padá nebo leží. */
  update(dt: number): boolean {
    const any = this.falling.length + this.glows.length > 0;
    this.glows = this.glows.filter((o) => {
      o.age += dt;
      if (o.age < GLOWS) { this.glow(o.root, o.age / GLOWS); return true; }
      o.root.removeFromParent();
      return false;
    });
    this.falling = this.falling.filter((o) => {
      o.age += dt;
      const k = Math.min(1, o.age / 0.45);
      o.root.rotation.z = -k * k * Math.PI / 2;
      // Leží na boku těla, ne napůl v zemi, a nakonec se propadne.
      o.root.position.y = o.y + 0.08 * k - Math.max(0, o.age - LIES + 0.6) * 0.4;
      if (o.age < LIES) return true;
      this.group.remove(o.root);
      return false;
    });
    return any;
  }

  dispose(): void {
    for (const s of this.shapes.values()) for (const g of [s.ship?.oar, s.ship?.ring, s.body, s.tool, s.nock, s.dagger, s.shield, s.mount, s.hoof, s.wheel]) g?.dispose();
    for (const g of this.pail ?? []) g.dispose();
    for (const g of [this.ringShape, this.wideRing, this.backShape, this.fillShape, this.upShape, this.spark]) g.dispose();
    for (const m of [this.body, this.depth, this.ringMat, this.shipRing, this.back, this.gold, ...this.fills]) m.dispose();
  }
}
/** Poloměr kola, tedy výška nápravy. */
const WHEEL = (g: THREE.BufferGeometry): number => { g.computeBoundingBox(); return g.boundingBox!.max.y; };
const place = (o: THREE.Object3D, [x, y, z, tilt]: Pose): void => { o.position.set(x, y, z); o.rotation.z = tilt; };

/** Krokve úrovně nad hlavou, jedna až pět nad sebou. */
const marks = new Map<number, THREE.BufferGeometry>();
function chevrons(n: number): THREE.BufferGeometry {
  let g = marks.get(n);
  if (g) return g;
  const at: number[] = [];
  const [w, thick, rise] = [0.055, 0.017, 0.03];
  for (let i = 0; i < n; i++) {
    const y = i * 0.03;
    for (const s of [-1, 1]) {
      const l: [number, number][] = [[0, y + rise], [0, y + rise + thick], [s * w, y + thick], [s * w, y]];
      for (const k of s < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) at.push(...l[k]!, 0);
    }
  }
  marks.set(n, g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)));
  return g;
}
