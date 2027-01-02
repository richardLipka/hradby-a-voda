import * as THREE from 'three';
import { AISLES, type Exit, frontOf, inBody, isMasonry, SIDES, stuffOf } from '../sim/houses';
import { chapelCross, chapelDoor, chapelGable, chapelKind, chapelRidge, chapelSteeple, chapelWall, chapelWindow, type ChapelStuff, crucifix, roundWindow } from './chapel';
import { sahelKind, sahelPillar, sahelTower, sahelWindow, toron } from './sahel';

import type { World } from '../sim/world';
import { pickDetails } from '../sim/details';
import { wallDetails } from './details';
import { arched, type ArchShape, block, coverOf, DARK, FOUNDATION, FRAME, panel, plainDoor, PLINTH, type Seg, segOf, spot, STONE, tallWindow, TILE, tileArch, tileFrieze, tilePanel, TIMBER, tint } from './houseParts';
import { WALL_ART } from '../sim/mosaic';
import { type Paint, wallPaint } from './mosaicAtlas';
import { type HousePlan, materialAt } from '../sim/housePlan';
import { dome, rail } from './houseRoof';
import { hash, MeshBuilder, paint, Surface, type V3 } from './meshBuilder';
import { PANES } from './snow';

/**
 * Kostel a mešita. Tělo je obdélník s jednou, třemi nebo pěti loděmi; prostřední je nejvyšší a okna má nad střechami bočních.
 * Kaple ze dřeva, hrázdění a vepřovic mají stejný rozbor, ale jiné zdi, okna a věžičky (chapel.ts), hliněná mešita je celá v sahelBody.
 * Další církevní sloh přibude jako další větev podle „look“ zástavby, rozbor půdorysu (churchBody) zůstane společný.
 */

export const GOLD = new THREE.Color('#c9a54a');
const GLASS = PANES[0]!;
const EARTHEN = new THREE.Color('#a8603f');
const ROSE = ['#8f3b46', '#3c5f8f', '#c79a3e'].map((c) => new THREE.Color(c));
type P2 = [number, number];

/** Zeď z bodu do bodu při pohledu zvenku: kreslí se na rovné předloze a pak se otočí na místo. */
function onWall(m: MeshBuilder, a: P2, b: P2, out: P2, draw: (m: MeshBuilder, s: Seg, at: (p: P2) => number) => void): void {
  const flip = -(b[1] - a[1]) * out[0] + (b[0] - a[0]) * out[1] < 0;
  const [p, q] = flip ? [b, a] : [a, b];
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const part = new MeshBuilder();
  draw(part, { x: 0, y: 0, d: 1, a: [0, 0], len, mid: len / 2, party: false, ends: [true, true] }, (r) => ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / len);
  m.stamp(part, p[0], 0, p[1], Math.atan2(q[1] - p[1], q[0] - p[0]));
  for (const [k, n] of part.marks) m.marks.set(k, (m.marks.get(k) ?? 0) + n);
}

/** Zdivo s náznakem kvádrů a soklem. */
function masonry(m: MeshBuilder, s: Seg, y0: number, y1: number, c: THREE.Color, seed: number, low: boolean): void {
  if (y1 - y0 < 0.01) return;
  panel(m, s, 0, s.len, y0, y1, 0, c);
  for (let i = 0; i < Math.round(s.len * (y1 - y0) * 9); i++) {
    const u = hash(seed, i, 1) * (s.len - 0.14);
    const y = y0 + 0.03 + hash(seed, i, 2) * (y1 - y0 - 0.14);
    if (u > 0 && y > y0) panel(m, s, u, u + 0.13, y, y + 0.065, 0.005, tint(c, hash(seed, i, 3) > 0.5 ? 1.08 : 0.9));
  }
  if (low) block(m, s, -0.02, s.len + 0.02, -0.02, 0.03, y0, y0 + 0.2, FOUNDATION);
}

/** Růžice s barevnými skly. */
function rose(m: MeshBuilder, s: Seg, u: number, y: number, r: number): void {
  const n = 12;
  const ring = (r0: number, r1: number, off: number, color: (i: number) => THREE.Color): void => {
    for (let i = 0; i < n; i++) {
      const at = (k: number, q: number): V3 => spot(s, u + Math.cos((k / n) * Math.PI * 2) * q, y + Math.sin((k / n) * Math.PI * 2) * q, off);
      if (r0 > 0) m.quad(at(i, r0), at(i, r1), at(i + 1, r1), at(i + 1, r0), color(i)); else m.tri(at(i, 0), at(i, r1), at(i + 1, r1), color(i));
    }
  };
  ring(0, r * 1.18, 0.012, () => STONE);
  ring(0, r, 0.018, (i) => (i % 2 ? GLASS : tint(ROSE[(i / 2) % 3]!, 0.8)));
  ring(r * 0.5, r * 0.57, 0.024, () => STONE);
  ring(0, r * 0.18, 0.026, () => STONE);
  for (let i = 0; i < n; i++) { const f = (i / n) * Math.PI * 2; m.branch(spot(s, u, y, 0.022), spot(s, u + Math.cos(f) * r, y + Math.sin(f) * r, 0.022), 0.006, 0.006, STONE, 3); }
}

/** Mozaiky jedné stavby: hlavní vzor na portál, niky a kupoli, druhý na pásy. */
interface Art { main: Paint; band: Paint }
export function artOf(plan: HousePlan): Art {
  const desert = plan.rule.look === 'desert';
  const [first, n] = desert ? [0, WALL_ART.islam] : [WALL_ART.islam, WALL_ART.gotika];
  const i = Math.floor(hash(plan.unit, 131) * n);
  return { main: wallPaint(first + i), band: wallPaint(first + ((i + 1 + Math.floor(hash(plan.unit, 132) * (n - 1))) % n)) };
}

/** Slepá nika vyložená mozaikou. */
function niche(m: MeshBuilder, s: Seg, u: number, w: number, lo: number, hi: number, art: Art, c: THREE.Color): void {
  if (hi - lo < 0.45 || u < w / 2 + 0.05 || u > s.len - w / 2 - 0.05) return;
  m.mark('mozaika');
  arched(m, s, u, w + 0.05, lo - 0.025, hi - w * 0.82, 0.01, tint(c, 1.16), 'keel');
  tileArch(m, s, u, w, lo, hi - w * 0.82, 0.014, art.main, w * 0.8, 'keel');
}

/** Pás mozaiky kolem mnohobokého hranolu. */
function tileRing(m: MeshBuilder, x: number, z: number, n: number, r0: number, r1: number, y0: number, y1: number, paint: Paint, turn = 0): void {
  m.mark('mozaika');
  const side = 2 * r0 * Math.sin(Math.PI / n);
  // Kolem dokola vyjde celý počet vzorů.
  const across = Math.max(1, Math.round((n * side) / ((paint.period[0] * (y1 - y0)) / Math.min(1.2, paint.period[1])))) / n;
  const v = ((y1 - y0) / side) * across * (paint.period[0] / paint.period[1]) / 2;
  const at = (i: number, r: number, y: number): V3 => { const f = turn + (i / n) * Math.PI * 2; return [x + Math.cos(f) * r, y, z + Math.sin(f) * r]; };
  for (let i = 0; i < n; i++) m.tiled([at(i + 1, r0, y0), at(i, r0, y0), at(i, r1, y1), at(i + 1, r1, y1)], [[-(i + 1) * across, -v], [-i * across, -v], [-i * across, v], [-(i + 1) * across, v]], paint.layer);
}

/** Ustupovaný gotický portál, nebo ívan s kachli; ground = zem před ním. */
function portal(m: MeshBuilder, s: Seg, u: number, base: number, ground: number, wide: number, high: number, desert: boolean, art: Art): void {
  m.mark('mozaika');
  const shape: ArchShape = desert ? 'keel' : 'pointed';
  const spring = base + high - wide * (desert ? 0.82 : 0.87);
  if (desert) {
    block(m, s, u - wide * 0.78, u + wide * 0.78, -0.05, 0.1, ground - 0.1, base + high + 0.16, tint(TILE, 0.95));
    block(m, s, u - wide * 0.78 - 0.03, u + wide * 0.78 + 0.03, -0.05, 0.12, base + high + 0.16, base + high + 0.21, FRAME);
    // Celé průčelí ívanu je obložené, kolem zůstane úzký kamenný rám.
    tilePanel(m, s, u - wide * 0.78 + 0.025, u + wide * 0.78 - 0.025, base + 0.02, base + high + 0.135, 0.102, art.main, Math.max(0.24, wide * 0.55));
    arched(m, s, u, wide + 0.07, base, spring, 0.104, FRAME, shape);
    arched(m, s, u, wide, base, spring, 0.108, tint(TILE, 0.55), shape);
    arched(m, s, u, wide * 0.52, base, base + high * 0.38, 0.112, FRAME, 'horseshoe');
    arched(m, s, u, wide * 0.44, base, base + high * 0.38, 0.116, TIMBER, 'horseshoe');
  } else {
    for (let i = 0; i < 4; i++) arched(m, s, u, wide + 0.2 - i * 0.055, base, spring, 0.02 + i * 0.006, i % 2 ? tint(STONE, 0.8) : STONE, shape);
    arched(m, s, u, wide, base, spring, 0.046, TIMBER, shape);
    panel(m, s, u - 0.008, u + 0.008, base, spring - 0.02, 0.05, DARK);
    // Tympanon nad dveřmi.
    panel(m, s, u - wide / 2, u + wide / 2, spring - 0.03, spring, 0.052, STONE);
    tileArch(m, s, u, wide, spring, spring, 0.05, art.main, wide * 0.5, shape);
    for (const y of [0.1, 0.3]) panel(m, s, u - wide * 0.45, u + wide * 0.45, base + y, base + y + 0.018, 0.049, DARK);
    // Trojúhelný štít (vimperk) nad portálem.
    const [a, b, top] = [spot(s, u - wide / 2 - 0.13, spring + 0.06, 0.016), spot(s, u + wide / 2 + 0.13, spring + 0.06, 0.016), spot(s, u, base + high + 0.26, 0.016)];
    m.tri(a, b, top, tint(STONE, 0.93));
  }
  const n = Math.min(8, Math.max(1, Math.ceil((base - ground) / 0.08)));
  for (let i = 0; i < n; i++) block(m, s, u - wide / 2 - 0.1, u + wide / 2 + 0.1, 0, (desert ? 0.12 : 0) + 0.06 * (n - i) + 0.03, ground - 0.2, ground + ((base - ground) * (i + 1)) / n, tint(PLINTH, 1.1 - 0.05 * (i % 2)));
}

export function cross(m: MeshBuilder, x: number, z: number, y: number, alongX: boolean): void {
  m.box(x, z, 0.02, 0.02, y, y + 0.24, GOLD);
  m.box(x, z, alongX ? 0.02 : 0.13, alongX ? 0.13 : 0.02, y + 0.14, y + 0.16, GOLD);
}
/** Fiála: hranolek s jehlancem. */
function pinnacle(m: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, tip: number, c: THREE.Color): void {
  m.box(x, z, r * 2, r * 2, y0, y1, c);
  m.prism(x, z, 4, r * 1.6, 0, y1, y1 + tip, () => tint(c, 0.85), Math.PI / 4);
}
/** Tenká věžička na opěrném pilíři: dřík se štítky do čtyř stran, jehlanec s krabem a křížová kytka na hrotu. */
function spirelet(m: MeshBuilder, x: number, z: number, r: number, y0: number, y1: number, tip: number, c: THREE.Color): void {
  m.mark('fiala');
  m.box(x, z, r * 2, r * 2, y0, y1, c);
  m.box(x, z, r * 2.5, r * 2.5, y1 - r * 0.5, y1, tint(c, 1.14));
  for (const [dx, dz] of SIDES) {
    // Štítek nad slepým okénkem.
    const at = (u: number, y: number, o: number): V3 => [x + dx * o - dz * u, y, z + dz * o + dx * u];
    m.tri(at(r * 1.1, y1, r * 1.27), at(-r * 1.1, y1, r * 1.27), at(0, y1 + r * 2.2, r * 0.9), tint(c, 1.08));
    m.quad(at(r * 0.45, y1 - r * 3.4, r * 1.03), at(-r * 0.45, y1 - r * 3.4, r * 1.03), at(-r * 0.45, y1 - r * 0.9, r * 1.03), at(r * 0.45, y1 - r * 0.9, r * 1.03), tint(c, 0.6));
  }
  m.prism(x, z, 4, r * 1.35, 0, y1, y1 + tip, (i) => tint(c, i % 2 ? 0.92 : 0.84), Math.PI / 4);
  crockets(m, x, z, 4, r * 1.35, y1, y1 + tip, 2, r * 0.32, tint(c, 1.05), Math.PI / 4);
  m.prism(x, z, 4, r * 0.1, r * 0.55, y1 + tip - r * 0.5, y1 + tip, () => tint(c, 1.1));
  m.prism(x, z, 4, r * 0.55, 0, y1 + tip, y1 + tip + r * 0.7, () => tint(c, 1.1));
}
/** Krabi: kamenné lístky na hranách jehlanu. */
function crockets(m: MeshBuilder, x: number, z: number, n: number, r: number, y0: number, y1: number, rows: number, size: number, c: THREE.Color, turn: number): void {
  for (let i = 0; i < n; i++) for (let k = 0; k < rows; k++) {
    const t = (k + 0.7) / (rows + 0.6);
    const f = turn + (i / n) * Math.PI * 2;
    const q = r * (1 - t) + size * 0.3;
    m.prism(x + Math.cos(f) * q, z + Math.sin(f) * q, 3, size * 0.35, size, y0 + (y1 - y0) * t, y0 + (y1 - y0) * t + size * 1.1, () => c, f);
  }
}
/** Chrlič: nestvůra s křídly natažená ze zdi, tlamou ven; dx, dz je směr od zdi. */
export function gargoyle(m: MeshBuilder, x: number, y: number, z: number, dx: number, dz: number, size: number, c: THREE.Color): void {
  m.mark('chrlic');
  const at = (o: number, h: number, u = 0): V3 => [x + (dx * o - dz * u) * size, y + h * size, z + (dz * o + dx * u) * size];
  m.branch(at(-0.25, -0.12), at(0.75, 0.1), 0.17 * size, 0.1 * size, c, 5);
  m.branch(at(0.72, 0.08), at(1.02, 0.2), 0.1 * size, 0.13 * size, tint(c, 1.06), 5, true);
  // Čenich, rohy a složená křídla.
  m.branch(at(1, 0.2), at(1.25, 0.08), 0.11 * size, 0.05 * size, c, 4, true);
  for (const e of [-1, 1]) {
    m.branch(at(0.98, 0.28, e * 0.07), at(0.88, 0.5, e * 0.14), 0.035 * size, 0.008 * size, tint(c, 1.15), 3);
    const [p, q, r] = [at(0.05, 0.05, e * 0.12), at(0.55, 0.12, e * 0.1), at(0.1, 0.55, e * 0.36)];
    m.tri(p, q, r, tint(c, 0.9)); m.tri(q, p, r, tint(c, 0.9));
  }
}
/** Trojúhelný štít s kružbou nad zdí věže; d = strana světa. */
function wimperg(m: MeshBuilder, x: number, z: number, d: number, off: number, wide: number, y: number, high: number, c: THREE.Color): void {
  const [dx, dz] = SIDES[d]!;
  const at = (u: number, h: number, o = 0): V3 => [x + dx * (off + o) - dz * u, y + h, z + dz * (off + o) + dx * u];
  const gable = (k: number, lift: number, o: number, col: THREE.Color, back = false): void => {
    const [a, b, t] = [at(wide * k, lift, o), at(-wide * k, lift, o), at(0, lift + high * k, o)];
    if (back) m.tri(b, a, t, col); else m.tri(a, b, t, col);
  };
  gable(1, 0, 0, tint(c, 1.06));
  gable(1, 0, -0.05, c, true);
  for (const e of [-1, 1]) { const [p, q] = [at(e * wide, 0), at(0, high)]; const [r, s] = [at(0, high, -0.05), at(e * wide, 0, -0.05)]; if (e > 0) m.quad(q, r, s, p, tint(c, 1.16)); else m.quad(p, s, r, q, tint(c, 1.16)); }
  gable(0.62, high * 0.1, 0.006, tint(c, 0.55));
  const o = 0.012;
  m.branch(at(0, high * 0.1, o), at(0, high * 0.66, o), 0.01, 0.01, tint(c, 1.15), 3);
  for (const e of [-1, 1]) m.branch(at(0, high * 0.34, o), at(e * wide * 0.3, high * 0.14, o), 0.009, 0.009, tint(c, 1.15), 3);
  const tip = at(0, high, -0.025);
  m.prism(tip[0], tip[2], 4, 0.012, 0.034, tip[1] - 0.02, tip[1] + 0.045, () => tint(c, 1.12));
  m.prism(tip[0], tip[2], 4, 0.034, 0, tip[1] + 0.045, tip[1] + 0.09, () => tint(c, 1.12));
}

export function churchModel(m: MeshBuilder, w: World, plan: HousePlan, c: THREE.Color, exits: (x: number, y: number) => Exit[], tiles: [number, number][]): void {
  const b = plan.body!;
  const { rule, base, unit } = plan;
  const desert = rule.look === 'desert';
  const art = artOf(plan);
  /** Kaple: null u zděného kostela a mešity. */
  const humble: ChapelStuff | null = desert || b.stuff === 'stone' ? null : b.stuff;
  const kind = chapelKind(unit);
  const sahel = desert && b.stuff === 'mud';
  const H = b.n * rule.floorHeight;
  const along = b.along;
  /** Čtverec ve směru podél a napříč. */
  const cell = (a: number, k: number): [number, number] => (along === 0 ? [a, k] : [k, a]);
  const own = (x: number, y: number): boolean => tiles.some(([i, j]) => i === x && j === y) && !inBody(b, x, y);
  const [a0, a1, k0, k1] = along === 0 ? [b.x0, b.x1, b.y0, b.y1] : [b.y0, b.y1, b.x0, b.x1];
  const row = (n: number, f: (i: number) => [number, number]): boolean => Array.from({ length: n }, (_, i) => f(i)).some(([x, y]) => own(x, y));
  // Kde se kostela dotýká věž nebo křídlo, sahá zeď až na hranu čtverce.
  const edge = (touch: boolean): number => (touch ? 0 : rule.inset);
  const L0 = a0 + edge(row(k1 - k0 + 1, (i) => cell(a0 - 1, k0 + i)));
  const L1 = a1 + 1 - edge(row(k1 - k0 + 1, (i) => cell(a1 + 1, k0 + i)));
  const K0 = k0 + edge(row(a1 - a0 + 1, (i) => cell(a0 + i, k0 - 1)));
  const K1 = k1 + 1 - edge(row(a1 - a0 + 1, (i) => cell(a0 + i, k1 + 1)));
  const P = (a: number, k: number): P2 => (along === 0 ? [a, k] : [k, a]);
  const at = (a: number, k: number, y: number): V3 => { const [x, z] = P(a, k); return [x, y, z]; };
  const low = Math.min(...Array.from({ length: (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) }, (_, i) => Math.min(...w.corners(b.x0 + (i % (b.x1 - b.x0 + 1)), b.y0 + Math.floor(i / (b.x1 - b.x0 + 1)))))) - 0.15;
  /** Plocha otočená tak, aby líc mířil nahoru nebo ve směru hint. */
  const face = (pts: V3[], col: THREE.Color, hint: V3 = [0, 1, 0]): void => {
    const [p, q, r] = [pts[0]!, pts[1]!, pts[2]!];
    const n = [(q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])];
    const list = n[0]! * hint[0] + n[1]! * hint[1] + n[2]! * hint[2] < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i + 1 < list.length; i++) m.tri(list[0]!, list[i]!, list[i + 1]!, col);
  };
  const roof = tint(coverOf(w, b.x0, b.y0, rule).color, 0.94 + 0.12 * hash(unit, 9));
  const under = roof.clone().multiplyScalar(0.55);
  /** Kamenné přízemí kaple; bez něj má jen nízký sokl. */
  const stony = humble ? Array.from({ length: b.n }, (_, k) => isMasonry(materialAt(w, b.x0, b.y0, k)) && materialAt(w, b.x0, b.y0, k).style !== 'mud').indexOf(false) : 0;
  const foot = base + (stony > 0 ? stony * rule.floorHeight : 0.05);
  const wall = (n: MeshBuilder, s: Seg, y0: number, y1: number, seed: number, first: boolean, corners = true): void => {
    if (humble) chapelWall(n, s, y0, y1, humble, kind, c, seed, first ? foot : y0, corners); else masonry(n, s, y0, y1, c, seed, first);
  };
  const windowIn = (n: MeshBuilder, s: Seg, u: number, wide: number, from: number, to: number, v: number): void => {
    if (humble) { if (to - from > 0.24) chapelWindow(n, s, u, from, to, humble, kind); } else tallWindow(n, s, u, wide, from, to, v, desert);
  };
  const entry = (n: MeshBuilder, s: Seg, u: number, ground: number, wide: number, high: number): void => {
    if (humble) chapelDoor(n, s, u, base, ground, (b.aisles > 0 ? AISLES[b.aisles][0]! : 1) * H, humble, kind, c, roof); else portal(n, s, u, base, ground, wide, high, desert, art);
  };
  const shares = AISLES[b.aisles];
  const eaves = [...shares.map((s) => s * H), H];
  const slope = desert ? 0 : 0.42;
  /** Hranice lodí od kraje dovnitř, pro obě strany. */
  const lines = [[K0, ...shares.map((_, i) => k0 + i + 1)], [K1, ...shares.map((_, i) => k1 - i)]];
  const rise = (i: number): number => eaves[i]! + slope * Math.abs(lines[0]![i + 1]! - lines[0]![i]!);
  const [C0, C1] = [lines[0]!.at(-1)!, lines[1]!.at(-1)!];
  const half = (C1 - C0) / 2;
  const mid = (C0 + C1) / 2;

  const main = plan.door;
  const front = frontOf(w, tiles, b, main).d;
  const far = front < 2 ? -1 : 1; // kterým koncem míří kněžiště: 1 = k L1
  const frontLine = far > 0 ? L0 : L1;
  const backLine = far > 0 ? L1 : L0;
  const backRow = far > 0 ? a1 : a0;
  const back = Array.from({ length: k1 - k0 + 1 }, (_, i) => cell(backRow, k0 + i));
  const [bx, by] = SIDES[(front + 2) % 4]!;
  const apse = !desert && a1 - a0 >= 2 && !back.some(([x, y]) => own(x + bx, y + by) || exits(x, y).some((e) => e.d === (front + 2) % 4));
  const deep = apse ? Math.min(0.72, half * 1.15) : 0;
  /** Konec rovných zdí hlavní lodi a o něco kratších bočních. */
  const endC = backLine - far * deep;
  const endA = backLine - far * deep * 0.8;
  const outEnd = (d: number): V3 => (along === 0 ? [d, 0, 0] : [0, 0, d]);
  const ground = (x: number, y: number, d: number): number => { const [dx, dy] = SIDES[d]!; return w.ground(x + 0.5 + dx * 0.55, y + 0.5 + dy * 0.55); };
  const variant = Math.floor(hash(unit, 56) * 3);
  /** Katedrála: velký zděný kostel má na opěrných pilířích tenké věžičky a chrliče. */
  const grand = !desert && !humble && b.n >= 3 && (a1 - a0 + 1) * (k1 - k0 + 1) >= 8;
  const stone = tint(c, 1.06);
  bodyDetails();
  if (sahel) {
    sahelBody();
    return;
  }

  /** Vlastní prvky zástavby na podélných zdech: mezi okna a opěráky, pod okna, pod římsu a na nároží. */
  function bodyDetails(): void {
    const ids = pickDetails(w.structureAt(b.x0, b.y0)!.house!, materialAt(w, b.x0, b.y0, b.n - 1).style);
    const top = base + eaves[0]!;
    for (const side of [0, 1] as const) for (let a = a0; a <= a1; a++) {
      const d = along === 0 ? (side === 0 ? 3 : 1) : side === 0 ? 2 : 0;
      const [nx, ny] = SIDES[d]!;
      const [x, y] = cell(a, side === 0 ? k0 : k1);
      if (own(x + nx, y + ny) || exits(x, y).some((e) => e.d === d) || (main && main.x === x && main.y === y && main.d === d) || [...(plan.door ? [plan.door] : []), ...plan.more].some((e) => e.x === x && e.y === y && e.d === d) || (plan.court(x, y, d) && rule.arcades)) continue;
      const [lo, hi] = [Math.max(a, Math.min(frontLine, endA)), Math.min(a + 1, Math.max(frontLine, endA))];
      if (hi - lo < 0.5) continue;
      const s = segOf(x, y, d, side === 0 ? K0 : K1, lo, hi);
      const [farEnd, frontEnd] = [!apse && Math.abs((far > 0 ? hi : lo) - endA) < 1e-6 && Math.abs(L0 - a0) + Math.abs(L1 - a1 - 1) > 0, Math.abs((far > 0 ? lo : hi) - frontLine) < 1e-6];
      // Nároží je jen tam, kde zeď končí odsazená od hranice čtverce, tedy bez věže a křídla.
      const free = (v: number): boolean => Math.abs(v - Math.round(v)) > 1e-3;
      const corner = (right: boolean): boolean => { const atLo = (d === 0 || d === 3) === right; return ((atLo ? far > 0 : far < 0) ? frontEnd : farEnd) && free(atLo ? lo : hi); };
      const common = { m, c, seed: unit, k: 0, y0: base, y1: top, first: true, last: true, b0: top - (desert ? (sahel ? 0.2 : 0.37) : 0.13), b1: top - (desert ? (sahel ? 0.1 : 0.28) : 0.065), gap: null, low };
      wallDetails(ids, { ...common, s, panes: sahel ? [] : [[s.mid, 0.1, base + 0.32, top - 0.12]], spots: [s.mid - 0.28, s.mid + 0.28].filter((u) => u > 0.1 && u < s.len - 0.1).map((u) => [u, 0.085] as const), corners: [corner(false), corner(true)] });
    }
  }

  // Podélné zdi lodí s okny.
  for (const side of [0, 1] as const) {
    const sign = side === 0 ? -1 : 1;
    const d = along === 0 ? (side === 0 ? 3 : 1) : side === 0 ? 2 : 0;
    const out: P2 = along === 0 ? [0, sign] : [sign, 0];
    const [nx, ny] = SIDES[d]!;
    for (let i = 0; i <= b.aisles; i++) {
      const line = lines[side]![i]!;
      const end = i === b.aisles ? endC : endA;
      const y0 = i === 0 ? low : base + rise(i - 1);
      const top = base + eaves[i]!;
      onWall(m, P(frontLine, line), P(end, line), out, (n, s, u) => {
        wall(n, s, y0, top, hash(unit, side, i) * 1000, i === 0, !apse);
        if (!humble) block(n, s, 0, s.len, 0, 0.035, top - 0.06, top, tint(c, 1.12));
        for (let a = a0; a <= a1; a++) {
          const [x, y] = cell(a, side === 0 ? k0 : k1);
          const v = u(P(a + 0.5, line));
          if (v < 0.16 || v > s.len - 0.16) continue;
          const crest = top - (desert && top - y0 > 0.9 ? 0.36 : 0.12);
          let from = i === 0 ? base + 0.32 : y0 + 0.1;
          if (i === 0) {
            const exit = exits(x, y).find((e) => e.d === d);
            if (exit) { plainDoor(n, s, v, exit.h, !humble, desert); continue; }
            if (main && main.x === x && main.y === y && main.d === d) { entry(n, s, v, ground(x, y, d), 0.36, 0.72); from = base + (humble ? 0.85 : 1.15); }
            if (plan.court(x, y, d) && rule.arcades) from = Math.max(from, base + rule.floorHeight + 0.12);
            if (own(x + nx, y + ny)) from = Math.max(from, base + w.structureAt(x + nx, y + ny)!.house!.floors.length * rule.floorHeight + (desert ? 0.2 : 0.75));
          }
          const to = crest;
          if (to - from > (humble ? 0.24 : 0.34)) windowIn(n, s, v, i === 0 ? 0.24 : 0.2, from, to, variant);
        }
        if (humble) {
          // Mezi okny visí krucifix, hliněnou zeď drží nízké opěráky.
          if (i === 0) for (let a = a0 + 1; a <= a1; a++) {
            const near = [a - 1, a].map((q) => cell(q, side === 0 ? k0 : k1));
            const v = u(P(a, line));
            if (v < 0.2 || v > s.len - 0.2 || near.some(([x, y]) => own(x + nx, y + ny) || exits(x, y).length > 0 || (plan.court(x, y, d) && rule.arcades))) continue;
            if (humble === 'mud') { block(n, s, v - 0.07, v + 0.07, 0, 0.12, low, base + (top - base) * 0.4, c); block(n, s, v - 0.07, v + 0.07, 0, 0.07, base + (top - base) * 0.4, base + (top - base) * 0.68, c); }
            else if (hash(unit, a, side, 162) < 0.4 && !near.some(([x, y]) => main && main.x === x && main.y === y && main.d === d)) crucifix(n, s, v, Math.max(foot, base) + 0.12);
          }
          return;
        }
        if (desert) {
          if (top - y0 > 0.9) tileFrieze(n, s, 0.02, s.len - 0.02, top - 0.27, top - 0.1, art.band, tint(c, 1.18));
          // Mezi okny slepé niky s mozaikou.
          if (i === 0) for (let a = a0 + 1; a <= a1; a++) {
            const near = [a - 1, a].map((q) => cell(q, side === 0 ? k0 : k1));
            if (near.some(([x, y]) => own(x + nx, y + ny) || exits(x, y).some((e) => e.d === d) || (main && main.x === x && main.y === y && main.d === d) || (plan.court(x, y, d) && rule.arcades))) continue;
            niche(n, s, u(P(a, line)), 0.24, base + 0.34, top - 0.4, art, c);
          }
          rail(n, s, true, true, top, c, 'desert', 'battlement');
          return;
        }
        // Opěrné pilíře mezi okny; stojí na hranicích čtverců.
        for (let a = a0; a <= a1 + 1; a++) {
          const t = Math.min(Math.max(a, Math.min(frontLine, end) + 0.05), Math.max(frontLine, end) - 0.05);
          const v = u(P(t, line));
          const [x, y] = cell(Math.min(a1, Math.max(a0, a)), side === 0 ? k0 : k1);
          if (Math.abs(t - a) > 0.35 || own(x + nx, y + ny) || (i === 0 && exits(x, y).length > 0)) continue;
          if (i > 0) { block(n, s, v - 0.03, v + 0.03, 0, 0.035, y0, top, tint(c, 1.06)); continue; }
          block(n, s, v - 0.045, v + 0.045, 0, 0.11, low, base + eaves[0]! * 0.55, tint(c, 0.9));
          block(n, s, v - 0.045, v + 0.045, 0, 0.07, base + eaves[0]! * 0.55, base + eaves[0]! * 0.88, tint(c, 0.95));
          if (!grand) continue;
          // Nad pilířem jednolodního kostela stojí věžička volně před okapem, pod ní chrlí vodu nestvůra.
          const p = at(t, line + sign * 0.075, 0);
          if (b.aisles === 0) spirelet(m, p[0], p[2], 0.036, base + eaves[0]! * 0.84, top + 0.2, 0.36, stone);
          const g = at(t, line + sign * 0.06, 0);
          gargoyle(m, g[0], base + eaves[0]! * 0.8, g[2], out[0], out[1], 0.15, tint(c, 0.86));
        }
      });
      if (i === b.aisles) continue;
      // Pultová střecha boční lodi; v poušti plochá s kupolkami.
      const inner = lines[side]![i + 1]!;
      const [ya, yb] = [base + eaves[i]!, base + rise(i)];
      if (desert) {
        face([at(frontLine, line, ya), at(end, line, ya), at(end, inner, ya), at(frontLine, inner, ya)], tint(c, 1.06));
        for (let a = a0; a <= a1; a++) { const [x, z] = P(a + 0.5, (line + inner) / 2); dome(m, x, z, 0.27, ya, 0.05, roof, c, false); }
        continue;
      }
      const o = line + sign * 0.06;
      const yo = ya - slope * 0.06;
      const e0 = frontLine - far * 0.04;
      const e1 = endA + far * 0.04;
      face([at(e0, o, yo), at(e1, o, yo), at(e1, inner, yb), at(e0, inner, yb)], roof);
      face([at(e0, o, yo - 0.04), at(e1, o, yo - 0.04), at(e1, o, yo), at(e0, o, yo)], under, along === 0 ? [0, 0, sign] : [sign, 0, 0]);
      face([at(e0, o, yo - 0.04), at(e1, o, yo - 0.04), at(e1, line, ya - 0.04), at(e0, line, ya - 0.04)], under, [0, -1, 0]);
      if (humble) continue;
      // Opěrné oblouky nesou tlak klenby přes boční loď.
      for (let a = a0 + 1; a <= a1; a++) {
        if ((a - endA) * far > 0) continue;
        const next = i + 1 === b.aisles ? H * 0.9 : eaves[i + 1]! + 0.12;
        const foot = at(a, line - sign * 0.05, 0);
        if (!grand) {
          pinnacle(m, foot[0], foot[2], 0.045, ya - 0.15, ya + 0.34, 0.2, tint(c, 1.04));
          m.branch(at(a, line - sign * 0.05, ya + 0.27), at(a, inner, base + next), 0.032, 0.026, tint(c, 0.98));
          continue;
        }
        // Katedrála: vysoká tenká věžička na pilíři a dva oblouky nad sebou, které se od ní prohnou ke zdi.
        const tall = Math.max(ya + 0.42, base + next - 0.12);
        spirelet(m, foot[0], foot[2], 0.046, ya - 0.15, tall, 0.5, stone);
        for (const [from, to, r] of [[ya + 0.1, base + next - 0.26, 0.026], [Math.min(tall - 0.1, ya + 0.32), base + next, 0.034]] as const) {
          if (to < from + 0.08) continue;
          const bent = (t: number): V3 => at(a, line - sign * 0.05 + (inner - line + sign * 0.05) * t, from + (to - from) * Math.sin(t * Math.PI * 0.5));
          for (let q = 0; q < 4; q++) m.branch(bent(q / 4), bent((q + 1) / 4), r, r, tint(c, 0.98), 4);
        }
        // Kde se oblouk opře o hlavní loď, vyrůstá menší fiála.
        if (i + 1 === b.aisles) { const q = at(a, inner + sign * 0.03, 0); spirelet(m, q[0], q[2], 0.028, base + H * 0.86, base + H + 0.16, 0.28, stone); }
      }
    }
  }

  // Čelní zdi: průčelí a konec bočních lodí za kněžištěm.
  const crown = desert ? 0.0 : rule.roof.pitch * half;
  for (const isFront of [true, false]) {
    const outward = isFront ? -far : far;
    const out: P2 = along === 0 ? [outward, 0] : [0, outward];
    const line = isFront ? frontLine : endA;
    const d = isFront ? front : (front + 2) % 4;
    const [dx, dy] = SIDES[d]!;
    for (const side of [0, 1] as const) for (let i = 0; i < b.aisles; i++) {
      const [ka, kb] = [lines[side]![i]!, lines[side]![i + 1]!];
      const [ya, yb] = [base + eaves[i]!, base + rise(i)];
      onWall(m, P(line, ka), P(line, kb), out, (n, s, u) => {
        wall(n, s, low, ya, hash(unit, side, i, isFront ? 1 : 2) * 1000, true);
        const [x, y] = cell(isFront === far > 0 ? a0 : a1, side === 0 ? k0 + i : k1 - i);
        const exit = exits(x, y).find((e) => e.d === d);
        const covered = own(x + dx, y + dy) ? base + w.structureAt(x + dx, y + dy)!.house!.floors.length * rule.floorHeight : base;
        if (exit) plainDoor(n, s, s.len / 2, exit.h, !humble, desert);
        else if (main && main.x === x && main.y === y && main.d === d) entry(n, s, s.len / 2, ground(x, y, d), 0.36, 0.72);
        else if (covered < ya - 0.6) windowIn(n, s, s.len / 2, 0.24, Math.max(base + 0.35, covered + 0.1), ya - (desert ? 0.36 : 0.12), variant);
        if (desert && ya - covered > 0.9) tileFrieze(n, s, 0.02, s.len - 0.02, ya - 0.27, ya - 0.1, art.band, tint(c, 1.18));
        if (desert) { rail(n, s, true, true, ya, c, 'desert', 'battlement'); return; }
        // Šikmý vršek pod pultovou střechou.
        const high = u(P(line, kb)) > 0.01 ? s.len : 0;
        const tri: V3[] = [spot(s, 0, ya), spot(s, s.len, ya), spot(s, high, yb)];
        n.tri(tri[0]!, tri[1]!, tri[2]!, c);
      });
    }
    if (!isFront && apse) continue;
    onWall(m, P(isFront ? frontLine : endC, C0), P(isFront ? frontLine : endC, C1), out, (n, s, u) => {
      wall(n, s, low, base + H, hash(unit, isFront ? 3 : 4) * 1000, true);
      if (humble) chapelGable(n, s, base + H, crown, humble, kind, c); else if (!desert) n.tri(spot(s, 0, base + H), spot(s, s.len, base + H), spot(s, s.len / 2, base + H + crown), c);
      const rowTiles = Array.from({ length: k1 - k0 + 1 }, (_, i) => cell(isFront === far > 0 ? a0 : a1, k0 + i)).slice(b.aisles, k1 - k0 + 1 - b.aisles);
      let covered = base;
      let door = false;
      for (const [x, y] of rowTiles) {
        if (own(x + dx, y + dy)) covered = Math.max(covered, base + w.structureAt(x + dx, y + dy)!.house!.floors.length * rule.floorHeight);
        const exit = exits(x, y).find((e) => e.d === d);
        if (exit) plainDoor(n, s, u([x + 0.5, y + 0.5]), exit.h, !humble, desert);
        if (main && main.x === x && main.y === y && main.d === d) door = true;
      }
      const v = s.len / 2;
      const [fx, fy] = rowTiles[Math.floor(rowTiles.length / 2)]!;
      if (door) entry(n, s, v, ground(fx, fy, d), Math.min(0.62, s.len * 0.5), desert ? Math.min(H * 0.72, 1.9) : 1);
      if (humble) { if (covered === base) chapelFront(n, s, door); return; }
      if (covered === base) {
        const r = Math.min(0.3, s.len * 0.3);
        if (!desert && door) {
          // Růžice sedí v čtvercovém poli s mozaikou jako na italských katedrálách.
          const y = base + Math.max(1.55, H * 0.66);
          const q = Math.min(r * 1.32, s.len / 2 - 0.12);
          if (y + q < base + H + crown * 0.5) {
            n.mark('mozaika');
            panel(n, s, v - q - 0.03, v + q + 0.03, y - q - 0.03, y + q + 0.03, 0.007, tint(c, 1.15));
            tilePanel(n, s, v - q, v + q, y - q, y + q, 0.0095, art.main, q * 0.5);
          }
          rose(n, s, v, y, r);
        }
        else if (!door) tallWindow(n, s, v, 0.3, base + 0.4, base + H - (desert ? 0.4 : 0.15), 1, desert);
        if (desert) tileFrieze(n, s, 0.02, s.len - 0.02, base + H - 0.29, base + H - 0.1, art.band, tint(c, 1.18));
        if (!desert && crown > 0.45) tallWindow(n, s, v, 0.12, base + H + 0.08, base + H + 0.42, 2, false);
      }
      if (desert) { rail(n, s, true, true, base + H, c, 'desert', 'battlement'); return; }
      if (isFront && covered === base) for (const e of [0.05, s.len - 0.05]) { block(n, s, e - 0.06, e + 0.06, 0, 0.1, low, base + H * 0.92, tint(c, 0.95)); }
      // Průčelí katedrály svírají dvě vížky.
      if (isFront && grand && covered === base) for (const k of [C0 + 0.05, C1 - 0.05]) { const [x, z] = P(line + outward * 0.05, k); spirelet(m, x, z, 0.062, base + H * 0.9, base + H + 0.42, 0.62, stone); gargoyle(m, x, base + H * 0.84, z, out[0], out[1], 0.17, tint(c, 0.86)); }
    });
  }

  /** Průčelí kaple nad vchodem a zeď bez vchodu. */
  function chapelFront(n: MeshBuilder, s: Seg, door: boolean): void {
    const v = s.len / 2;
    if (!door) { if (H > 0.6) crucifix(n, s, v, base + H * 0.42); return; }
    const y = base + 1.12;
    if (y + 0.14 < base + H) roundWindow(n, s, v, y, 0.1);
    if (s.len > 1.1) for (const e of [-1, 1]) windowIn(n, s, v + e * s.len * 0.32, 0.2, Math.max(foot, base) + 0.2, Math.min(base + H, base + 1.4) - 0.08, variant);
  }

  /** Hliněná mešita: plochá sloupová síň s opěráky, trámy a třemi věžemi v průčelí. */
  function sahelBody(): void {
    const kind = sahelKind(unit);
    const top = base + H;
    const rows = Math.min(4, Math.max(1, Math.round((H - 0.35) / 0.55)));
    const sides: [P2, P2, P2, number, (t: number) => [number, number], number, number][] = [
      [P(L0, K0), P(L1, K0), P(0, -1), along === 0 ? 3 : 2, (t) => cell(t, k0), a0, a1],
      [P(L0, K1), P(L1, K1), P(0, 1), along === 0 ? 1 : 0, (t) => cell(t, k1), a0, a1],
      [P(L0, K0), P(L0, K1), P(-1, 0), along === 0 ? 2 : 3, (t) => cell(a0, t), k0, k1],
      [P(L1, K0), P(L1, K1), P(1, 0), along === 0 ? 0 : 1, (t) => cell(a1, t), k0, k1],
    ];
    for (const [p, q, out, d, tile, t0, t1] of sides) {
      const [dx, dy] = SIDES[d]!;
      const long = p[0] !== q[0] ? 0 : 1;
      const isFront = d === front;
      const free = (t: number): boolean => { const [x, y] = tile(t); return t >= t0 && t <= t1 && !own(x + dx, y + dy); };
      onWall(m, p, q, out, (n, s, u) => {
        panel(n, s, 0, s.len, low, top + 0.12, 0, c);
        block(n, s, 0, s.len, -0.065, -0.002, top - 0.02, top + 0.11, c);
        block(n, s, -0.012, s.len + 0.012, -0.07, 0.014, top + 0.1, top + 0.13, tint(c, 1.08));
        for (let t = t0; t <= t1; t++) {
          const [x, y] = tile(t);
          const v = Math.min(s.len - 0.14, Math.max(0.14, u(long === 0 ? [x + 0.5, p[1]] : [p[0], y + 0.5])));
          const exit = exits(x, y).find((e) => e.d === d);
          if (exit) { plainDoor(n, s, v, exit.h, true, true); continue; }
          if (!free(t)) continue;
          const court = plan.court(x, y, d) && rule.arcades;
          const door = main !== null && main.x === x && main.y === y && main.d === d;
          const above = base + (court ? rule.floorHeight + 0.1 : door ? 0.86 : 0.34);
          if (door) {
            const g = ground(x, y, d);
            for (const [r, o] of [[0.2, 0.06], [0.155, 0.075]] as const) arched(n, s, v, r * 2, base - 0.02, base + 0.42, o - 0.05, tint(c, r > 0.18 ? 1.12 : 0.9), 'round');
            arched(n, s, v, 0.23, base, base + 0.4, 0.03, TIMBER, 'round');
            panel(n, s, v - 0.006, v + 0.006, base, base + 0.5, 0.034, DARK);
            n.mark('vchod_mesity');
            const k = Math.min(8, Math.max(1, Math.ceil((base - g) / 0.08)));
            for (let i = 0; i < k; i++) block(n, s, v - 0.18, v + 0.18, 0, 0.05 * (k - i) + 0.04, g - 0.2, g + ((base - g) * (i + 1)) / k, tint(c, 0.92));
          }
          for (let r = 0; r < rows; r++) {
            const y0 = base + 0.42 + ((r + 0.5) * (H - 0.5)) / rows;
            if (y0 < above + 0.05 || y0 > top - 0.05) continue;
            if (kind !== 2 || r === rows - 1) toron(n, s, Math.max(0.1, v - 0.4), Math.min(s.len - 0.1, v + 0.4), y0, kind === 1 ? 0.13 : 0.18);
            else if (isFront || (t + r) % 2 === 0) { n.mark('relief'); for (const e of [-0.2, 0, 0.2]) { panel(n, s, v + e - 0.05, v + e + 0.05, y0 - 0.12, y0 + 0.08, 0.006, tint(c, 0.8)); n.tri(spot(s, v + e - 0.05, y0 - 0.12, 0.009), spot(s, v + e + 0.05, y0 - 0.12, 0.009), spot(s, v + e, y0 + 0.02, 0.009), tint(c, 1.16)); } }
          }
          if (!door && !court) { const y0 = base + Math.min(0.4, H * 0.45); sahelWindow(n, s, v + (rows > 1 ? 0 : 0.2), y0, c, kind === 1); if (H > 1.5) sahelWindow(n, s, v, base + H - 0.42, c, kind !== 0); }
        }
      });
      // Opěráky na hranicích čtverců, vytažené nad atiku.
      for (let t = t0; t <= t1 + 1; t++) {
        const inner = t > t0 && t <= t1;
        if (!inner && t !== t0 && t !== t1 + 1) continue;
        if (inner ? !free(t) || !free(t - 1) : !free(Math.min(t1, Math.max(t0, t)))) continue;
        const [x, y] = tile(Math.min(t1, t));
        if (inner && [tile(t - 1), tile(t)].some(([i, j]) => exits(i, j).some((e) => e.d === d) || (plan.court(i, j, d) && rule.arcades))) continue;
        const lo = long === 0 ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]);
        const hi = long === 0 ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
        const at = Math.min(hi - 0.02, Math.max(lo + 0.02, long === 0 ? (inner ? x : t) : inner ? y : t));
        const [px, pz] = long === 0 ? [at, p[1]] : [p[0], at];
        sahelPillar(m, px, pz, inner ? 0.055 : 0.08, low, top + 0.1, inner ? 0.24 : 0.36, c, !inner);
      }
    }
    // Průčelí a zeď k Mekce mají věže; prostřední kryje výklenek, proto stojí jen tam, kde nevadí dveřím.
    const wide = K1 - K0;
    const r = Math.min(0.2, 0.1 + wide * 0.03);
    for (const isFront of [true, false]) {
      const line = isFront ? frontLine : backLine;
      const out = isFront ? -far : far;
      const near = (k: number): boolean => { const [x, y] = cell(isFront === far > 0 ? a0 : a1, Math.min(k1, Math.max(k0, Math.floor(k)))); const [dx, dy] = SIDES[isFront ? front : (front + 2) % 4]!; return own(x + dx, y + dy) || exits(x, y).length > 0 || (plan.court(x, y, isFront ? front : (front + 2) % 4) && rule.arcades); };
      const door = isFront && main !== null && main.d === front && inBody(b, main.x, main.y) ? (along === 0 ? main.y : main.x) + 0.5 : null;
      const spots = isFront ? (wide > 1.5 ? [mid - wide * 0.3, mid, mid + wide * 0.3] : [mid - wide * 0.36, mid + wide * 0.36]) : [mid];
      for (const k of spots) {
        if (near(k) || (door !== null && Math.abs(k - door) < r + 0.2)) continue;
        const [x, z] = P(line + out * 0.02, k);
        const size = isFront ? (wide > 1.5 ? r : 0.12) : r;
        sahelTower(m, x, z, size, low, top + (k === mid ? 0.55 : 0.32) + 0.1 * (b.n - 1), c, kind === 2 ? 1 : rows, kind === 2 ? top - 0.35 : base + 0.35);
      }
    }
    face([at(L0, K0, top), at(L1, K0, top), at(L1, K1, top), at(L0, K1, top)], tint(c, 1.04));
    // Větrací otvory ve střeše přikrývají hliněné poklice.
    for (let a = a0; a <= a1; a++) for (let k = k0; k <= k1; k++) {
      if (hash(unit, a, k, 163) < 0.35) continue;
      const [x, z] = P(a + 0.5, k + 0.5);
      m.prism(x, z, 7, 0.06, 0.05, top, top + 0.05, () => tint(c, 0.9));
      m.prism(x, z, 7, 0.075, 0.02, top + 0.05, top + 0.1, () => EARTHEN);
    }
    // U dlouhé síně schodišťová věžička, kudy se chodí svolávat k modlitbě.
    if (a1 - a0 >= 2) { const [x, z] = P(backLine - far * 0.55, K0 + 0.3); m.box(x, z, 0.34, 0.34, top, top + 0.36, c); for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) sahelPillar(m, x + i * 0.16, z + j * 0.16, 0.035, top, top + 0.36, 0.14, c); }
  }

  if (desert) {
    face([at(frontLine, C0, base + H), at(endC, C0, base + H), at(endC, C1, base + H), at(frontLine, C1, base + H)], tint(c, 1.06));
    const r = Math.min(half * 0.94, 0.92);
    const reach = Math.abs(endC - frontLine);
    // Velká kupole na obou třetinách dlouhé lodi, jinak jediná uprostřed; před ní menší.
    const [x, z] = P(frontLine + far * (reach - Math.max(r + 0.12, reach / 3)), mid);
    for (let i = 0; i < 8; i++) { const f = ((i + 0.5) / 8) * Math.PI * 2; m.box(x + Math.cos(f) * r * 1.02, z + Math.sin(f) * r * 1.02, 0.05, 0.08, base + H + 0.09, base + H + 0.25, DARK, f); }
    dome(m, x, z, r, base + H, 0.32, roof, c);
    // Buben nese pás mozaiky a spodek kupole je obložený kachlemi.
    tileRing(m, x, z, 12, r * 1.055, r * 1.055, base + H + 0.2, base + H + 0.32, art.band);
    tileRing(m, x, z, 12, r * 1.006, r * 1.066, base + H + 0.32, base + H + 0.32 + 0.2 * r, art.main);
    tileRing(m, x, z, 12, r * 1.066, r * 1.026, base + H + 0.32 + 0.2 * r, base + H + 0.32 + 0.42 * r, art.main);
    const rest = reach - Math.max(r + 0.12, reach / 3) - r - 0.15;
    for (let i = 0; i < Math.floor(rest / 0.95); i++) { const [p, q] = P(frontLine + far * ((i + 0.5) * rest) / Math.floor(rest / 0.95), mid); dome(m, p, q, Math.min(0.36, half * 0.8), base + H, 0.08, roof, c, false); }
    for (const k of [C0 + 0.1, C1 - 0.1]) { const [p, q] = P(frontLine + far * 0.1, k); m.prism(p, q, 8, 0.09, 0.08, base + H, base + H + 0.42, (i) => tint(c, i % 2 ? 1.08 : 1)); dome(m, p, q, 0.1, base + H + 0.42, 0, roof, c); }
    return;
  }

  // Sedlová střecha hlavní lodi, za ní šestiboký závěr.
  const o = 0.07;
  const f0 = frontLine - far * 0.02;
  const [ye, yr] = [base + H - rule.roof.pitch * o, base + H + crown];
  for (const sign of [-1, 1]) {
    const k = mid + sign * (half + o);
    face([at(f0, k, ye), at(endC, k, ye), at(endC, mid, yr), at(f0, mid, yr)], roof);
    face([at(f0, k, ye - 0.045), at(endC, k, ye - 0.045), at(endC, k, ye), at(f0, k, ye)], under, along === 0 ? [0, 0, sign] : [sign, 0, 0]);
    face([at(f0, k, ye - 0.045), at(endC, k, ye - 0.045), at(endC, mid + sign * half, ye), at(f0, mid + sign * half, ye)], under, [0, -1, 0]);
    face([at(f0, k, ye - 0.045), at(f0, k, ye), at(f0, mid, yr), at(f0, mid, yr - 0.045)], under, outEnd(-far));
  }
  if (apse) {
    const ring = (r: number): P2[] => [-90, -45, 0, 45, 90].map((g) => { const f = (g / 180) * Math.PI; return [endC + far * Math.cos(f) * (deep + r), mid + Math.sin(f) * (half + r)]; });
    const [pts, hang] = [ring(0), ring(o)];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [p, q] = [P(...pts[i]!), P(...pts[i + 1]!)];
      const centre = P(endC, mid);
      const out: P2 = [(p[0] + q[0]) / 2 - centre[0], (p[1] + q[1]) / 2 - centre[1]];
      onWall(m, p, q, out, (n, s) => {
        wall(n, s, low, base + H, i * 7 + unit, true, false);
        if (humble) { if (s.len > 0.28) windowIn(n, s, s.len / 2, 0, Math.max(foot, base) + 0.2, base + H - 0.1, variant); return; }
        tallWindow(n, s, s.len / 2, Math.min(0.22, s.len * 0.45), base + 0.35, base + H - 0.14, variant, false);
        block(n, s, -0.045, 0.045, -0.02, 0.1, low, base + H * 0.85, tint(c, 0.93));
        block(n, s, 0, s.len, 0, 0.035, base + H - 0.06, base + H, tint(c, 1.12));
      });
      if (grand) { const q = at(pts[i]![0] + far * 0.02, pts[i]![1], 0); const l = Math.hypot(q[0] - centre[0], q[2] - centre[1]) || 1; const [ux, uz] = [(q[0] - centre[0]) / l, (q[2] - centre[1]) / l]; spirelet(m, q[0] + ux * 0.06, q[2] + uz * 0.06, 0.036, base + H * 0.82, base + H + 0.2, 0.36, stone); if (i > 0) gargoyle(m, q[0] + ux * 0.05, base + H * 0.78, q[2] + uz * 0.05, ux, uz, 0.15, tint(c, 0.86)); }
      const [hp, hq] = [hang[i]!, hang[i + 1]!];
      face([at(...hp, ye), at(...hq, ye), at(endC, mid, yr)], tint(roof, i % 2 ? 1.04 : 0.96));
      face([at(...hp, ye - 0.045), at(...hq, ye - 0.045), at(...hq, ye), at(...hp, ye)], under, [out[0], 0, out[1]]);
      face([at(...hp, ye - 0.045), at(...hq, ye - 0.045), at(endC, mid, ye - 0.045)], under, [0, -1, 0]);
    }
  }
  const [cx, cz] = P(endC, mid);
  if (humble) {
    const [ox, oz] = P(-far, 0);
    const steepled = tiles.some(([x, y]) => plan.partAt(x, y)!.tower);
    const blocked = own(...cell(far > 0 ? a0 - 1 : a1 + 1, Math.floor(mid)));
    if (!steepled || kind === 2 || a1 - a0 >= 3) chapelRidge(m, { at: (t) => P(frontLine + (endC - frontLine) * t, mid), y: yr, alongX: along === 0, half, long: Math.abs(endC - frontLine), out: [ox, oz], blocked: blocked || steepled, pitch: rule.roof.pitch }, humble, kind, c, roof);
    if (!(humble === 'wood' && kind === 2)) chapelCross(m, cx, cz, yr - 0.03, along === 0);
    return;
  }
  cross(m, cx, cz, yr - 0.03, along === 0);
  if (!own(...cell(far > 0 ? a0 - 1 : a1 + 1, Math.floor(mid)))) { const [x, z] = P(frontLine, mid); cross(m, x, z, yr - 0.03, along === 0); }
  if (a1 - a0 >= 3) {
    // Sanktusník uprostřed hřebene.
    const [x, z] = P(frontLine + (endC - frontLine) * 0.62, mid);
    m.box(x, z, 0.17, 0.17, yr - 0.16, yr + 0.06, tint(roof, 0.85));
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * 0.06, z + j * 0.06, 0.025, 0.025, yr + 0.06, yr + 0.24, FRAME);
    m.prism(x, z, 4, 0.13, 0, yr + 0.24, yr + 1.05, (i) => tint(roof, i % 2 ? 0.9 : 0.8), Math.PI / 4);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.prism(x + i * 0.075, z + j * 0.075, 4, 0.024, 0, yr + 0.22, yr + 0.42, () => tint(roof, 0.8), Math.PI / 4);
    m.box(x, z, 0.012, 0.012, yr + 1.02, yr + 1.16, GOLD);
  }
}

/** Vršek církevní věže: gotická věž, věžička kaple, nebo minaret. */
export function steeple(m: MeshBuilder, w: World, plan: HousePlan, x: number, z: number, y0: number, half: number, wall: THREE.Color): void {
  const { rule, unit } = plan;
  const tile = plan.parts.find((p) => p.tower && p.tiles[0]![0] === Math.floor(x) && p.tiles[0]![1] === Math.floor(z))!;
  const stuff = stuffOf(materialAt(w, ...tile.tiles[0]!, tile.n - 1));
  if (rule.look === 'desert' && stuff === 'mud') {
    // Hliněný minaret: nároží z opěráků a nad nimi stupňovitá věž s řadami trámů.
    const c = wall;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) sahelPillar(m, x + i * half * 0.94, z + j * half * 0.94, 0.07, plan.base - 0.1, y0 + 0.1, 0.28, c, true);
    m.box(x, z, half * 2.1, half * 2.1, y0 - 0.03, y0 + 0.08, tint(c, 1.05));
    sahelTower(m, x, z, half * 0.8, y0 + 0.05, y0 + 1 + 0.6 * hash(unit, 164), c, 3);
    return;
  }
  if (rule.look !== 'desert' && stuff !== 'stone') {
    chapelSteeple(m, x, z, y0, half, stuff, chapelKind(unit), wall, tint(coverOf(w, ...tile.tiles[0]!, rule).color, 0.95));
    return;
  }
  m.mark('jehlan');
  if (rule.look === 'desert') {
    const color = new THREE.Color(rule.roof.colors[Math.floor(hash(unit, 8) * rule.roof.colors.length)]!);
    m.box(x, z, half * 2.3, half * 2.3, y0 - 0.06, y0 + 0.02, tint(wall, 1.15));
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { m.box(x + i * half, z + j * half, 0.07, 0.07, y0, y0 + 0.14, wall); m.box(x + i * half * 0.45, z + j * half * 1.02, 0.09, 0.04, y0, y0 + 0.1, wall); m.box(x + i * half * 1.02, z + j * half * 0.45, 0.04, 0.09, y0, y0 + 0.1, wall); }
    const r = half * 0.62;
    m.prism(x, z, 8, r, r * 0.94, y0, y0 + 0.95, (i) => tint(wall, i % 2 ? 1.12 : 1));
    const art = artOf(plan);
    for (const [h, t] of [[0.12, 0.16], [0.68, 0.14]] as const) {
      m.prism(x, z, 8, r * 1.03, r * 1.03, y0 + h - 0.02, y0 + h + t + 0.02, () => tint(wall, 1.18));
      tileRing(m, x, z, 8, r * 1.045, r * 1.045, y0 + h, y0 + h + t, art.band);
    }
    for (let i = 0; i < 4; i++) { const f = (i / 4) * Math.PI * 2 + Math.PI / 8; m.box(x + Math.cos(f) * r * 0.92, z + Math.sin(f) * r * 0.92, 0.04, 0.09, y0 + 0.34, y0 + 0.62, DARK, f); }
    m.prism(x, z, 8, r * 1.05, r * 1.45, y0 + 0.86, y0 + 0.96, () => tint(wall, 1.05));
    m.prism(x, z, 8, r * 1.45, r * 1.45, y0 + 0.96, y0 + 1.06, () => tint(wall, 1.15));
    m.prism(x, z, 8, r * 0.62, r * 0.58, y0 + 1.06, y0 + 1.5, (i) => tint(wall, i % 2 ? 1.1 : 1));
    dome(m, x, z, r * 0.68, y0 + 1.5, 0, color, wall);
    return;
  }
  gothicTower(m, w, plan, x, z, y0, half, wall);
}

/** Tři druhy kamenných věží kostela. */
export const TOWERS = ['věž s jehlou mezi čtyřmi vížkami', 'věž s osmibokou lucernou a prolamovanou jehlou', 'věž s ochozem a strmou valbovou střechou'] as const;
export const towerKind = (unit: number): 0 | 1 | 2 => Math.floor(hash(unit, 165) * 3) as 0 | 1 | 2;

/** Kamenná věž: nárožní opěráky po celé výšce, chrliče pod římsou, štíty s kružbou a podle druhu jehla, lucerna nebo strmá střecha. */
function gothicTower(m: MeshBuilder, w: World, plan: HousePlan, x: number, z: number, y0: number, half: number, wall: THREE.Color): void {
  const { rule, unit, base } = plan;
  const kind = towerKind(unit);
  const roof = paint(new THREE.Color(rule.roof.colors[Math.floor(hash(unit, 8) * rule.roof.colors.length)]!).multiplyScalar(0.95), Surface.Roof);
  const light = tint(wall, 1.08);
  const dark = tint(wall, 0.86);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const low = Math.min(...w.corners(Math.floor(x), Math.floor(z))) - 0.15;
  const tall = y0 - base;
  for (const [i, j] of corners) {
    // Nárožní opěrák se dvakrát zužuje, každý stupeň má šikmou stříšku.
    const [px, pz] = [x + i * half, z + j * half];
    const steps = [[low, base + tall * 0.42, 0.155], [base + tall * 0.42, base + tall * 0.74, 0.125], [base + tall * 0.74, y0, 0.095]] as const;
    for (const [lo, hi, size] of steps) {
      m.box(px, pz, size, size, lo, hi, wall, Math.PI / 4);
      if (hi < y0) m.prism(px, pz, 4, size * 0.72, size * 0.45, hi, hi + 0.08, () => light, 0, false);
    }
    gargoyle(m, px + i * 0.03, y0 - 0.1, pz + j * 0.03, i * Math.SQRT1_2, j * Math.SQRT1_2, 0.2, dark);
  }
  // Římsa s obloučky.
  m.box(x, z, half * 2 + 0.07, half * 2 + 0.07, y0 - 0.09, y0 - 0.04, light);
  m.box(x, z, half * 2 + 0.13, half * 2 + 0.13, y0 - 0.04, y0 + 0.025, tint(wall, 1.14));
  const finish = (top: number): void => {
    m.box(x, z, 0.016, 0.016, top - 0.06, top + 0.1, GOLD);
    m.blob(x, top + 0.02, z, 0.035, 0.035, 0.035, 0, 1, GOLD, 0);
    cross(m, x, z, top + 0.05, true);
  };
  /** Zábradlí ochozu s kružbou. */
  const parapet = (r: number, y: number): void => {
    for (const [dx, dz] of SIDES) {
      const long = r * 2;
      m.box(x + dx * r, z + dz * r, dx ? 0.03 : long, dx ? long : 0.03, y + 0.12, y + 0.15, light);
      for (let q = 0; q <= 6; q++) { const u = (q / 6 - 0.5) * long; m.box(x + dx * r - dz * u, z + dz * r + dx * u, 0.022, 0.022, y, y + 0.12, wall); }
    }
  };
  if (kind === 0) {
    // Jako Týnský chrám: vysoká jehla, kolem ní čtyři vížky a mezi nimi štíty.
    for (const [i, j] of corners) {
      const [px, pz] = [x + i * half * 0.86, z + j * half * 0.86];
      m.mark('fiala');
      m.prism(px, pz, 8, 0.1, 0.1, y0, y0 + 0.34, (k) => (k % 2 ? light : wall), Math.PI / 8);
      m.prism(px, pz, 8, 0.118, 0.118, y0 + 0.31, y0 + 0.35, () => light, Math.PI / 8);
      m.prism(px, pz, 8, 0.118, 0, y0 + 0.35, y0 + 1.02, (k) => tint(roof, k % 2 ? 1.05 : 0.88), Math.PI / 8);
      m.box(px, pz, 0.01, 0.01, y0 + 0.98, y0 + 1.12, GOLD);
    }
    for (let d = 0; d < 4; d++) wimperg(m, x, z, d, half * 0.98, half * 0.56, y0 + 0.02, 0.56, wall);
    const high = 2 + 0.7 * hash(unit, 78);
    m.prism(x, z, 8, half * 0.9, half * 0.9, y0, y0 + 0.2, () => tint(wall, 0.95), Math.PI / 8);
    m.prism(x, z, 8, half * 0.94, 0, y0 + 0.2, y0 + 0.2 + high, (i) => tint(roof, i % 2 ? 1.05 : 0.9), Math.PI / 8);
    // V půli jehly ještě čtyři menší vížky.
    for (let i = 0; i < 4; i++) { const f = (i / 4) * Math.PI * 2; const r = half * 0.56; m.prism(x + Math.cos(f) * r, z + Math.sin(f) * r, 4, 0.05, 0.05, y0 + 0.72, y0 + 0.98, () => tint(roof, 0.8), Math.PI / 4); m.prism(x + Math.cos(f) * r, z + Math.sin(f) * r, 4, 0.06, 0, y0 + 0.98, y0 + 1.34, () => tint(roof, 0.95), Math.PI / 4); }
    finish(y0 + 0.2 + high);
    return;
  }
  parapet(half * 1.02, y0 + 0.02);
  if (kind === 1) {
    // Osmiboká lucerna s vysokými okny, kterou ke čtyřem fiálám poutají oblouky; jehla je celá z kamene.
    const r = half * 0.72;
    const top = y0 + 0.86;
    m.prism(x, z, 8, r, r * 0.97, y0, top, (i) => tint(wall, i % 2 ? 1.06 : 0.97), Math.PI / 8);
    for (let i = 0; i < 8; i++) {
      const f = (i / 8) * Math.PI * 2;
      const q = r * Math.cos(Math.PI / 8);
      m.box(x + Math.cos(f) * q, z + Math.sin(f) * q, 0.02, r * 0.4, y0 + 0.16, top - 0.2, DARK, f);
      const g = f + Math.PI / 8;
      m.box(x + Math.cos(g) * r, z + Math.sin(g) * r, 0.04, 0.04, y0, top + 0.02, light, g);
      m.prism(x + Math.cos(g) * r, z + Math.sin(g) * r, 4, 0.034, 0, top + 0.02, top + 0.26, () => light, g);
    }
    for (const [i, j] of corners) {
      const [px, pz] = [x + i * half * 0.92, z + j * half * 0.92];
      spirelet(m, px, pz, 0.055, y0, y0 + 0.5, 0.5, light);
      m.branch([px, y0 + 0.36, pz], [x + i * r * 0.68, y0 + 0.66, z + j * r * 0.68], 0.022, 0.018, wall, 4);
    }
    m.prism(x, z, 8, r * 1.07, r * 1.07, top - 0.05, top, () => light, Math.PI / 8);
    const high = 1.55 + 0.6 * hash(unit, 78);
    m.prism(x, z, 8, r * 0.95, 0, top, top + high, (i) => tint(wall, i % 2 ? 0.98 : 0.86), Math.PI / 8);
    // Prolamování: tmavé otvory mezi žebry a krabi na hranách.
    for (let i = 0; i < 8; i++) for (const t of [0.12, 0.32, 0.5]) {
      const f = (i / 8) * Math.PI * 2;
      const q = (k: number): number => r * 0.95 * (1 - k) * Math.cos(Math.PI / 8) + 0.004;
      const size = r * 0.17 * (1 - t);
      const at = (u: number, k: number): V3 => [x + Math.cos(f) * q(k) - Math.sin(f) * u, top + high * k, z + Math.sin(f) * q(k) + Math.cos(f) * u];
      m.tri(at(size, t), at(-size, t), at(0, t + 0.13), DARK);
    }
    crockets(m, x, z, 8, r * 0.95, top, top + high, 5, 0.026, light, Math.PI / 8);
    finish(top + high);
    return;
  }
  // Ochoz kolem strmé valbové střechy s vikýři a vížkami na nárožích.
  for (const [i, j] of corners) spirelet(m, x + i * half * 0.98, z + j * half * 0.98, 0.05, y0, y0 + 0.28, 0.42, light);
  const r = half * 0.84;
  const walls = y0 + 0.2;
  const high = 1.15 + 0.35 * hash(unit, 78);
  m.box(x, z, r * 2, r * 2, y0, walls, tint(wall, 0.95));
  const ridge = r * 0.42;
  const e = r + 0.05;
  const top = walls + high;
  const at = (i: number, j: number): V3 => [x + i * e, walls - 0.03, z + j * e];
  const [p, q] = [[x - ridge, top, z], [x + ridge, top, z]] as [V3, V3];
  m.quad(at(-1, 1), at(1, 1), q, p, roof);
  m.quad(at(1, -1), at(-1, -1), p, q, roof);
  m.tri(at(1, 1), at(1, -1), q, tint(roof, 0.92));
  m.tri(at(-1, -1), at(-1, 1), p, tint(roof, 0.92));
  m.quad(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), tint(roof, 0.5));
  for (const s of [-1, 1]) {
    wimperg(m, x, z, s > 0 ? 1 : 3, r * 0.93, r * 0.36, walls, 0.42, wall);
    m.box(x + s * ridge, z, 0.014, 0.014, top - 0.02, top + 0.16, GOLD);
    m.blob(x + s * ridge, top + 0.05, z, 0.03, 0.03, 0.03, 0, 1, GOLD, 0);
  }
  cross(m, x, z, top - 0.03, false);
}

/** Plošina mezi ochozem a hradem, který podél hradby stojí. Kreslí ji hradba; d je strana hradby, u které dům je. */
export function platform(m: MeshBuilder, w: World, x: number, y: number, d: number, from: number, inset: number, h: number, ends: [boolean, boolean], c: THREE.Color): void {
  const [dx, dy] = SIDES[d]!;
  const even = d % 2 === 0;
  const t = even ? y : x;
  const [lo, hi] = [ends[0] ? t + inset : t, ends[1] ? t + 1 - inset : t + 1];
  const sign = dx + dy;
  const centre = (even ? x : y) + 0.5;
  const [near, far] = [centre + sign * (from - 0.02), centre + sign * (0.5 + inset + 0.02)];
  const low = Math.min(...w.corners(x, y), ...w.corners(x + dx, y + dy)) - 0.15;
  const [a, b] = [(near + far) / 2, Math.abs(far - near)];
  const mid = (lo + hi) / 2;
  if (even) m.box(a, mid, b, hi - lo, low, h, c); else m.box(mid, a, hi - lo, b, low, h, c);
  if (even) m.box(a, mid, b, hi - lo, h, h + 0.004, tint(c, 1.25)); else m.box(mid, a, hi - lo, b, h, h + 0.004, tint(c, 1.25));
  for (const k of [0, 1] as const) if (ends[k]) { const v = k === 0 ? lo + 0.03 : hi - 0.03; if (even) m.box(a, v, b, 0.06, h, h + 0.13, c); else m.box(v, a, 0.06, b, h, h + 0.13, c); }
}

/** Barevná kachlová nebo cihlová ozdoba pod cimbuřím pouštního hradu. */
export function kasbahBand(m: MeshBuilder, s: Seg, y1: number, c: THREE.Color): void {
  m.mark('pas');
  if (s.len < 0.4) return;
  const n = Math.round(s.len / 0.11);
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) * s.len) / n;
    m.tri(spot(s, u - 0.032, y1 - 0.2, 0.008), spot(s, u + 0.032, y1 - 0.2, 0.008), spot(s, u, y1 - 0.13, 0.008), tint(c, 0.62));
    if (i % 2 === 0) panel(m, s, u - 0.012, u + 0.012, y1 - 0.28, y1 - 0.225, 0.008, tint(c, 0.62));
  }
}

/** Velká větrná věž paláce (bádgír): štíhlý hranol s vysokými průduchy do čtyř stran. */
export function windTower(m: MeshBuilder, x: number, z: number, y0: number, wall: THREE.Color, seed: number): void {
  m.mark('badgir');
  const [r, top] = [0.23, y0 + 1.25 + 0.35 * hash(seed, 98)];
  m.box(x, z, r * 2, r * 2, y0, top, wall);
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * r, z + j * r, 0.055, 0.055, y0, top + 0.02, tint(wall, 1.1));
  for (const h of [0.42, 0.52]) m.box(x, z, r * 2 + 0.05, r * 2 + 0.05, y0 + h, y0 + h + 0.035, tint(wall, 1.12));
  for (const v of [-0.135, -0.045, 0.045, 0.135]) {
    m.box(x + v, z, 0.05, r * 2 + 0.012, y0 + 0.62, top - 0.14, DARK);
    m.box(x, z + v, r * 2 + 0.012, 0.05, y0 + 0.62, top - 0.14, DARK);
  }
  m.box(x, z, r * 2 + 0.09, r * 2 + 0.09, top, top + 0.05, tint(wall, 1.18));
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0], [-1, 0]] as const) m.prism(x + i * r, z + j * r, 4, 0.05, 0, top + 0.05, top + 0.15, () => tint(wall, 1.1), Math.PI / 4);
  // Konce nosných kůlů.
  for (const h of [0.3, 0.8]) for (const v of [-0.12, 0.12]) { m.box(x + v, z, 0.02, r * 2 + 0.16, y0 + h, y0 + h + 0.02, TIMBER); m.box(x, z + v, r * 2 + 0.16, 0.02, y0 + h + 0.05, y0 + h + 0.07, TIMBER); }
}
