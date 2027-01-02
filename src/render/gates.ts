import * as THREE from 'three';
import { isMasonry, SIDES, stepOf, type Way } from '../sim/houses';
import type { HouseMaterialRule, HouseStyleRule } from '../sim/rules';
import type { World } from '../sim/world';
import { archAt, arched, archPlate, type ArchShape, bar, block, DARK, doorLeaf, doorTop, FRAME, panel, PLINTH, type Seg, shifted, seedAt, spot, STONE, TILE, TIMBER, tint } from './houseParts';
import { hash, type MeshBuilder, type V3, wood } from './meshBuilder';

/** Vrata velkých domů a kůlen, průjezdy na nádvoří hradů, nárožní kameny a prkenné stěny. */

const PLANK = wood('#7a5230');
/** Půlka šířky průjezdu; od spodku oblouku nahoru je klenba. */
const HALF = 0.24;
/** Dlažba průjezdu leží na soklu. */
const SILL = 0.052;

const both = (m: MeshBuilder, a: V3, b: V3, c: V3, d: V3, color: THREE.Color): void => { m.quad(a, b, c, d, color); m.quad(d, c, b, a, color); };

/** Nájezd z prahu na zem. */
function ramp(m: MeshBuilder, s: Seg, u0: number, u1: number, top: number, ground: number): void {
  const drop = Math.max(0, top - ground);
  const far = Math.min(0.62, 0.12 + drop * 1.1);
  const c = tint(PLINTH, 1.06);
  m.quad(spot(s, u0, ground - 0.02, far), spot(s, u1, ground - 0.02, far), spot(s, u1, top, 0), spot(s, u0, top, 0), c);
  for (const [u, k] of [[u0, 1], [u1, -1]] as const) {
    const [a, b, d] = [spot(s, u, ground - 0.2, 0), spot(s, u, ground - 0.2, far), spot(s, u, top, 0)];
    if (k > 0) m.tri(a, b, d, tint(c, 0.85)); else m.tri(b, a, d, tint(c, 0.85));
  }
}

/** Dvoukřídlá vrata; hoist = nákladová vrata v patře s trámem na kladku. */
export function gateway(m: MeshBuilder, w: World, s: Seg, rule: HouseStyleRule, mat: HouseMaterialRule, base: number, u: number, hoist = false): void {
  const masonry = isMasonry(mat);
  const desert = rule.look === 'desert' && masonry;
  const half = Math.min(hoist ? 0.12 : 0.2, s.len / 2 - 0.06);
  const high = Math.min(rule.floorHeight - 0.1, hoist ? 0.42 : 0.58);
  const [u0, u1] = [u - half, u + half];
  const wood = tint(PLANK, masonry ? 0.85 : 1.05);
  const chosen = doorTop(s.shape);
  let spring = base + high - (masonry ? half * (desert ? 1.5 : 1) : 0);
  if (chosen) spring = doorLeaf(m, s, u, half * 2, base, base + high, chosen, 0.022, masonry ? STONE : TIMBER, wood);
  else if (desert) {
    panel(m, s, u0 - 0.06, u1 + 0.06, base, base + high + 0.03, 0.022, TILE);
    arched(m, s, u, half * 2 + 0.03, base, spring, 0.027, FRAME, 'horseshoe');
    arched(m, s, u, half * 2 - 0.02, base, spring, 0.031, wood, 'horseshoe');
  } else if (masonry) {
    // Ostění z klínů.
    arched(m, s, u, half * 2 + 0.1, base, spring, 0.022, STONE);
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) { const y = base + (i * (spring - base)) / 4; panel(m, s, u + side * (half + 0.03) - 0.034, u + side * (half + 0.03) + 0.034, y, y + (spring - base) / 4 - 0.008, 0.024 + 0.001 * (i % 2), tint(STONE, i % 2 ? 1.08 : 0.92)); }
    arched(m, s, u, half * 2, base, spring, 0.03, wood);
    block(m, s, u - 0.022, u + 0.022, 0, 0.045, base + high - 0.01, base + high + 0.06, tint(STONE, 1.1));
  } else {
    panel(m, s, u0 - 0.028, u1 + 0.028, base, base + high + 0.028, 0.022, TIMBER);
    panel(m, s, u0, u1, base, base + high, 0.03, wood);
  }
  const n = Math.round((2 * half) / 0.05);
  for (let i = 1; i < n; i++) { const v = u0 + (i * 2 * half) / n; panel(m, s, v - 0.002, v + 0.002, base, spring, 0.033, DARK); }
  panel(m, s, u - 0.006, u + 0.006, base, base + high - 0.01, 0.035, DARK);
  for (const side of [-1, 1]) {
    const [a, b] = side < 0 ? [u0 + 0.012, u - 0.014] : [u + 0.014, u1 - 0.012];
    if (masonry) for (const y of [0.07, (spring - base) * 0.85]) panel(m, s, a, b, base + y, base + y + 0.02, 0.036, DARK);
    else {
      for (const y of [0.03, high - 0.055]) panel(m, s, a, b, base + y, base + y + 0.026, 0.036, tint(TIMBER, 1.15));
      bar(m, s, [side < 0 ? a : b, base + 0.05], [side < 0 ? b : a, base + high - 0.05], 0.012, 0.035, tint(TIMBER, 1.1));
    }
    panel(m, s, u + side * 0.035 - 0.009, u + side * 0.035 + 0.009, base + 0.2, base + 0.225, 0.041, FRAME);
  }
  if (hoist) {
    block(m, s, u - 0.018, u + 0.018, 0, 0.3, base + high + 0.05, base + high + 0.085, TIMBER);
    const p = spot(s, u, 0, 0.26);
    m.branch([p[0], base + high + 0.05, p[2]], [p[0], base + 0.12, p[2]], 0.005, 0.005, FRAME, 3);
    return;
  }
  const g = spot(s, u, 0, 0.2);
  ramp(m, s, u0 - 0.02, u1 + 0.02, base + 0.012, stepOf(w, s.x, s.y, g[0], g[2]));
}

export interface WayStyle { color: THREE.Color; shape: ArchShape; wood: THREE.Color }
/** Zeď s otvorem průjezdu; draw nakreslí kus zdi vedle něj. */
export function wayEnd(m: MeshBuilder, s: Seg, base: number, h: number, ground: number, outside: boolean, o: WayStyle, draw: (part: Seg) => void): void {
  const [u0, u1] = [s.mid - HALF, s.mid + HALF];
  const { spring, top } = vault(base, h, o.shape);
  for (const [a, b, left] of [[0, u0, true], [u1, s.len, false]] as const) draw({ ...shifted(s, a, b, 0), ends: left ? [s.ends[0], false] : [false, s.ends[1]] });
  archPlate(m, s, u0, u1, spring, base + h, -0.07, 0, o.shape, o.color);
  const trim = tint(STONE, 1.05);
  for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
    const y = base + (i * (spring - base)) / 4;
    const edge = s.mid + side * (HALF + 0.028);
    block(m, s, edge - 0.03, edge + 0.03, 0, 0.018 + 0.006 * (i % 2), y, y + (spring - base) / 4 - 0.006, tint(trim, i % 2 ? 0.92 : 1.05));
  }
  // Klenáky kolem oblouku.
  const grow = (HALF + 0.055) / HALF;
  const rib = (i: number, k: number): V3 => { const t = i / 4 - 1; return spot(s, s.mid + t * HALF * k, Math.min(base + h - 0.005, spring + archAt(o.shape, t) * 2 * HALF * k), 0.022); };
  for (let i = 0; i < 8; i++) m.quad(rib(i, 1), rib(i + 1, 1), rib(i + 1, grow), rib(i, grow), tint(trim, i % 2 ? 0.92 : 1.05));
  block(m, s, s.mid - 0.03, s.mid + 0.03, -0.02, 0.04, top - 0.005, Math.min(base + h, top + 0.07), trim);
  // Otevřená křídla vrat leží podél stěn průjezdu.
  for (const side of [-1, 1]) {
    const v = s.mid + side * (HALF - 0.022);
    block(m, s, v - 0.011, v + 0.011, -0.09 - HALF * 0.95, -0.08, base + SILL, spring - 0.01, o.wood);
    for (const y of [0.1, 0.3]) block(m, s, v - side * 0.013 - 0.004, v - side * 0.013 + 0.004, -0.08 - HALF * 0.9, -0.09, base + SILL + y, base + SILL + y + 0.022, DARK);
  }
  // Zvednutá mříž vykukuje pod klenbou.
  if (outside) for (let i = -2; i <= 2; i++) { const p = spot(s, s.mid + i * 0.08, 0, -0.04); m.branch([p[0], top, p[2]], [p[0], top - 0.12, p[2]], 0.009, 0.003, DARK, 4); }
  ramp(m, s, u0 - 0.03, u1 + 0.03, base + SILL, ground);
}
function vault(base: number, h: number, shape: ArchShape): { spring: number; top: number } {
  const rise = archAt(shape, 0) * 2 * HALF;
  const top = base + Math.min(h - 0.04, SILL + 0.68);
  return { spring: top - rise, top };
}
/** Vnitřek průjezdu mezi oběma zdmi. */
export function wayTunnel(m: MeshBuilder, a: Seg, b: Seg, way: Way, h: number, o: WayStyle): void {
  const { top } = vault(way.base, h, o.shape);
  const y = way.base + SILL;
  const [p0, p1, q0, q1] = [[a, a.mid - HALF], [a, a.mid + HALF], [b, b.mid + HALF], [b, b.mid - HALF]].map(([s, u]) => (v: number): V3 => spot(s as Seg, u as number, v)) as [(v: number) => V3, (v: number) => V3, (v: number) => V3, (v: number) => V3];
  both(m, p0(y), q0(y), q0(top), p0(top), tint(o.color, 0.72));
  both(m, p1(y), q1(y), q1(top), p1(top), tint(o.color, 0.72));
  both(m, p0(top), q0(top), q1(top), p1(top), tint(o.color, 0.55));
  both(m, p0(y), p1(y), q1(y), q0(y), tint(PLINTH, 0.95));
}

/** Nárožní kameny na konci zdi; kvádry se střídají dlouhé a krátké, na sousední zdi obráceně. */
export function quoins(m: MeshBuilder, s: Seg, left: boolean, y0: number, h: number, c: THREE.Color): void {
  m.mark('narozi');
  const n = Math.max(3, Math.round(h / 0.13));
  for (let i = 0; i < n; i++) {
    const long = (i + s.d) % 2 === 0;
    const l = Math.min(s.len * 0.4, long ? 0.095 : 0.055);
    const [a, b] = left ? [-0.013, l] : [s.len - l, s.len + 0.013];
    panel(m, s, a, b, y0 + (i * h) / n + 0.006, y0 + ((i + 1) * h) / n - 0.006, 0.013, tint(c, 0.95 + 0.1 * hash(s.x, s.y, i, s.d)));
  }
}

/** Pravoúhlé okno přes dvě patra s kamenným křížem a římsou. */
export function grandWindow(m: MeshBuilder, s: Seg, u: number, lo: number, hi: number, glass: THREE.Color, variant: number): void {
  m.mark('vysoka');
  const w = 0.17;
  const [a, b] = [u - w / 2, u + w / 2];
  panel(m, s, a - 0.028, b + 0.028, lo - 0.03, hi + 0.03, 0.014, STONE);
  panel(m, s, a, b, lo, hi, 0.02, glass);
  panel(m, s, u - 0.009, u + 0.009, lo, hi, 0.025, STONE);
  for (let i = 1; i < 5; i++) { const y = lo + ((hi - lo) * i) / 5; panel(m, s, a, b, y - (i === 3 ? 0.01 : 0.004), y + (i === 3 ? 0.01 : 0.004), 0.024, i === 3 ? STONE : FRAME); }
  block(m, s, a - 0.04, b + 0.04, 0, 0.045, lo - 0.05, lo - 0.028, STONE);
  block(m, s, a - 0.04, b + 0.04, 0, 0.045, hi + 0.03, hi + 0.052, STONE);
  if (variant === 0) m.tri(spot(s, a - 0.04, hi + 0.052, 0.022), spot(s, b + 0.04, hi + 0.052, 0.022), spot(s, u, hi + 0.125, 0.022), STONE);
  if (variant === 1) arched(m, s, u, w + 0.05, hi + 0.05, hi + 0.05, 0.02, STONE);
}

/** Prkenná stěna kůlny: svislá prkna, trámek nahoře a větrací štěrbiny. */
export function plankWall(m: MeshBuilder, s: Seg, y0: number, y1: number, c: THREE.Color, seed: number): void {
  const n = Math.max(1, Math.round(s.len / 0.085));
  for (let i = 0; i < n; i++) panel(m, s, (i * s.len) / n, ((i + 1) * s.len) / n, y0, y1, 0.003 * (i % 2), tint(c, 0.78 + 0.32 * hash(seed, i, s.d)));
  if (s.party) return;
  panel(m, s, 0, s.len, y1 - 0.05, y1 - 0.02, 0.014, TIMBER);
  if (s.ends[0]) panel(m, s, 0, 0.035, y0, y1 - 0.02, 0.013, TIMBER);
  if (s.ends[1]) panel(m, s, s.len - 0.035, s.len, y0, y1 - 0.02, 0.013, TIMBER);
}
/** Větrák kůlny a občas opřený žebřík. */
export function shedTrim(m: MeshBuilder, s: Seg, y0: number, y1: number, seed: number): void {
  if (s.len < 0.4) return;
  for (let i = -1; i <= 1; i++) panel(m, s, s.mid + i * 0.05 - 0.012, s.mid + i * 0.05 + 0.012, y1 - 0.16, y1 - 0.08, 0.008, DARK);
  if (hash(seed, ...seedAt(s)) > 0.35) return;
  const u = s.mid + 0.22;
  for (const v of [u, u + 0.09]) m.branch(spot(s, v, y0 - 0.02, 0.12), spot(s, v, y1 - 0.04, 0.02), 0.009, 0.009, PLANK, 4);
  for (let i = 1; i < 5; i++) { const t = i / 5; m.branch(spot(s, u, y0 + (y1 - y0) * t, 0.12 - 0.1 * t), spot(s, u + 0.09, y0 + (y1 - y0) * t, 0.12 - 0.1 * t), 0.007, 0.007, PLANK, 3); }
}

/** Je konec zdi vypuklý roh domu? Za ním musí začínat zeď obrácená tím směrem. */
export function outerCorner(all: Seg[], s: Seg, left: boolean): boolean {
  if (!s.ends[left ? 0 : 1]) return false;
  const [nx, nz] = SIDES[s.d]!;
  const [tx, tz] = left ? [-nz, nx] : [nz, -nx];
  const p = spot(s, left ? 0 : s.len, 0);
  return all.some((o) => {
    if (o.party || SIDES[o.d]![0] !== tx || SIDES[o.d]![1] !== tz) return false;
    const q = spot(o, left ? o.len : 0, 0);
    return Math.abs(q[0] - p[0]) + Math.abs(q[2] - p[2]) < 1e-3;
  });
}
