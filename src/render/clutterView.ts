import * as THREE from 'three';
import { CENTER, edgeAt, FLOAT, landAt, SLOTS } from '../sim/clutter';
import { type Edge, edgeAbove, edgeOf, footOf, PIER_HALF, pierAt } from '../sim/edges';
import { rampartProblem, rampartSpot } from '../sim/ramparts';
import { roadAt } from '../sim/roads';
import { courtyards, houseStyle, SIDES } from '../sim/houses';
import { runOf, tentsMeet } from '../sim/camp';
import { type Stair, stairOf } from '../sim/stairs';
import { climbOf } from '../sim/climbs';
import { climbModel } from './climbModel';
import type { World } from '../sim/world';
import type { Fields } from '../sim/terraces';
import { fieldFloor, fieldsOf, plantVineyard, plotOf, withFields } from './vineyard';
import { CLUTTER, cropModel, type Look } from './clutterModels';
import { FIRES, flames } from './camp';
import { terraced } from '../sim/fieldItems';
import { roofClimbModel } from './climbModel';
import { GlassView } from './glass';
import { type Jet, JetView } from './jets';
import type { Pool } from './clutterParts';
import { joinParts, MeshBuilder, type MeshPart } from './meshBuilder';

/** Mapa se kreslí po kusech, aby položení jedné lavičky nepřepočítalo celé město. */
const CHUNK = 12;
interface Chunk { key: string; mesh: THREE.Mesh; solid: MeshPart; jets: readonly Jet[]; glass: readonly number[] }

/** Kolik mezery zbývá za hranou čtverce ke stěně, aby lavička nestála půl kroku od domu. */
function reach(w: World, x: number, y: number, d: number): number {
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  const s = w.isLand(i, j) ? w.structureAt(i, j) : null;
  if (s?.type === 'house' && !s.ruined && !courtyards(w)[w.tile(x, y)]) return houseStyle(w, s).inset - 0.03;
  if (s?.type === 'wall' && !s.ruined) return 0.5 - w.rules.walls[s.kind]!.widths[s.thick]! / 2 - 0.03;
  return -0.06;
}

export class ClutterView {
  readonly group = new THREE.Group();
  private readonly chunks = new Map<number, Chunk>();
  private seen = '';
  /** Hladina, na které plavou lodě a stojí mola; po vyschnutí platí pro mola poslední známá. */
  private readonly levels = new Map<number, number>();
  /** Kam sahají schody a žebříky; mění se s hladinou pod hranou. */
  private readonly feet = new Map<number, number>();
  private levelTick = -1;
  private levelRev = 0;
  private readonly flame: THREE.BufferGeometry;
  private readonly fires = new THREE.Group();
  private readonly jets: JetView;
  private readonly glass = new GlassView();

  constructor(private readonly world: World, private readonly mat: THREE.Material) {
    const m = new MeshBuilder();
    flames(m, 0, 0, 0, 1, 1);
    this.flame = m.build();
    this.jets = new JetView(mat);
    this.group.add(this.fires, this.jets.group, this.glass.mesh);
  }

  /** Hladina se s vodou pohne jen občas, proto stačí se dívat párkrát za sekundu. */
  private float(): void {
    const { world: w } = this;
    if (this.levelTick >= 0 && w.tick >= this.levelTick && w.tick - this.levelTick < 15 && this.seen.startsWith(`${w.rev.clutter},`)) return;
    this.levelTick = w.tick;
    for (const [k, kind] of w.clutter) {
      const t = Math.floor(k / SLOTS);
      if (w.rules.clutter.items[kind]?.cut) continue;
      if (w.rules.clutter.items[kind]?.edge !== undefined) {
        const e = edgeOf(w, t % w.w, Math.floor(t / w.w), k % SLOTS, this.levels.get(t));
        const [foot, was] = [e && footOf(w, e), this.feet.get(k)];
        if (foot !== null && (was === undefined || Math.abs(was - foot) > 0.08)) { this.feet.set(k, foot); this.levelRev++; }
        continue;
      }
      if (!w.rules.clutter.items[kind]?.water) continue;
      const now = waterTop(w, t % w.w, Math.floor(t / w.w), isPier(w, kind) || isPile(kind) ? this.levels.get(t) : undefined, isPier(w, kind) || isPile(kind));
      const old = this.levels.get(t);
      if (old === undefined || Math.abs(old - now) > 0.04) { this.levels.set(t, now); this.levelRev++; }
    }
  }

  private flicker(time: number): void {
    this.fires.children.forEach((f, i) => { const k = f.userData.size as number; f.scale.set(k * (0.92 + 0.1 * Math.sin(time * 11 + i)), k * (0.95 + 0.14 * Math.sin(time * 9 + i * 2.1) + 0.07 * Math.sin(time * 23 + i)), k * (0.92 + 0.1 * Math.cos(time * 13 + i))); f.rotation.y = Math.sin(time * 2.3 + i) * 0.5 + i; });
  }
  private kindle(): void {
    const { world: w } = this;
    this.fires.clear();
    for (const [key, kind] of w.clutter) for (const [x, y, z, k] of firesOf(w, key, kind, this.levels.get(Math.floor(key / SLOTS)))) {
      const mesh = new THREE.Mesh(this.flame, this.mat);
      mesh.position.set(x, y, z);
      mesh.userData.size = k;
      this.fires.add(mesh);
    }
  }

  /** Trojúhelníky, od kterých se odráží hráč na procházce; pole mezi ně nepatří. */
  get solid(): Float32Array[] { return [...this.chunks.values()].map((c) => c.solid.position); }

  private wornSeen = 0;
  private wornAt = -9;
  update(time = 0): void {
    const { world: w } = this;
    const { clutter, terrain, structures, roads } = w.rev;
    this.float();
    this.flicker(time);
    this.jets.update(time);
    const key = [clutter, terrain, structures, roads, this.levelRev, w.climate.season].join();
    // Pošlapaná pole se překreslují nejvýš dvakrát za vteřinu, za pochodu se mění pořád.
    if (key === this.seen && (w.rev.worn === this.wornSeen || Math.abs(time - this.wornAt) < 0.5)) return;
    this.wornSeen = w.rev.worn;
    this.wornAt = time;
    this.seen = key;
    this.kindle();
    // Co je v kterém kusu; podle toho se pozná, jestli se v něm něco změnilo.
    const lists = new Map<number, { items: [number, string][]; fences: [number, string][]; fields: number[] }>();
    const at = (x: number, y: number): { items: [number, string][]; fences: [number, string][]; fields: number[] } => {
      const k = Math.floor(y / CHUNK) * 1024 + Math.floor(x / CHUNK);
      let l = lists.get(k);
      if (!l) { l = { items: [], fences: [], fields: [] }; lists.set(k, l); }
      return l;
    };
    for (const [k, kind] of w.clutter) { const t = Math.floor(k / SLOTS); at(t % w.w, Math.floor(t / w.w)).items.push([k, kind]); }
    for (const [e, kind] of w.fences) { const { x, y } = edgeAt(w, e); at(x, y).fences.push([e, kind]); }
    w.fields.forEach((c, t) => { if (c > 0) at(t % w.w, Math.floor(t / w.w)).fields.push(t); });
    for (const [k, c] of this.chunks) if (!lists.has(k)) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); this.chunks.delete(k); }
    const { terraces } = fieldsOf(w);
    const levelOf = (t: number): number => this.levels.get(t) ?? waterTop(w, t % w.w, Math.floor(t / w.w));
    const pools = poolsOf(w, w.clutter, levelOf);
    for (const [k, l] of lists) {
      const [cx, cy] = [(k % 1024) * CHUNK, Math.floor(k / 1024) * CHUNK];
      let near = '';
      for (let y = cy - 1; y <= cy + CHUNK; y++) for (let x = cx - 1; x <= cx + CHUNK; x++) {
        if (!w.isLand(x, y)) continue;
        const s = w.structureAt(x, y);
        near += w.corners(x, y).map((v) => Math.round(v * 20)).join('.') + (w.bevels[w.tile(x, y)] || '') + (s ? s.type[0]! + (s.house?.style ?? [s.thick, s.high, s.size, s.kind, s.at, s.roof, s.gallery, s.inner, s.level].join()) : '');
      }
      const sign = `${w.climate.season}|${near}|${l.items.sort((a, b) => a[0] - b[0]).map(([i, kind]) => i + kind + (w.rules.clutter.items[kind]?.cut ? JSON.stringify(w.stairs.get(Math.floor(i / SLOTS))) : pools.has(i) ? JSON.stringify(pools.get(i)) : w.rules.clutter.items[kind]?.water ? levelOf(Math.floor(i / SLOTS)).toFixed(2) : w.rules.clutter.items[kind]?.pier && onPier(w, i) ? `${this.feet.get(i)?.toFixed(2)}m${levelOf(Math.floor(i / SLOTS)).toFixed(2)}` : this.feet.has(i) && w.rules.clutter.items[kind]?.edge ? this.feet.get(i)!.toFixed(2) : '')).join()}|${l.fences.map(([e, kind]) => `${e}${kind}${w.fences.has(e - 2)}${w.fences.has(e + 2)}`).join()}|${l.fields.map((t) => `${t}:${w.fields[t]}~${w.worn.get(t) ?? 0}${terraces.sign(t)}`).join()}`;
      const old = this.chunks.get(k);
      if (old?.key === sign) continue;
      const solid = new MeshBuilder();
      const soft = new MeshBuilder();
      for (const [i, kind] of l.items) if (!w.rules.clutter.items[kind]?.roof) placeItem(solid, w, i, kind, pools.get(i), levelOf(Math.floor(i / SLOTS)), true, this.feet.get(i));
      for (const [e, kind] of l.fences) placeFence(solid, w, e, kind);
      for (const t of l.fields) {
        const [x, y] = [t % w.w, Math.floor(t / w.w)];
        const crop = w.cropAt(t);
        if (terraced(crop) || plotOf(w, x, y).slope) { plantVineyard(soft, w, x, y, crop, w.climate.season, t); continue; }
        const one = new MeshBuilder();
        cropModel(one, w.cropAt(t), w.climate.season, t);
        soft.stamp(one, x + 0.5, 0, y + 0.5, plotOf(w, x, y).axis ? Math.PI / 2 : 0, 1, (px, pz) => w.ground(px, pz));
      }
      const part = solid.part();
      const geometry = joinParts([part, soft.part()]);
      if (old) { old.mesh.geometry.dispose(); old.mesh.geometry = geometry; old.key = sign; old.solid = part; old.jets = solid.jets; old.glass = soft.glass; continue; }
      const mesh = new THREE.Mesh(geometry, this.mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      this.chunks.set(k, { key: sign, mesh, solid: part, jets: solid.jets, glass: soft.glass });
    }
    this.jets.show([...this.chunks.values()].flatMap((c) => c.jets));
    this.glass.show([...this.chunks.values()].map((c) => c.glass));
    this.jets.update(time);
  }
}

/** Kde hoří ohně věcí: místo a velikost. */
function firesOf(w: World, key: number, kind: string, level?: number): [number, number, number, number][] {
  return (FIRES[kind] ?? []).map(([x, y, z, k]) => { const { at, turn } = standOf(w, key, kind, level); return [at[0] + x * Math.cos(turn) - z * Math.sin(turn), at[1] + y, at[2] + x * Math.sin(turn) + z * Math.cos(turn), k]; });
}

/**
 * Jen vybrané věci, ploty a pole; tak kreslí vybavení křivá síť (src/sit/obecModel.ts), která mapu skládá z kusů.
 * levels = poslední známá hladina na čtverci; doplní se do ní, co se nakreslilo.
 */
export const piecesOf: typeof pieces = (w, o, levels) => withFields(w, o.terraces, () => pieces(w, o, levels));
function pieces(w: World, o: { items: readonly [number, string][]; fences: readonly [number, string][]; fields: readonly number[]; /** Rozvržení polí; kus mapy je celá nevidí. */ terraces?: Fields }, levels: Map<number, number>): { solid: MeshBuilder; soft: MeshBuilder; fires: [number, number, number, number][] } {
  const [solid, soft] = [new MeshBuilder(), new MeshBuilder()];
  for (const [k, kind] of o.items) if (w.rules.clutter.items[kind]?.water) { const t = Math.floor(k / SLOTS); const stands = isPier(w, kind) || isPile(kind); levels.set(t, waterTop(w, t % w.w, Math.floor(t / w.w), levels.get(t), stands)); }
  const levelOf = (t: number): number => levels.get(t) ?? waterTop(w, t % w.w, Math.floor(t / w.w));
  const pools = poolsOf(w, w.clutter, levelOf);
  for (const [k, kind] of o.items) if (!w.rules.clutter.items[kind]?.roof) placeItem(solid, w, k, kind, pools.get(k), levelOf(Math.floor(k / SLOTS)), true);
  for (const [e, kind] of o.fences) placeFence(solid, w, e, kind);
  for (const t of o.fields) {
    const crop = w.cropAt(t);
    if (terraced(crop) || plotOf(w, t % w.w, Math.floor(t / w.w)).slope) { plantVineyard(soft, w, t % w.w, Math.floor(t / w.w), crop, w.climate.season, t); continue; }
    const one = new MeshBuilder();
    cropModel(one, w.cropAt(t), w.climate.season, t);
    soft.stamp(one, (t % w.w) + 0.5, 0, Math.floor(t / w.w) + 0.5, (plotOf(w, t % w.w, Math.floor(t / w.w)).axis + (o.terraces?.cell(t).rot ?? 0)) % 2 ? Math.PI / 2 : 0, 1, (px, pz) => w.ground(px, pz));
  }
  return { solid, soft, fires: o.items.flatMap(([k, kind]) => firesOf(w, k, kind, levels.get(Math.floor(k / SLOTS)))) };
}

const TURN = SIDES.map(([dx, dy]) => Math.atan2(dx, -dy));

/** Molo po vyschnutí nespadne na dno, loď ano. */
const isPier = (w: World, kind: string): boolean => w.rules.clutter.items[kind]?.joins === true;
const isPile = (kind: string): boolean => kind.startsWith('kuly') || kind === 'lavka_kozeluh';
const onPier = (w: World, key: number): boolean => { const t = Math.floor(key / SLOTS); return pierAt(w, t % w.w, Math.floor(t / w.w)) !== null; };
/** Hladina uprostřed čtverce; bez vody dno, u mola naposledy známá výška. */
function waterTop(w: World, x: number, y: number, last?: number, stands = false): number {
  const g = w.ground(x + 0.5, y + 0.5);
  const d = w.depthAt(x + 0.5, y + 0.5);
  return d >= FLOAT / 2 ? g + d : stands ? last ?? g + 0.4 : g + 0.05;
}

export function modelOf(kind: string, look: Look): MeshBuilder {
  const m = new MeshBuilder();
  CLUTTER[kind]?.(m, look);
  return m;
}

/** Průhledný náhled toho, co se chystá položit. */
export function ghostGeometry(w: World, items: [number, string][], fences: [number, string][]): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const joins = items.some(([, kind]) => w.rules.clutter.items[kind]?.joins);
  const level = (k: number): number => { const t = Math.floor(k / SLOTS); return waterTop(w, t % w.w, Math.floor(t / w.w)); };
  const pools = joins ? poolsOf(w, new Map([...w.clutter, ...items])) : null;
  for (const [k, kind] of items) placeItem(m, w, k, kind, pools?.get(k), level(k));
  for (const [e, kind] of fences) placeFence(m, w, e, kind);
  return m.build();
}

/** Jak na sebe navazují nádrže, stany a mola: soused musí být stejného druhu a ve stejné výšce; u mol se měří hladina. */
export function poolsOf(w: World, clutter: ReadonlyMap<number, string>, level: (t: number) => number = (t) => waterTop(w, t % w.w, Math.floor(t / w.w), undefined, true)): Map<number, Pool> {
  const out = new Map<number, Pool>();
  const kinds = new Map<number, { key: number; kind: string }>();
  for (const [key, kind] of clutter) if (key % SLOTS >= CENTER && w.rules.clutter.items[kind]?.joins) kinds.set(Math.floor(key / SLOTS), { key, kind });
  const high = (x: number, y: number): number => w.ground(x + 0.5, y + 0.5);
  const arbor = (t: number): boolean => w.rules.clutter.items[kinds.get(t)?.kind ?? '']?.arbor === true;
  const tent = (x: number, y: number, i: number, j: number): boolean => { const [a, b] = [kinds.get(w.tile(x, y))!, kinds.get(w.tile(i, j))]; const r = w.rules.clutter.items[a.kind]!; return !r.tent || r.tent === 'any' || (b !== undefined && tentsMeet(r, a.key % SLOTS, b.key % SLOTS, i !== x ? 0 : 1)); };
  const same = (x: number, y: number, i: number, j: number): boolean => level_(x, y, i, j) && tent(x, y, i, j);
  const level_ = (x: number, y: number, i: number, j: number): boolean => w.isLand(i, j) && arbor(w.tile(x, y)) ? arbor(w.tile(i, j)) && Math.abs(high(i, j) - high(x, y)) < 0.7 : w.isLand(i, j) && kinds.get(w.tile(i, j))?.kind === kinds.get(w.tile(x, y))!.kind && (w.rules.clutter.items[kinds.get(w.tile(x, y))!.kind]!.water ? Math.abs(level(w.tile(i, j)) - level(w.tile(x, y))) < 0.2 : Math.abs(high(i, j) - high(x, y)) < 0.02);
  const seen = new Set<number>();
  for (const start of [...kinds.keys()].sort((a, b) => a - b)) {
    if (seen.has(start)) continue;
    seen.add(start);
    const part: [number, number][] = [[start % w.w, Math.floor(start / w.w)]];
    for (let k = 0; k < part.length; k++) {
      const [x, y] = part[k]!;
      const joins = SIDES.map(([dx, dy]) => same(x, y, x + dx, y + dy));
      const corners = SIDES.map(([dx, dy], d) => { const [ex, ey] = SIDES[(d + 1) % 4]!; return joins[d]! && joins[(d + 1) % 4]! && same(x, y, x + dx + ex, y + dy + ey); });
      out.set(kinds.get(w.tile(x, y))!.key, { joins, corners, center: null });
      SIDES.forEach(([dx, dy], d) => { const t = joins[d] ? w.tile(x + dx, y + dy) : start; if (!seen.has(t)) { seen.add(t); part.push([x + dx, y + dy]); } });
    }
    const [xs, ys] = [part.map((p) => p[0]), part.map((p) => p[1])];
    const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
    const [a, b] = [Math.max(...xs) - x0 + 1, Math.max(...ys) - y0 + 1];
    // Střed obdélníku; nepravidelná nádrž má ozdobu na čtverci, který je mu nejblíž.
    let [cx, cy] = [x0 + a / 2, y0 + b / 2];
    const full = a * b === part.length;
    if (!full) { const [px, py] = part.reduce((p, q) => (Math.hypot(q[0] + 0.5 - cx, q[1] + 0.5 - cy) < Math.hypot(p[0] + 0.5 - cx, p[1] + 0.5 - cy) - 1e-9 ? q : p)); [cx, cy] = [px + 0.5, py + 0.5]; }
    const [tx, ty] = [Math.floor(cx), Math.floor(cy)];
    out.get(kinds.get(w.tile(tx, ty))!.key)!.center = { x: cx - tx - 0.5, z: cy - ty - 0.5, size: full ? Math.min(2.2, 1 + 0.6 * (Math.min(a, b) - 1)) : 1 };
    const first = kinds.get(start)!;
    const wet = w.rules.clutter.items[first.kind]!.water === true;
    const sides = part.flatMap(([x, y]) => { const p = out.get(kinds.get(w.tile(x, y))!.key)!; return SIDES.map(([dx, dy], d) => ({ x, y, d, i: x + dx, j: y + dy, p })).filter((s) => !s.p.joins[s.d] && w.isLand(s.i, s.j)); });
    for (const [x, y] of part) Object.assign(out.get(kinds.get(w.tile(x, y))!.key)!, { tone: start, round: full && a === 2 && b === 2, ...(full && a === 3 && b === 3 ? { pavilion: true } : {}), ...(wet ? { level: level(start) } : {}) });
    if (wet) {
      // Na břeh vede jediná lávka, nejraději k cestě.
      const lead = sides.filter((s) => !w.structureAt(s.i, s.j) && w.depthAt(s.i + 0.5, s.j + 0.5) < 0.06 && Math.abs(high(s.i, s.j) - level(start)) < 0.7).sort((s, o) => Number(roadAt(w, o.i, o.j)) - Number(roadAt(w, s.i, s.j)))[0];
      if (lead) lead.p.bank = lead.d;
    } else if (w.rules.clutter.items[first.kind]!.tent && w.rules.clutter.items[first.kind]!.tent !== 'any') {
      for (const [x, y] of part) { const { key, kind } = kinds.get(w.tile(x, y))!; const d = runOf(w.rules.clutter.items[kind]!, key % SLOTS); const p = out.get(key)!; p.run = { ahead: p.joins[d]!, behind: p.joins[(d + 2) % 4]! }; }
    } else {
      // Vchod do stanu míří k cestě, jinak na jih, a co nejblíž ke středu.
      const cost = (s: (typeof sides)[number]): number => Math.hypot(s.x + 0.5 - x0 - a / 2, s.y + 0.5 - y0 - b / 2) - (roadAt(w, s.i, s.j) ? 6 : 0) - (s.d === 1 ? 2 : 0) + (w.structureAt(s.i, s.j) ? 9 : 0);
      const way = sides.reduce<(typeof sides)[number] | null>((p, s) => (p === null || cost(s) < cost(p) - 1e-9 ? s : p), null);
      if (way) way.p.door = way.d;
    }
  }
  return out;
}

/** Kde věc stojí a jak je natočená. */
function standOf(w: World, key: number, kind: string, level?: number): { at: [number, number, number]; turn: number; edge?: Edge } {
  const t = Math.floor(key / SLOTS);
  const slot = key % SLOTS;
  const [x, y] = [t % w.w, Math.floor(t / w.w)];
  if (slot >= CENTER) return { at: [x + 0.5, (w.rules.clutter.items[kind]?.field ? fieldFloor(w, x, y) : null) ?? w.ground(x + 0.5, y + 0.5), y + 0.5], turn: ((slot - CENTER) * Math.PI) / 2 };
  const [dx, dy] = SIDES[slot]!;
  if (w.rules.clutter.items[kind]?.rampart && w.structureAt(x, y) && rampartProblem(w, x, y, slot, kind) === null) { const p = rampartSpot(w, x, y, slot); return { at: [p.x, p.h, p.z], turn: TURN[slot]! }; }
  const rule = w.rules.clutter.items[kind];
  if (rule?.water) {
    const e = edgeAbove(w, x, y, slot);
    if (e && (e.pier || w.bevels[w.tile(x, y)])) { const by = e.pier ? 0.03 : 0.06; return { at: [e.px + e.out[0] * by, e.deck, e.pz + e.out[1] * by], turn: Math.atan2(-e.out[0], e.out[1]) }; }
  } else if (rule) {
    const e = edgeOf(w, x, y, slot, pierAt(w, x, y) ? level : undefined);
    // Věci stojí za obrubníkem, schody a žebříky visí přímo z hrany.
    if (e && (rule.edge !== undefined || e.pier || w.bevels[w.tile(x, y)])) { const by = rule.edge !== undefined ? 0 : e.pier ? -0.02 : -0.06; return { at: [e.px + e.out[0] * by, e.deck, e.pz + e.out[1] * by], turn: Math.atan2(e.out[0], -e.out[1]), edge: e }; }
  }
  const off = 0.5 + (w.fences.size > 0 && fenced(w, x, y, slot) ? -0.09 : reach(w, x, y, slot));
  const [px, pz] = [x + 0.5 + dx * off, y + 0.5 + dy * off];
  return { at: [px, w.ground(px - dx * 0.12, pz - dy * 0.12), pz], turn: TURN[slot]! };
}
/** level = hladina pro věci na vodě; cold = plameny se kreslí zvlášť. */
function placeItem(m: MeshBuilder, w: World, key: number, kind: string, pool: Pool | undefined, level: number, cold = false, foot?: number): void {
  if (w.rules.clutter.items[kind]?.cut) {
    const t = Math.floor(key / SLOTS);
    const [x, y, d] = [t % w.w, Math.floor(t / w.w), key % SLOTS];
    // Náhled před položením si tvar teprve spočítá.
    const s: Stair | null = w.stairs.get(t) ?? stairOf(w, kind, x, y, d);
    if (!s) return;
    const [ox, oy] = SIDES[d]!;
    m.stamp(modelOf(kind, { seed: key % 9973, season: w.climate.season, quay: landAt(w, x, y) === 'poust' ? 'sand' : 'stone', foot: s.foot - s.top, flip: s.flip }), x + 0.5 + ox / 2, s.top, y + 0.5 + oy / 2, Math.atan2(ox, -oy));
    return;
  }
  if (w.rules.clutter.items[kind]?.climb) {
    const t = Math.floor(key / SLOTS);
    const [x, y, d] = [t % w.w, Math.floor(t / w.w), key % SLOTS];
    // Náhled na nevhodném místě schodiště neukáže, červený rámeček stačí.
    if (d < CENTER && rampartProblem(w, x, y, d, kind) === null) if (w.rules.clutter.items[kind]!.roof) roofClimbModel(m, w, x, y, d); else climbModel(m, x + 0.5, y + 0.5, SIDES[d]!, climbOf(w, x, y, d), kind.endsWith('kamen'), key % 9973);
    return;
  }
  const { at, turn, edge } = standOf(w, key, kind, level);
  if (w.rules.clutter.items[kind]?.arbor) {
    m.stamp(modelOf(kind, { seed: key % 9973, season: w.climate.season, pool, axis: key % 2 }), at[0], 0, at[2], 0, 1, (px, pz) => w.ground(Math.min(w.w - 1.001, Math.max(0, px)), Math.min(w.h - 1.001, Math.max(0, pz))));
    return;
  }
  const quay = !edge ? undefined : edge.pier === 'molo_prkna' ? 'wood' as const : edge.pier || landAt(w, edge.x, edge.y) === 'poust' ? 'sand' as const : 'stone' as const;
  const one = modelOf(kind, { seed: key % 9973, season: w.climate.season, pool, cold, ...(edge ? { quay, foot: (foot ?? footOf(w, edge)) - edge.deck, room: edge.pier ? 2 * PIER_HALF : 0.92 } : {}) });
  m.stamp(one, at[0], w.rules.clutter.items[kind]?.water ? pool?.level ?? level : at[1], at[2], pool && !pool.run ? 0 : turn);
}
const fenced = (w: World, x: number, y: number, d: number): boolean => w.fences.has(w.tile(x + Math.min(0, SIDES[d]![0]), y + Math.min(0, SIDES[d]![1])) * 2 + (d % 2));

function placeFence(m: MeshBuilder, w: World, e: number, kind: string): void {
  const { x, y, d } = edgeAt(w, e);
  // Východní hrana vede podél osy z, jižní podél osy x.
  const next = w.fences.has(d === 0 ? (w.tile(x, y) + w.w) * 2 : (w.tile(x, y) + 1) * 2 + 1);
  const one = modelOf(kind, { seed: e % 9973, season: w.climate.season, ends: [true, next] });
  m.stamp(one, d === 0 ? x + 1 : x + 0.5, 0, d === 0 ? y + 0.5 : y + 1, d === 0 ? Math.PI / 2 : 0, 1, (px, pz) => w.ground(Math.min(w.w - 1.001, px), Math.min(w.h - 1.001, pz)));
}
