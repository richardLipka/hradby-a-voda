import * as THREE from 'three';
import { AISLES, type Exit, frontOf, inBody, SIDES } from '../sim/houses';

import type { World } from '../sim/world';
import { arched, type ArchShape, block, DARK, FRAME, panel, plainDoor, PLINTH, type Seg, spot, STONE, tallWindow, TILE, tileArch, tileFrieze, tilePanel, TIMBER, tint } from './houseParts';
import { WALL_ART } from '../sim/mosaic';
import { type Paint, wallPaint } from './mosaicAtlas';
import type { HousePlan } from './housePlan';
import { dome, rail } from './houseRoof';
import { hash, MeshBuilder, type V3 } from './meshBuilder';
import { PANES } from './snow';

/**
 * Kostel a mešita. Tělo je obdélník s jednou, třemi nebo pěti loděmi; prostřední je nejvyšší a okna má nad střechami bočních.
 * Další církevní sloh přibude jako další větev podle „look“ zástavby, rozbor půdorysu (churchBody) zůstane společný.
 */

export const GOLD = new THREE.Color('#c9a54a');
const GLASS = PANES[0]!;
const COPPER = new THREE.Color('#6f9c88');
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
  if (low) block(m, s, -0.02, s.len + 0.02, -0.02, 0.03, y0, y0 + 0.2, PLINTH);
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

export function churchModel(m: MeshBuilder, w: World, plan: HousePlan, c: THREE.Color, exits: (x: number, y: number) => Exit[], tiles: [number, number][]): void {
  const b = plan.body!;
  const { rule, base, unit } = plan;
  const desert = rule.look === 'desert';
  const art = artOf(plan);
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
  const roof = new THREE.Color(rule.roof.colors[Math.floor(hash(unit, 8) * rule.roof.colors.length)]!).multiplyScalar(0.94 + 0.12 * hash(unit, 9));
  const under = tint(roof, 0.55);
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
        masonry(n, s, y0, top, c, hash(unit, side, i) * 1000, i === 0);
        block(n, s, 0, s.len, 0, 0.035, top - 0.06, top, tint(c, 1.12));
        for (let a = a0; a <= a1; a++) {
          const [x, y] = cell(a, side === 0 ? k0 : k1);
          const v = u(P(a + 0.5, line));
          if (v < 0.16 || v > s.len - 0.16) continue;
          const crest = top - (desert && top - y0 > 0.9 ? 0.36 : 0.12);
          let from = i === 0 ? base + 0.32 : y0 + 0.1;
          if (i === 0) {
            const exit = exits(x, y).find((e) => e.d === d);
            if (exit) { plainDoor(n, s, v, exit.h, true, desert); continue; }
            if (main && main.x === x && main.y === y && main.d === d) { portal(n, s, v, base, ground(x, y, d), 0.36, 0.72, desert, art); from = base + 1.15; }
            if (plan.court(x, y, d) && rule.arcades) from = Math.max(from, base + rule.floorHeight + 0.12);
            if (own(x + nx, y + ny)) from = Math.max(from, base + w.structureAt(x + nx, y + ny)!.house!.floors.length * rule.floorHeight + (desert ? 0.2 : 0.75));
          }
          const to = crest;
          if (to - from > 0.34) tallWindow(n, s, v, i === 0 ? 0.24 : 0.2, from, to, variant, desert);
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
      // Opěrné oblouky nesou tlak klenby přes boční loď.
      for (let a = a0 + 1; a <= a1; a++) {
        if ((a - endA) * far > 0) continue;
        const next = i + 1 === b.aisles ? H * 0.9 : eaves[i + 1]! + 0.12;
        const foot = at(a, line - sign * 0.05, 0);
        pinnacle(m, foot[0], foot[2], 0.045, ya - 0.15, ya + 0.34, 0.2, tint(c, 1.04));
        m.branch(at(a, line - sign * 0.05, ya + 0.27), at(a, inner, base + next), 0.032, 0.026, tint(c, 0.98));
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
        masonry(n, s, low, ya, c, hash(unit, side, i, isFront ? 1 : 2) * 1000, true);
        const [x, y] = cell(isFront === far > 0 ? a0 : a1, side === 0 ? k0 + i : k1 - i);
        const exit = exits(x, y).find((e) => e.d === d);
        const covered = own(x + dx, y + dy) ? base + w.structureAt(x + dx, y + dy)!.house!.floors.length * rule.floorHeight : base;
        if (exit) plainDoor(n, s, s.len / 2, exit.h, true, desert);
        else if (main && main.x === x && main.y === y && main.d === d) portal(n, s, s.len / 2, base, ground(x, y, d), 0.36, 0.72, desert, art);
        else if (covered < ya - 0.6) tallWindow(n, s, s.len / 2, 0.24, Math.max(base + 0.35, covered + 0.1), ya - (desert ? 0.36 : 0.12), variant, desert);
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
      masonry(n, s, low, base + H, c, hash(unit, isFront ? 3 : 4) * 1000, true);
      if (!desert) n.tri(spot(s, 0, base + H), spot(s, s.len, base + H), spot(s, s.len / 2, base + H + crown), c);
      const rowTiles = Array.from({ length: k1 - k0 + 1 }, (_, i) => cell(isFront === far > 0 ? a0 : a1, k0 + i)).slice(b.aisles, k1 - k0 + 1 - b.aisles);
      let covered = base;
      let door = false;
      for (const [x, y] of rowTiles) {
        if (own(x + dx, y + dy)) covered = Math.max(covered, base + w.structureAt(x + dx, y + dy)!.house!.floors.length * rule.floorHeight);
        const exit = exits(x, y).find((e) => e.d === d);
        if (exit) plainDoor(n, s, u([x + 0.5, y + 0.5]), exit.h, true, desert);
        if (main && main.x === x && main.y === y && main.d === d) door = true;
      }
      const v = s.len / 2;
      const [fx, fy] = rowTiles[Math.floor(rowTiles.length / 2)]!;
      if (door) portal(n, s, v, base, ground(fx, fy, d), Math.min(0.62, s.len * 0.5), desert ? Math.min(H * 0.72, 1.9) : 1, desert, art);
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
    });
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
        masonry(n, s, low, base + H, c, i * 7 + unit, true);
        tallWindow(n, s, s.len / 2, Math.min(0.22, s.len * 0.45), base + 0.35, base + H - 0.14, variant, false);
        block(n, s, -0.045, 0.045, -0.02, 0.1, low, base + H * 0.85, tint(c, 0.93));
        block(n, s, 0, s.len, 0, 0.035, base + H - 0.06, base + H, tint(c, 1.12));
      });
      const [hp, hq] = [hang[i]!, hang[i + 1]!];
      face([at(...hp, ye), at(...hq, ye), at(endC, mid, yr)], tint(roof, i % 2 ? 1.04 : 0.96));
      face([at(...hp, ye - 0.045), at(...hq, ye - 0.045), at(...hq, ye), at(...hp, ye)], under, [out[0], 0, out[1]]);
      face([at(...hp, ye - 0.045), at(...hq, ye - 0.045), at(endC, mid, ye - 0.045)], under, [0, -1, 0]);
    }
  }
  const [cx, cz] = P(endC, mid);
  cross(m, cx, cz, yr - 0.03, along === 0);
  if (!own(...cell(far > 0 ? a0 - 1 : a1 + 1, Math.floor(mid)))) { const [x, z] = P(frontLine, mid); cross(m, x, z, yr - 0.03, along === 0); }
  if (a1 - a0 >= 3) {
    // Sanktusník uprostřed hřebene.
    const [x, z] = P(frontLine + (endC - frontLine) * 0.62, mid);
    m.box(x, z, 0.17, 0.17, yr - 0.16, yr + 0.06, tint(roof, 0.85));
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * 0.06, z + j * 0.06, 0.025, 0.025, yr + 0.06, yr + 0.24, FRAME);
    m.prism(x, z, 4, 0.13, 0, yr + 0.24, yr + 0.85, (i) => tint(COPPER, i % 2 ? 1 : 0.9), Math.PI / 4);
    m.box(x, z, 0.012, 0.012, yr + 0.82, yr + 0.98, GOLD);
  }
}

/** Vršek církevní věže: gotická jehla s fiálami a ochozem, nebo minaret. */
export function steeple(m: MeshBuilder, plan: HousePlan, x: number, z: number, y0: number, half: number, wall: THREE.Color): void {
  m.mark('jehlan');
  const { rule, unit } = plan;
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
  const roof = hash(unit, 77) < 0.4 ? COPPER : tint(new THREE.Color(rule.roof.colors[Math.floor(hash(unit, 8) * rule.roof.colors.length)]!), 0.95);
  m.box(x, z, half * 2 + 0.12, half * 2 + 0.12, y0 - 0.05, y0 + 0.02, tint(wall, 1.12));
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    pinnacle(m, x + i * half * 0.94, z + j * half * 0.94, 0.06, y0, y0 + 0.24, 0.42, tint(wall, 1.05));
    for (const t of [-0.3, 0.3]) { m.box(x + i * half, z + t * half * 1.4, 0.03, 0.05, y0, y0 + 0.13, wall); m.box(x + t * half * 1.4, z + j * half, 0.05, 0.03, y0, y0 + 0.13, wall); }
  }
  const high = 1.75 + 0.75 * hash(unit, 78);
  m.prism(x, z, 8, half * 0.92, half * 0.86, y0, y0 + 0.16, () => tint(wall, 0.95), Math.PI / 8);
  m.prism(x, z, 8, half * 0.94, 0, y0 + 0.16, y0 + 0.16 + high, (i) => tint(roof, i % 2 ? 1.05 : 0.9), Math.PI / 8);
  // Vikýřky na jehle.
  for (let i = 0; i < 4; i++) { const f = (i / 4) * Math.PI * 2; m.prism(x + Math.cos(f) * half * 0.66, z + Math.sin(f) * half * 0.66, 4, 0.075, 0, y0 + 0.32, y0 + 0.66, () => tint(roof, 0.8), Math.PI / 4); }
  const top = y0 + 0.16 + high;
  m.box(x, z, 0.016, 0.016, top - 0.06, top + 0.1, GOLD);
  m.blob(x, top + 0.02, z, 0.04, 0.04, 0.04, 0, 1, GOLD, 0);
  cross(m, x, z, top + 0.05, true);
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
