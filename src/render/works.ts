import * as THREE from 'three';
import { axleOver, bankAt, craftsOf, isBuilt, type Race, RACE_DEEP, raceWet, type Shore, type WaterStyle, waterStyle, WHEEL_OFF, WHEEL_R, windmillAt } from '../sim/crafts';
import { houseStyle, seedOf, SIDES, unitBase, isGone } from '../sim/houses';
import type { World } from '../sim/world';
import { boatOf, BOATS, mooring, punt } from './boats';
import { HUB, SAIL_OFF } from './craftModels';
import { ARCADE_DEPTH, block, type Seg, segOf, shifted, spot, STONE, TILE, TIMBER, tint } from './houseParts';
import { insetsOf } from '../sim/housePlan';
import { hash, MeshBuilder, type V3, wood } from './meshBuilder';
import { FLAME } from './snow';
import { frontKey, waterfront } from '../sim/waterfront';

/** Co se u domů hýbe nebo závisí na hladině: mlýnská kola, větrníky, mola a lodě. Simulace o tom neví, jen sem dodává vodu. */

const PLANK = wood('#8a6643');
const WET = wood('#54402c');
const CLOTH = new THREE.Color('#e9e0cb');
const REED = new THREE.Color('#d2b878');
const CLAY = new THREE.Color('#b8694a');
const STREAM = new THREE.Color('#6fa9c4');
const SAND = new THREE.Color('#cdb184');

/** Evropské kolo s lopatkami; osa z. */
export function wheelModel(desert: boolean): MeshBuilder {
  const m = new MeshBuilder();
  const R = radiusOf(desert);
  const [n, half] = desert ? [20, 0.045] : [14, 0.07];
  const at = (i: number, r: number, z: number): [number, number, number] => { const f = (i / n) * Math.PI * 2; return [Math.cos(f) * r, Math.sin(f) * r, z]; };
  for (const z of [-half, half]) {
    for (let i = 0; i < n; i++) { m.branch(at(i, R * 0.93, z), at(i + 1, R * 0.93, z), 0.018, 0.018, PLANK); if (desert) m.branch(at(i, R * 0.6, z), at(i + 1, R * 0.6, z), 0.011, 0.011, PLANK); }
    for (let i = 0; i < n; i += 2) m.branch([0, 0, z], at(i, R * 0.93, z), 0.014, 0.012, TIMBER);
  }
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [at(i, R * (desert ? 0.9 : 0.78), -half), at(i, R * (desert ? 0.9 : 0.78), half), at(i, R, half), at(i, R, -half)];
    m.quad(a, b, c, d, WET);
    m.quad(d, c, b, a, WET);
    // Noria nese po obvodu hliněné džbány.
    if (desert) { const p = at(i + 0.5, R * 0.97, half + 0.03); m.blob(p[0], p[1], p[2], 0.032, 0.032, 0.04, 0, i, CLAY, 0); }
  }
  m.branch([0, 0, -half - 0.12], [0, 0, half + 0.14], 0.03, 0.03, TIMBER, 6);
  return m;
}
export const radiusOf = (desert: boolean): number => (desert ? 0.74 : WHEEL_R);

/** Čtyři lopatky větrného mlýna; osa z. */
export function sailsModel(): MeshBuilder {
  const m = new MeshBuilder();
  const R = 0.95;
  for (let i = 0; i < 4; i++) {
    const [c, s] = [Math.cos((i * Math.PI) / 2 + 0.4), Math.sin((i * Math.PI) / 2 + 0.4)];
    const p = (r: number, o: number, z = 0): [number, number, number] => [c * r - s * o, s * r + c * o, z];
    m.branch([0, 0, 0], p(R, 0), 0.02, 0.011, TIMBER);
    for (let k = 0; k <= 6; k++) m.branch(p(0.22 + k * 0.12, 0, 0.004), p(0.22 + k * 0.12, 0.17, 0.03), 0.006, 0.006, PLANK, 3);
    m.branch(p(0.22, 0.17, 0.03), p(0.94, 0.17, 0.03), 0.007, 0.007, PLANK, 3);
    const q = [p(0.24, 0.01, 0.014), p(0.92, 0.01, 0.014), p(0.92, 0.165, 0.04), p(0.24, 0.165, 0.04)] as const;
    m.quad(q[0], q[1], q[2], q[3], CLOTH);
    m.quad(q[3], q[2], q[1], q[0], CLOTH);
  }
  m.branch([0, 0, -0.04], [0, 0, 0.05], 0.045, 0.03, TIMBER, 6);
  return m;
}
/** Svislý perský větrník; osa y, pata v nule. */
export function rotorModel(): MeshBuilder {
  const m = new MeshBuilder();
  m.branch([0, 0, 0], [0, 0.86, 0], 0.022, 0.018, TIMBER, 6);
  for (let i = 0; i < 6; i++) {
    const [c, s] = [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)];
    for (const y of [0.1, 0.42, 0.74]) m.branch([0, y, 0], [c * 0.245, y, s * 0.245], 0.007, 0.007, TIMBER, 3);
    const q = [[c * 0.08, 0.08, s * 0.08], [c * 0.245, 0.08, s * 0.245], [c * 0.245, 0.76, s * 0.245], [c * 0.08, 0.76, s * 0.08]] as [number, number, number][];
    m.quad(q[0]!, q[1]!, q[2]!, q[3]!, REED);
    m.quad(q[3]!, q[2]!, q[1]!, q[0]!, tint(REED, 0.85));
  }
  return m;
}

export interface Site { kind: Shore['kind'] | 'vitr'; /** Podle slohu se liší kůly a loď. */ style: WaterStyle; /** Hráč loď uklidil. */ bare?: boolean; x: number; y: number; d: number; base: number; inset: number; desert: boolean; seed: number; /** Vítr: výška, na které stojí mlýn. */ top: number; /** Kolik čtverců domu pokračuje podél zdi doleva a doprava. */ room: [boolean, boolean]; /** O kolik je před zeď předsazená arkáda. */ lead: number }
/** Místa, kde u domů něco běží nebo leží na vodě. */
export function sitesOf(w: World, only?: [number, number][]): Site[] {
  const out: Site[] = [];
  const all = craftsOf(w);
  for (const tiles of only ? [only] : all.units) {
    const [x0, y0] = tiles[0]!;
    const first = w.structureAt(x0, y0)!;
    const rule = houseStyle(w, first);
    const base = unitBase(w, x0, y0);
    const own = (x: number, y: number): boolean => tiles.some(([i, j]) => i === x && j === y);
    const common = { base, inset: rule.inset, desert: rule.look === 'desert', seed: seedOf(first.house!), top: 0, room: [false, false] as [boolean, boolean], lead: 0, style: waterStyle(w, tiles) ?? 'prosty' as WaterStyle };
    const fronts = waterfront(w, tiles);
    if (all.of.get(w.tile(x0, y0)) === 'vetrny_mlyn') {
      const m = windmillAt(w, tiles);
      const n = w.structureAt(m.x, m.y)!.house!.floors.length;
      out.push({ ...common, kind: 'vitr', ...m, top: base + n * rule.floorHeight, inset: insetsOf(w, tiles, rule, n)[n - 1]! });
    }
    for (const [x, y] of tiles) for (const e of w.structureAt(x, y)!.house!.shore ?? []) {
      const [nx, nz] = SIDES[e.d]!;
      if (e.kind === 'rybnik') { out.push({ ...common, kind: e.kind, x: e.at![0], y: e.at![1], d: e.d, bare: isGone(w.structureAt(x, y)!.house, 'pramice') }); continue; }
      out.push({ ...common, kind: e.kind, x, y, d: e.d, bare: isGone(w.structureAt(x, y)!.house, 'lod', e.d), room: [own(x - nz, y + nx), own(x + nz, y - nx)], lead: e.kind === 'molo' && fronts.get(frontKey(x, y, e.d))?.arcade ? ARCADE_DEPTH + 0.015 : 0 });
    }
  }
  return out;
}
export const wallOf = (o: Site): Seg => { const [dx, dy] = SIDES[o.d]!; const lo = dx !== 0 ? o.y : o.x; return segOf(o.x, o.y, o.d, (dx !== 0 ? o.x : o.y) + (dx + dy > 0 ? 1 - o.inset : o.inset), lo, lo + 1); };
/** Jak daleko od zdi a jak vysoko je střed kola. */
export const wheelSpot = (o: Site, gap: number, level: number): { off: number; y: number } => ({ off: o.inset + gap + (o.desert ? 0.1 : WHEEL_OFF), y: level + axleOver(radiusOf(o.desert)) });

/** Ze které strany kola náhon přichází: −1 zleva, 1 zprava při pohledu na zeď, 0 zepředu. */
export function raceSide(o: Site, race: Race): -1 | 0 | 1 {
  const [nx, nz] = SIDES[o.d]!;
  for (let i = 1; i < race.path.length; i++) { const v = (race.path[i]![0] - race.path[i - 1]![0]) * nz - (race.path[i]![1] - race.path[i - 1]![1]) * nx; if (Math.abs(v) > 0.5) return v > 0 ? 1 : -1; }
  return 0;
}

/** Šikmý trám mezi body a, b; o je příčně, h svisle. */
function beam(m: MeshBuilder, a: V3, b: V3, side: [number, number], o0: number, o1: number, h0: number, h1: number, c: THREE.Color): void {
  const p = (q: V3, o: number, h: number): V3 => [q[0] + side[0] * o, q[1] + h, q[2] + side[1] * o];
  m.quad(p(a, o0, h1), p(a, o1, h1), p(b, o1, h1), p(b, o0, h1), c);
  m.quad(p(b, o0, h0), p(b, o1, h0), p(a, o1, h0), p(a, o0, h0), tint(c, 0.7));
  m.quad(p(a, o1, h0), p(b, o1, h0), p(b, o1, h1), p(a, o1, h1), c);
  m.quad(p(b, o0, h0), p(a, o0, h0), p(a, o0, h1), p(b, o0, h1), c);
  m.quad(p(a, o0, h0), p(a, o1, h0), p(a, o1, h1), p(a, o0, h1), c);
  m.quad(p(b, o1, h0), p(b, o0, h0), p(b, o0, h1), p(b, o1, h1), c);
}

/**
 * Všechny náhony najednou jako síť dřevěných koryt na kozách. Společný úsek se kreslí jen jednou a v místě, kde se koryta stékají,
 * chybí bočnice. Suché náhony zůstanou stát, jen v nich neteče voda.
 */
export function flumes(m: MeshBuilder, w: World, races: { race: Race; wet: boolean; spill: number }[]): void {
  const key = (p: readonly number[]): string => `${p[0]!.toFixed(2)},${p[1]!.toFixed(2)}`;
  interface Knot { p: [number, number, number]; to: Set<string>; wet: boolean; source: boolean; wheel: boolean }
  const knots = new Map<string, Knot>();
  const knot = (p: [number, number, number]): Knot => { let k = knots.get(key(p)); if (!k) knots.set(key(p), k = { p, to: new Set(), wet: false, source: false, wheel: false }); return k; };
  for (const { race: { path }, wet } of races) path.forEach((p, i) => {
    const k = knot(p);
    k.wet ||= wet;
    if (i === 0) k.wheel = true;
    if (i === path.length - 1) k.source = true;
    if (i > 0) { k.to.add(key(path[i - 1]!)); knot(path[i - 1]!).to.add(key(p)); }
  });
  const wheels = [...knots.values()].filter((k) => k.wheel).map((k) => k.p);
  const floor = (p: readonly number[]): V3 => [p[0]!, p[2]! - RACE_DEEP, p[1]!];
  for (const [id, a] of knots) for (const other of a.to) {
    if (other < id) continue;
    const b = knots.get(other)!;
    const [A, B] = [floor(a.p), floor(b.p)];
    const len = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (len < 0.01) continue;
    const [dx, dz] = [(B[0] - A[0]) / len, (B[2] - A[2]) / len];
    const side: [number, number] = [-dz, dx];
    /** Bod f jednotek za a, resp. až za b. */
    const at = (f: number): V3 => [A[0] + dx * f, A[1] + ((B[1] - A[1]) * f) / len, A[2] + dz * f];
    /** O kolik část koryta přesahuje uzel; e = 0 dno, ±1 bočnice na té straně. */
    const past = (k: Knot, from: string, e: number): number => {
      const rest = [...k.to].filter((t) => t !== from).map((t) => { const q = knots.get(t)!.p; const l = Math.hypot(q[0] - k.p[0], q[1] - k.p[1]) || 1; return [(q[0] - k.p[0]) / l, (q[1] - k.p[1]) / l] as const; });
      if (rest.length === 0) return k.wheel ? -0.04 : 0;
      if (e === 0) return 0.09;
      if (rest.some(([x, z]) => (x * side[0] + z * side[1]) * e > 0.5)) return -0.09;
      return rest.some(([x, z]) => Math.abs(x * side[0] + z * side[1]) <= 0.5) ? 0.004 : 0.09;
    };
    const span = (e: number): [V3, V3] => [at(-past(a, other, e)), at(len + past(b, id, e))];
    beam(m, ...span(0), side, -0.09, 0.09, -0.014, 0, PLANK);
    if (a.wet && b.wet) beam(m, ...span(0), side, -0.07, 0.07, 0, RACE_DEEP, STREAM);
    for (const e of [-1, 1]) beam(m, ...span(e), side, e * 0.08 - 0.01, e * 0.08 + 0.01, -0.014, 0.055, TIMBER);
    for (const f of [0.02, 0.5]) {
      const q = at(f * len);
      // Kozy nesmějí stát v kole.
      if (wheels.some((p) => Math.hypot(p[0] - q[0], p[1] - q[2]) < WHEEL_R + 0.03)) continue;
      const legs = [-0.1, 0.1].map((e): V3 => [q[0] + side[0] * e, w.ground(q[0] + side[0] * e, q[2] + side[1] * e), q[2] + side[1] * e]);
      const high = q[1] - Math.max(legs[0]![1], legs[1]![1]);
      if (high < 0.06) continue;
      // Rozkročené nohy, příčník a u vyšších ještě zavětrování.
      const feet = legs.map((l, k): V3 => { const spread = Math.min(0.1, (q[1] - l[1]) * 0.08) * (k ? 1 : -1); return [l[0] + side[0] * spread, l[1] - 0.08, l[2] + side[1] * spread]; });
      legs.forEach((l, k) => m.branch(feet[k]!, [l[0], q[1] + 0.03, l[2]], 0.017, 0.015, TIMBER));
      m.branch([legs[0]![0], q[1] - 0.028, legs[0]![2]], [legs[1]![0], q[1] - 0.028, legs[1]![2]], 0.014, 0.014, TIMBER);
      if (high > 0.5) { const y0 = Math.max(feet[0]![1], feet[1]![1]) + 0.2; m.branch([feet[0]![0], y0, feet[0]![2]], [legs[1]![0], q[1] - 0.05, legs[1]![2]], 0.009, 0.009, WET); m.branch([feet[1]![0], y0, feet[1]![2]], [legs[0]![0], q[1] - 0.05, legs[0]![2]], 0.009, 0.009, WET); }
    }
  }
  for (const k of knots.values()) {
    if (!k.source) continue;
    const from = k.to.size > 0 ? knots.get([...k.to][0]!)!.p : null;
    if (!from) continue;
    // Vtok se stavidlem.
    const l = Math.hypot(k.p[0] - from[0], k.p[1] - from[1]) || 1;
    const [dx, dz] = [(k.p[0] - from[0]) / l, (k.p[1] - from[1]) / l];
    const side: [number, number] = [-dz, dx];
    const c = floor(k.p);
    for (const e of [-0.11, 0.11]) { const [qx, qz] = [c[0] + side[0] * e, c[2] + side[1] * e]; m.box(qx, qz, 0.03, 0.03, Math.min(w.ground(qx, qz), c[1]) - 0.08, c[1] + 0.34, TIMBER); }
    m.branch([c[0] - side[0] * 0.14, c[1] + 0.32, c[2] - side[1] * 0.14], [c[0] + side[0] * 0.14, c[1] + 0.32, c[2] + side[1] * 0.14], 0.018, 0.018, TIMBER);
    beam(m, [c[0] - dx * 0.01, c[1], c[2] - dz * 0.01], [c[0] + dx * 0.01, c[1], c[2] + dz * 0.01], side, -0.09, 0.09, 0.07, 0.25, tint(PLANK, 0.85));
  }
  // Nad každým kolem padá z koryta pramen na lopatky; když koryto vede dál k dalšímu mlýnu, vypadává otvorem ve dně.
  for (const { race: { path: [p, q] }, wet, spill } of races) {
    if (!wet || !p) continue;
    const l = q ? Math.hypot(q[0] - p[0], q[1] - p[1]) || 1 : 1;
    const [dx, dz] = q ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : [1, 0];
    beam(m, [p[0] + dx * 0.03, spill, p[1] + dz * 0.03], [p[0] + dx * 0.045, spill, p[1] + dz * 0.045], [-dz, dx], -0.055, 0.055, 0, p[2] - spill, STREAM);
  }
}

/** Uložení kola; up = −1 nebo 1 je strana, odkud voda přitéká. raced = kolo má náhon, ten kreslí flumes. */
export function wheelFrame(m: MeshBuilder, w: World, o: Site, gap: number, level: number, up: -1 | 1, raced = false): void {
  const s = wallOf(o);
  const { off, y } = wheelSpot(o, gap, level);
  const R = radiusOf(o.desert);
  const low = (u: number, a: number): number => { const p = spot(s, u, 0, a); return Math.min(w.ground(p[0], p[2]), level) - 0.1; };
  const far = off + (o.desert ? 0.15 : 0.18);
  if (o.desert) {
    // Noria stojí mezi zdí a zděným pilířem a vodu vylévá do žlabu na oblouku.
    block(m, s, 0.36, 0.64, far - 0.02, far + 0.08, low(0.5, far), y - 0.12, tint(SAND, 0.92));
    block(m, s, 0.42, 0.58, far - 0.02, far + 0.08, y - 0.12, y + 0.05, SAND);
    const u = 0.5 + up * (R + 0.1);
    const top = y + R * 0.72;
    block(m, s, u - 0.07, u + 0.07, off - 0.07, off + 0.07, low(u, off), top - 0.05, tint(SAND, 0.95));
    block(m, s, Math.min(u, u - up * 0.2) - 0.05, Math.max(u, u - up * 0.2) + 0.05, off - 0.09, off + 0.09, top - 0.05, top, SAND);
    block(m, s, u - 0.06, u + 0.06, -0.05, off, top - 0.04, top + 0.02, tint(SAND, 1.05));
    block(m, s, u - 0.03, u + 0.03, -0.03, off + 0.02, top + 0.02, top + 0.026, STREAM);
  } else {
    for (const e of [-0.14, 0.14]) m.branch(spot(s, 0.5 + e * 1.6, low(0.5, far), far), spot(s, 0.5, y + 0.05, far), 0.028, 0.024, TIMBER);
    block(m, s, 0.38, 0.62, far - 0.02, far + 0.02, y - 0.06, y - 0.02, TIMBER);
    if (!raced) {
      // Voda nad kolem v dosahu není: kolo běží na spodní vodu a k lopatkám ji svádějí dvě prkenné stěny se stavidlem.
      const long = o.room[up < 0 ? 0 : 1] ? 1.2 : 0.55;
      const at = (f: number): number => 0.5 + up * (R + f * long);
      for (const e of [-0.12, 0.12]) {
        block(m, s, Math.min(at(0), at(1)), Math.max(at(0), at(1)), off + e - 0.01, off + e + 0.01, level - 0.12, level + 0.06, PLANK);
        for (const f of [0.03, 0.5, 0.97]) block(m, s, at(f) - 0.014, at(f) + 0.014, off + e - 0.018, off + e + 0.018, low(at(f), off + e), level + (f > 0.9 ? 0.34 : 0.1), TIMBER);
      }
      block(m, s, at(0.97) - 0.016, at(0.97) + 0.016, off - 0.15, off + 0.15, level + 0.31, level + 0.345, TIMBER);
      block(m, s, at(0.97) - 0.01, at(0.97) + 0.01, off - 0.1, off + 0.1, level + 0.09, level + 0.25, tint(PLANK, 0.85));
    }
  }
  block(m, s, 0.42, 0.58, -0.02, 0.025, y - 0.07, y + 0.07, TIMBER);
}

/** Jak často u mola kotví loď: v Benátkách jezdí lodě i kolem, u každého vchodu by jich bylo moc. */
const MOORED: Record<WaterStyle, number> = { benatky: 0.3, sever: 0.45, arab: 0.45, prosty: 0.5 };
/** Molo nebo schody do vody před vchodem; vrací místo pro loď, když na ni zbývá voda. */
export function quayModel(m: MeshBuilder, w: World, o: Site, gap: number, level: number): { x: number; y: number; z: number; angle: number } | null {
  const s = o.lead ? shifted(wallOf(o), 0, 1, o.lead) : wallOf(o);
  gap -= o.lead;
  const low = (u: number, a: number): number => { const p = spot(s, u, 0, a); return Math.min(w.ground(p[0], p[2]), level) - 0.12; };
  const wet = (u: number, a: number): boolean => { const p = spot(s, u, 0, a); return w.isLand(Math.floor(p[0]), Math.floor(p[2])) && !w.structureAt(Math.floor(p[0]), Math.floor(p[2])) && w.depthAt(p[0], p[2]) > 0.12; };
  const deck = level + 0.07;
  const rinse = o.kind === 'lavka';
  const drop = Math.max(0, o.base - deck);
  const n = Math.max(1, Math.round(drop / 0.09));
  const run = Math.max(0.1, Math.min(0.62, drop * 0.75));
  const start = run + 0.07;
  const end = Math.max(start + (o.desert ? 0.2 : 0.3), o.inset + gap + 0.24);
  const c = o.desert ? SAND : STONE;
  const roomy = wet(0.5, end + 0.1);
  if (o.desert && !rinse) {
    // Kamenné schody vedou až pod hladinu, po stranách nízké zídky s kachlemi.
    for (let i = 0; i < n + 3; i++) {
      const a = 0.07 + (i * run) / n;
      const y = o.base - ((i + 1) * (drop + 0.0)) / n;
      if (y < level - 0.3) break;
      block(m, s, 0.29, 0.71, i === 0 ? 0 : a, a + run / n + 0.02, low(0.5, a), y, tint(c, 0.92 + 0.12 * (i % 2)));
    }
    const wall = start + 0.05;
    for (const u of [0.24, 0.72]) {
      block(m, s, u, u + 0.05, 0, wall, low(u, wall), Math.max(deck + 0.12, o.base - drop * 0.35), c);
      block(m, s, u - 0.01, u + 0.06, wall - 0.05, wall + 0.05, low(u, wall), deck + 0.24, tint(c, 1.05));
      block(m, s, u - 0.012, u + 0.062, wall - 0.052, wall + 0.052, deck + 0.24, deck + 0.27, TILE);
    }
    const p = spot(s, 0.265, 0, wall);
    m.prism(p[0], p[2], 6, 0.018, 0.026, deck + 0.29, deck + 0.35, () => FLAME);
  } else {
    for (let i = 0; i < n; i++) { const a = 0.07 + (i * run) / n; block(m, s, 0.33, 0.67, i === 0 ? 0 : a, a + run / n, low(0.5, a), o.base - ((i + 1) * drop) / n, tint(c, 0.9 + 0.12 * (i % 2))); }
    if (roomy || gap > 0.1) {
      // Prkenné molo na kůlech.
      const k = Math.max(3, Math.round((end - start) / 0.055));
      for (let i = 0; i < k; i++) { const a = start + ((end - start) * i) / k; block(m, s, 0.24, 0.76, a, a + (end - start) / k - 0.006, deck - 0.025, deck, tint(PLANK, 0.85 + 0.25 * hash(o.seed, i))); }
      for (const u of [0.28, 0.72]) for (const a of [start + 0.04, end - 0.04]) block(m, s, u - 0.018, u + 0.018, a - 0.018, a + 0.018, low(u, a), deck - 0.02, WET);
    }
    if (rinse) {
      // Koželužská lávka: káď, namočené kůže přes bidlo a žádné lodě.
      const p = spot(s, 0.36, 0, end - 0.12);
      m.prism(p[0], p[2], 9, 0.07, 0.078, deck, deck + 0.13, () => PLANK, 0, false);
      m.prism(p[0], p[2], 9, 0.073, 0.073, deck + 0.1, deck + 0.115, () => new THREE.Color('#6b4a2c'));
      for (const u of [0.52, 0.76]) block(m, s, u - 0.012, u + 0.012, end - 0.06, end - 0.036, deck - 0.02, deck + 0.3, TIMBER);
      block(m, s, 0.5, 0.78, end - 0.058, end - 0.038, deck + 0.29, deck + 0.31, TIMBER);
      for (const u of [0.54, 0.65]) block(m, s, u, u + 0.09, end - 0.066, end - 0.03, deck + 0.08, deck + 0.315, tint(new THREE.Color('#c79a6b'), u > 0.6 ? 0.85 : 1.1));
      return null;
    }
  }
  // Kůly k uvázání lodí; v poušti jen u domů v benátském slohu.
  if (o.style !== 'arab' && !o.bare) for (const u of [0.19, 0.81]) {
    if (!wet(u, end)) continue;
    const p = spot(s, u, 0, end);
    mooring(m, p[0], p[2], low(u, end), deck, o.style, o.seed);
  }
  const out = end + (o.style === 'sever' ? 0.23 : 0.17);
  if (![0.05, 0.5, 0.95].every((u) => wet(u, out)) || o.bare || hash(o.seed, o.x, o.y, 11) > MOORED[o.style]) return null;
  const p = spot(s, 0.5, 0, out);
  const q = spot(s, 1.5, 0, out);
  return { x: p[0], y: level, z: p[2], angle: Math.atan2(q[2] - p[2], q[0] - p[0]) + (hash(o.seed, 12) < 0.5 ? Math.PI : 0) };
}

/** Molo s pramicí na vesnickém rybníku; vrací místo pro pramici. */
export function pondPier(m: MeshBuilder, o: Site, level: number): { x: number; y: number; z: number; angle: number } {
  const [nx, nz] = SIDES[o.d]!;
  const at = (f: number): [number, number] => [o.x + 0.5 + nx * (1 + f), o.y + 0.5 + nz * (1 + f)];
  const one = new MeshBuilder();
  BOATS.molo_prkna!(one, { seed: o.seed, season: 'summer', pool: { joins: [false, false, false, false], corners: [false, false, false, false], center: null, bank: (o.d + 2) % 4 } });
  const [x, z] = at(-0.05);
  m.stamp(one, x, level, z, 0, 0.7);
  const [bx, bz] = at(0.36);
  return { x: bx, y: level, z: bz, angle: (nx !== 0 ? Math.PI / 2 : 0) + (hash(o.seed, 12) < 0.5 ? Math.PI : 0) };
}

/** O kolik se musí hladina pohnout, aby se molo a uložení kola postavily znovu. */
const MOVED = 0.05;
interface Turning { site: Site; mesh: THREE.Mesh; root: THREE.Group; rate: number; want: number }

/** Co se ví o vodě u jednoho místa. */
export interface WaterBy { gap: number; level: number; flow: [number, number]; race: Race | null; /** Teče náhonem voda? */ wet: boolean }
/** Voda u zdi; když vyschla, platí poslední známá hladina. */
export function waterBy(w: World, o: Site, old?: WaterBy): WaterBy {
  if (o.kind === 'vitr') return { gap: 0, level: 0, flow: [0, 0], race: null, wet: false };
  const [dx, dy] = SIDES[o.d]!;
  if (o.kind === 'rybnik') {
    const [x, y] = [o.x + dx, o.y + dy];
    const depth = w.depthAt(x + 0.5, y + 0.5);
    return { gap: 0, level: depth > 0.06 ? w.ground(x + 0.5, y + 0.5) + depth : old?.level ?? w.ground(o.x + 0.5, o.y + 0.5) - 0.15, flow: [0, 0], race: null, wet: false };
  }
  const bank = bankAt(w, o.x, o.y, o.d);
  const race = w.structureAt(o.x, o.y)?.house?.shore?.find((e) => e.kind === 'kolo' && e.d === o.d)?.race;
  // Kolo s náhonem stojí tam, kde ho postavili, ať voda dělá cokoli.
  if (o.kind === 'kolo' && isBuilt(race)) return { gap: race.gap, level: race.level, flow: bank?.flow ?? [0, 0], race, wet: raceWet(w, race) };
  const now = bank ?? { gap: old?.gap ?? 0.1, level: old?.level ?? Math.max(o.base - 0.9, w.ground(o.x + 0.5 + dx, o.y + 0.5 + dy) + 0.1), flow: [0, 0] as [number, number] };
  return { ...now, race: null, wet: false };
}

/** Co se točí: střed, natočení kolem svislé osy a tvar. */
export interface Spin { site: Site; shape: 'wheel' | 'noria' | 'sails' | 'rotor'; at: [number, number, number]; angle: number }
/** Všechno pevné, lodě, náhony a místa toho, co se točí. */
export function buildWorks(w: World, sites: Site[], banks: WaterBy[]): { fixed: MeshBuilder; boats: MeshBuilder; spins: Spin[]; races: Parameters<typeof flumes>[2] } {
  const [fixed, boats] = [new MeshBuilder(), new MeshBuilder()];
  const spins: Spin[] = [];
  const races: Parameters<typeof flumes>[2] = [];
  sites.forEach((o, i) => {
    const { gap, level, flow, race, wet } = banks[i]!;
    if (o.kind === 'rybnik') { const at = pondPier(fixed, o, level); if (o.bare) return; const boat = new MeshBuilder(); punt(boat); boats.stamp(boat, at.x, w.depthAt(at.x, at.z) > 0.06 ? at.y : w.ground(at.x, at.z) + 0.04, at.z, at.angle); return; }
    if (o.kind === 'molo' || o.kind === 'lavka') {
      const at = quayModel(fixed, w, o, gap, level);
      if (at) boats.stamp(boatOf(o.style, o.seed), at.x, at.y, at.z, at.angle);
      return;
    }
    const [nx, nz] = SIDES[o.d]!;
    const angle = o.kind === 'kolo' || !o.desert ? Math.atan2(nx, nz) : 0;
    if (o.kind === 'kolo') {
      // Vlevo při pohledu na zeď je směr (−nz, nx).
      wheelFrame(fixed, w, o, gap, level, flow[0] * nz - flow[1] * nx > 0 ? -1 : 1, race !== null);
      if (race) races.push({ race, wet, spill: level + axleOver(WHEEL_R) + WHEEL_R * 0.6 });
      const { off, y } = wheelSpot(o, gap, level);
      spins.push({ site: o, shape: o.desert ? 'noria' : 'wheel', at: [...spot(wallOf(o), 0.5, y, off)] as Spin['at'], angle });
    } else spins.push({ site: o, shape: o.desert ? 'rotor' : 'sails', at: [o.x + 0.5 + (o.desert ? 0 : nx * SAIL_OFF), o.desert ? o.top + 0.05 : o.top + HUB, o.y + 0.5 + (o.desert ? 0 : nz * SAIL_OFF)], angle });
  });
  return { fixed, boats, spins, races };
}
/** Jak rychle se má co točit: kolo podle proudu, větrník podle počasí. along = rychlost vody podél zdi doprava. */
export function spinRate(o: Site, along: number, speed: number, { race, wet }: Pick<WaterBy, 'race' | 'wet'>, rain: number): number {
  if (o.kind === 'vitr') return (rain > 0 ? 1.7 : 0.9) * (o.desert ? 1.4 : -1);
  // Vrchní voda strká do horních lopatek, kolo se tedy točí opačně než na spodní; bez vody v náhonu stojí.
  if (race) return wet ? (raceSide(o, race) || -(Math.sign(along) || 1)) * 1.3 : 0;
  return speed < 0.03 ? 0 : (Math.sign(along) || 1) * Math.min(2.2, speed * 2.5) * (o.desert ? 0.5 : 1);
}
export const spinShapes = (): Record<Spin['shape'], THREE.BufferGeometry> => ({ wheel: wheelModel(false).build(), noria: wheelModel(true).build(), sails: sailsModel().build(), rotor: rotorModel().build() });

export class Works {
  readonly group = new THREE.Group();
  private readonly fixed: THREE.Mesh;
  private readonly boats: THREE.Mesh;
  private readonly shapes = spinShapes();
  private turning: Turning[] = [];
  private sites: Site[] = [];
  private banks: WaterBy[] = [];
  private key = '';
  private timer = 0;
  private tick = -1;
  private still = 0;

  constructor(private readonly world: World, private readonly mat: THREE.Material) {
    this.fixed = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.boats = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.fixed.castShadow = this.fixed.receiveShadow = this.boats.receiveShadow = true;
    this.fixed.frustumCulled = this.boats.frustumCulled = false;
    this.group.add(this.fixed, this.boats);
  }

  /** Vrátí true, když se změnilo něco, co vrhá stín. */
  update(dt: number, time: number): boolean {
    const { rev } = this.world;
    const key = `${rev.structures},${rev.terrain}`;
    let changed = false;
    this.timer -= dt;
    if (key !== this.key) { this.key = key; this.sites = sitesOf(this.world); this.banks = this.sites.map((o) => waterBy(this.world, o)); this.rebuild(); changed = true; } else if (this.timer <= 0) {
      this.timer = 0.5;
      const now = this.sites.map((o, i) => waterBy(this.world, o, this.banks[i]));
      if (now.some((b, i) => Math.abs(b.level - this.banks[i]!.level) > MOVED || Math.abs(b.gap - this.banks[i]!.gap) > 0.15 || b.wet !== this.banks[i]!.wet)) { this.banks = now; this.rebuild(); changed = true; } else now.forEach((b, i) => { this.banks[i]!.flow = b.flow; });
      this.aim();
    }
    // Když hra stojí, stojí i kola.
    this.still = this.world.tick === this.tick ? this.still + dt : 0;
    this.tick = this.world.tick;
    const running = this.still < 0.15;
    this.boats.position.y = Math.sin(time * 1.3) * 0.012;
    for (const t of this.turning) {
      t.rate += (t.want - t.rate) * Math.min(1, dt * 1.5);
      if (!running) continue;
      if (t.site.kind === 'vitr' && t.site.desert) t.mesh.rotation.y += t.rate * dt; else t.mesh.rotation.z += t.rate * dt;
    }
    return changed;
  }

  private rebuild(): void {
    const spin = new Map(this.turning.map((t) => [`${t.site.x},${t.site.y},${t.site.d}`, t]));
    for (const t of this.turning) this.group.remove(t.root);
    const { fixed, boats, spins, races } = buildWorks(this.world, this.sites, this.banks);
    this.turning = spins.map(({ site, shape, at, angle }) => {
      const mesh = new THREE.Mesh(this.shapes[shape], this.mat);
      mesh.receiveShadow = true;
      const root = new THREE.Group();
      root.position.set(...at);
      root.rotation.y = angle;
      root.add(mesh);
      this.group.add(root);
      const old = spin.get(`${site.x},${site.y},${site.d}`);
      if (old) mesh.rotation.copy(old.mesh.rotation);
      return { site, mesh, root, rate: old?.rate ?? 0, want: 0 };
    });
    flumes(fixed, this.world, races);
    this.fixed.geometry.dispose();
    this.boats.geometry.dispose();
    this.fixed.geometry = fixed.build();
    this.boats.geometry = boats.build();
    this.aim();
  }

  private aim(): void {
    let n = 0;
    this.sites.forEach((o, i) => {
      if (o.kind === 'molo' || o.kind === 'lavka' || o.kind === 'rybnik') return;
      const [nx, nz] = SIDES[o.d]!;
      const bank = this.banks[i]!;
      const [u, v] = bank.flow;
      this.turning[n++]!.want = spinRate(o, u * nz - v * nx, Math.hypot(u, v), bank, this.world.climate.rain);
    });
  }
}
