import * as THREE from 'three';
import type { SpanRule } from '../sim/rules';
import { type BridgeTower, type Pier, pierHalf, piersOf, towerRoof, segments, spanTile, TIER_H, tierHalf, towerAt, towerSizeOf, type Viaduct } from '../sim/viaducts';
import { crestMiddle, riseOf } from '../sim/walls';
import { houseHeight, unitBase } from '../sim/houses';
import { ruinTop } from '../sim/ruins';
import type { World } from '../sim/world';
import { hatch, SILL, TOOTH } from './battlement';
import { endPlace, looseEnd } from './bridgeEnds';
import { hash, MeshBuilder, type MeshPart, paint, Surface, surfaceOf, type V3, wood } from './meshBuilder';
import { surfaceFor } from './surfaces';

/** Mosty přes údolí. Pilíře stojí přesně tam, kde překážejí vodě a chůzi (viz sim/viaducts.ts). */

const WOOD = wood('#7d5a38');
const BEAM = wood('#5a3f2b');
const IRON = new THREE.Color('#3f4348');
const GLOOM = new THREE.Color('#2c241c');
const SLATE = paint(new THREE.Color('#4f5a66'), Surface.Roof);
const TILE = paint(new THREE.Color('#8b4a35'), Surface.Roof);
const SHINGLE = paint(new THREE.Color('#6b5140'), Surface.Roof);
export const tone = (c: THREE.Color, vary: number, ...seed: number[]): THREE.Color => paint(c.clone().multiplyScalar(1 - vary * 0.55 + vary * hash(...seed)), surfaceOf(c));

export interface Frame {
  m: MeshBuilder; w: World; v: Viaduct; rule: SpanRule;
  /** Bod ve vzdálenosti s od začátku, o od osy. */
  at: (s: number, o: number, h: number) => V3;
  deck: (s: number) => number;
  /** Nejnižší terén napříč mostem. */
  low: (s: number) => number;
  angle: number;
}

/** Všechno, na čem vzhled mostu závisí. */
export function viaductKey(w: World, v: Viaduct): string {
  const rule = w.spanRule(v);
  let key = JSON.stringify([v, rule]);
  for (let i = -1; i <= v.len + 1; i++) for (let r = 0; r <= rule.tiles; r++) { const [x, y] = spanTile(v, i, r); key += `,${w.vertexHeight(x, y)}`; }
  for (let i = 0; i < v.len; i++) for (let r = 0; r < rule.tiles; r++) { const s = w.structureAt(...spanTile(v, i, r)); key += s ? s.type === 'house' ? 'h' : s.thick : '-'; }
  if (v.end) key += endPlace({ w, v, rule }, () => false, () => false).beyond;
  return key;
}

export function viaductModel(w: World, v: Viaduct): MeshPart {
  const m = new MeshBuilder();
  const rule = w.spanRule(v);
  const [ux, uz] = v.dir === 0 ? [1, 0] : [0, 1];
  const mid = rule.tiles / 2;
  const [ox, oz] = v.dir === 0 ? [v.x, v.y + mid] : [v.x + mid, v.y];
  const at = (s: number, o: number, h: number): V3 => [ox + ux * s - uz * o, h, oz + uz * s + ux * o];
  const f: Frame = {
    m, w, v, rule, at, deck: (s) => v.ha + ((v.hb - v.ha) * s) / v.len, angle: Math.atan2(uz, ux),
    low: (s) => Math.min(...[-1, 0, 1].map((k) => { const [x, , z] = at(Math.min(v.len - 0.001, Math.max(0.001, s)), k * (tierHalf(rule, v, v.tiers - 1) - 0.02), 0); return w.ground(x, z); })),
  };
  if (rule.material === 'stone') for (const g of segments(v)) stone(f, g); else for (const g of segments(v)) timber(f, g);
  if (v.draw >= 0) drawbridge(f, v.draw);
  if (rule.houses) for (const side of [-1, 1]) for (let i = 0; i < v.len; i++) if (housed(f, i, side)) overhang(f, i, side);
  for (const t of v.towers) if (rule.material === 'stone') stoneTower(f, t); else timberTower(f, t);
  if (v.end) looseEnd(f, endPlace(f, (s) => occupied(f, s), (s, side) => housed(f, s, side)));
  return m.part();
}

/** Molo má poslední dílek bez zábradlí, aby se u něj dalo přistát. */
const bare = (v: Viaduct, s: number): boolean => v.end?.look === 'molo' && Math.floor(s + 1e-6) === (v.end.at === 1 ? v.len - 1 : 0);

/** Trám po délce mostu se šikmým vrškem i spodkem. */
export function bar({ m, at }: Frame, s0: number, s1: number, o0: number, o1: number, b0: number, b1: number, h0: number, h1: number, c: THREE.Color): void {
  m.quad(at(s0, o0, h0), at(s0, o1, h0), at(s1, o1, h1), at(s1, o0, h1), c);
  m.quad(at(s1, o0, b1), at(s1, o1, b1), at(s0, o1, b0), at(s0, o0, b0), c);
  m.quad(at(s0, o0, b0), at(s0, o0, h0), at(s1, o0, h1), at(s1, o0, b1), c);
  m.quad(at(s1, o1, b1), at(s1, o1, h1), at(s0, o1, h0), at(s0, o1, b0), c);
  m.quad(at(s1, o1, b1), at(s1, o0, b1), at(s1, o0, h1), at(s1, o1, h1), c);
  m.quad(at(s0, o0, b0), at(s0, o1, b0), at(s0, o1, h0), at(s0, o0, h0), c);
}
export function post(f: Frame, s: number, o: number, y0: number, y1: number, size: number, c: THREE.Color): void {
  const [x, , z] = f.at(s, o, 0);
  f.m.box(x, z, size, size, y0, y1, c, f.angle);
}

// ---------------------------------------------------------------- kámen

function stone(f: Frame, seg: [number, number]): void {
  const { rule, v, deck, low } = f;
  const base = paint(new THREE.Color(rule.color), surfaceFor(rule.material));
  const grand = rule.tiles === 3;
  const road = tierHalf(rule, v, 0);
  const piers = piersOf(v, seg);
  const { tiers } = v;
  const lowest = (a: number, b: number): number => { let h = Infinity; for (let i = 0; i <= 8; i++) h = Math.min(h, low(a + ((b - a) * i) / 8)); return h; };
  for (let i = 0; i < tiers; i++) {
    // Každé patro je širší než to nad ním; nahoře zbude místo na povoz, u tří pater jen na lávku.
    const half = tierHalf(rule, v, i);
    const top = (s: number): number => deck(s) - i * TIER_H;
    const last = i === tiers - 1;
    for (const p of piers) {
      pier(f, p, pierHalf(rule, v, p, i), i, top(p.c), last ? -Infinity : top(p.c) - TIER_H, base);
      if (p.tower) reinforce(f, p, pierHalf(rule, v, p, i), top(p.c), last, base);
    }
    for (let k = 0; k + 1 < piers.length; k++) {
      const s0 = piers[k]!.c + piers[k]!.half;
      const s1 = piers[k + 1]!.c - piers[k + 1]!.half;
      if (s1 - s0 < 0.05) continue;
      const ground = lowest(s0, s1);
      const mid = (s0 + s1) / 2;
      if (ground > top(mid) - 0.02) continue;
      // Horní patro vícepatrového mostu nese řadu malých oblouků.
      const count = tiers > 1 && i === 0 ? Math.max(1, Math.round((s1 - s0) / 0.8)) : 1;
      const room = last ? Math.max(0.12, top(mid) - ground) : TIER_H;
      const wide = (s1 - s0) / count;
      for (let n = 0; n < count; n++) {
        const a = s0 + n * wide + (n > 0 ? 0.07 : 0);
        const b = s0 + (n + 1) * wide - (n + 1 < count ? 0.07 : 0);
        arch(f, a, b, half, top, room, base, i * 100 + k * 10 + n);
        if (n > 0) pier(f, { c: s0 + n * wide, half: 0.07 }, half - 0.02, i, top(s0 + n * wide), top(mid) - TIER_H, base);
      }
    }
    // Římsa mezi patry.
    for (let s = seg[0]; s < seg[1] - 1e-6; s += 1) {
      const e = Math.min(seg[1], s + 1);
      if (Math.min(low(s), low(e), low((s + e) / 2)) < top(s) - 0.02) bar(f, s, e, -half - 0.03, half + 0.03, top(s) - 0.055, top(e) - 0.055, top(s) + (i > 0 ? 0.015 : -0.004), top(e) + (i > 0 ? 0.015 : -0.004), tone(base, 0.12, s, i).multiplyScalar(1.08));
    }
  }
  // Dlažba
  const rows = Math.max(2, Math.round(road * 7));
  for (let s = seg[0]; s < seg[1] - 1e-6; s += 0.25) {
    for (let r = 0; r < rows; r++) {
      const [o0, o1] = [-road + (r * 2 * road) / rows, -road + ((r + 1) * 2 * road) / rows];
      f.m.quad(f.at(s, o0, deck(s) + 0.006), f.at(s, o1, deck(s) + 0.006), f.at(s + 0.25, o1, deck(s + 0.25) + 0.006), f.at(s + 0.25, o0, deck(s + 0.25) + 0.006), tone(base, 0.2, s, r, 9).multiplyScalar(1.05));
    }
  }
  // Zábradlí: plné u mostu pro povozy, kuželky a sloupy s koulí u velkého.
  for (const side of [-1, 1]) {
    for (let s = seg[0]; s < seg[1] - 1e-6; s += 1) {
      if (occupied(f, s) || housed(f, s, side) || bare(v, s)) continue;
      const o = side * (road - 0.035);
      const [h0, h1] = [deck(s), deck(s + 1)];
      const c = tone(base, 0.16, s, side, 3);
      if (!grand) { bar(f, s, s + 1, o - 0.035, o + 0.035, h0 - 0.02, h1 - 0.02, h0 + 0.14, h1 + 0.14, c); continue; }
      bar(f, s, s + 1, o - 0.045, o + 0.045, h0 - 0.02, h1 - 0.02, h0 + 0.045, h1 + 0.045, c);
      bar(f, s, s + 1, o - 0.045, o + 0.045, h0 + 0.17, h1 + 0.17, h0 + 0.21, h1 + 0.21, c);
      for (let n = 0; n < 6; n++) post(f, s + (n + 0.5) / 6, o, deck(s) + 0.04, deck(s) + 0.18, 0.045, tone(base, 0.12, s, n, side));
    }
    if (!grand) continue;
    const size = road > 0.3 ? 0.15 : 0.1;
    for (const p of piers) {
      if (bare(v, p.c) || occupied(f, Math.min(seg[1] - 1, p.c)) || housed(f, p.c - 0.02, side) || housed(f, p.c + 0.02, side)) continue;
      const o = side * (road - 0.02);
      const h = deck(p.c);
      post(f, p.c, o, h - 0.1, h + 0.32, size, tone(base, 0.1, p.c, side).multiplyScalar(1.05));
      post(f, p.c, o, h + 0.32, h + 0.36, size + 0.04, base);
      const [x, y, z] = f.at(p.c, o, h + 0.36 + size / 2);
      f.m.blob(x, y, z, size / 2, size / 2, size / 2, 0, 1, base.clone().multiplyScalar(1.1));
    }
  }
}

/** Stojí na dílku věž, nebo hradba, která u úzké cesty nahradí zábradlí? */
function occupied({ w, v, rule }: Frame, s: number): boolean {
  const [x, y] = spanTile(v, Math.floor(s + 1e-6), (rule.tiles - 1) / 2);
  return towerAt(v, x, y) !== undefined || (tierHalf(rule, v, 0) < 0.8 && w.structureAt(x, y) !== null);
}

/** Stojí na kraji mostu dům? */
function housed({ w, v, rule }: Frame, s: number, side: number): boolean {
  const i = Math.floor(s + 1e-6);
  if (!rule.houses || i < 0 || i >= v.len) return false;
  // Osa napříč je u mostu od severu na jih otočená.
  const [x, y] = spanTile(v, i, (side > 0) === (v.dir === 0) ? 2 : 0);
  return w.structureAt(x, y)?.type === 'house';
}

/** Spodek zdiva nad obloukem ve vzdálenosti s; u pilíře −Infinity. */
function soffit(f: Frame, s: number): number {
  const seg = segments(f.v).find(([a, b]) => s >= a && s <= b);
  const piers = seg ? piersOf(f.v, seg) : [];
  for (let k = 0; k + 1 < piers.length; k++) {
    const [a, b] = [piers[k]!.c + piers[k]!.half, piers[k + 1]!.c - piers[k + 1]!.half];
    if (s <= a || s >= b) continue;
    let ground = Infinity;
    for (let i = 0; i <= 8; i++) ground = Math.min(ground, f.low(a + ((b - a) * i) / 8));
    const { r, mid, rise, spring } = archShape(a, b, f.deck((a + b) / 2), Math.max(0.12, f.deck((a + b) / 2) - ground));
    return spring + rise * Math.sqrt(Math.max(0, 1 - ((s - mid) / r) ** 2));
  }
  return -Infinity;
}

/** Podlaha pod domem, která přečnívá přes kraj mostu, a šikmé vzpěry opřené o zdivo pod ní. */
function overhang(f: Frame, i: number, side: number): void {
  const { rule, v, deck, at, m } = f;
  const road = tierHalf(rule, v, 0);
  const inset = f.w.rules.houses.styles[rule.houses!.styles[0]!]!.inset;
  const out = 1.5 - inset + 0.03;
  const [a, b] = [i + (housed(f, i - 1, side) ? 0 : inset - 0.03), i + 1 - (housed(f, i + 1, side) ? 0 : inset - 0.03)];
  const [o0, o1] = side > 0 ? [road - 0.03, out] : [-out, -road + 0.03];
  bar(f, a, b, o0, o1, deck(a) - 0.05, deck(b) - 0.05, deck(a) + 0.004, deck(b) + 0.004, tone(WOOD, 0.2, i, side));
  for (const u of [0.18, 0.5, 0.82]) {
    const s = i + u;
    const h = deck(s) - 0.05;
    bar(f, s - 0.03, s + 0.03, o0, o1, h - 0.07, h - 0.07, h, h, tone(BEAM, 0.2, i, u));
    // Vzpěra se opírá o zdivo, takže nad vrcholem oblouku je krátká a u pilíře dlouhá.
    const foot = Math.max(f.low(s) + 0.05, h - 0.62, soffit(f, s) + 0.05);
    if (h - foot > 0.1) m.branch(at(s, side * (road - 0.02), foot), at(s, side * Math.min(out - 0.08, road + (h - foot) * 1.1), h - 0.05), 0.032, 0.028, BEAM);
  }
  const rim = side * (out - 0.09);
  bar(f, a, b, rim - 0.03, rim + 0.03, deck(a) - 0.17, deck(b) - 0.17, deck(a) - 0.115, deck(b) - 0.115, BEAM);
}

function pier(f: Frame, p: Pier, half: number, tier: number, top: number, bottom: number, base: THREE.Color): void {
  const ground = Math.min(f.low(p.c - p.half), f.low(p.c), f.low(p.c + p.half));
  const y0 = Math.max(bottom, ground - 0.15);
  if (ground > top - 0.02) return;
  const [x, , z] = f.at(p.c, 0, 0);
  const course = 0.2;
  for (let n = Math.floor(y0 / course); n * course < top; n++) f.m.box(x, z, p.half * 2, half * 2, Math.max(y0, n * course), Math.min(top, (n + 1) * course), tone(base, 0.2, p.c, tier, n), f.angle);
}

/** Zesílený pilíř pod věží: nárožní kvádry a dole rozšířená pata. */
function reinforce(f: Frame, p: Pier, half: number, top: number, last: boolean, base: THREE.Color): void {
  const ground = Math.min(f.low(p.c - p.half), f.low(p.c), f.low(p.c + p.half));
  const bottom = last ? ground : Math.max(ground, top - TIER_H);
  if (ground > top - 0.02) return;
  const course = 0.2;
  for (let n = Math.ceil(bottom / course); (n + 1) * course < top; n++) for (const a of [-1, 1]) for (const b of [-1, 1]) {
    // Kvádry se na nároží střídají na délku a na šířku.
    const [ls, lo] = n % 2 === 0 ? [0.2, 0.1] : [0.1, 0.2];
    block(f, p.c + a * (p.half + 0.015 - ls / 2), b * (half + 0.015 - lo / 2), ls, lo, n * course + 0.01, (n + 1) * course - 0.01, tone(base, 0.14, p.c, n, a, b).multiplyScalar(1.12));
  }
  if (last) for (const [out, h] of [[0.045, 0.16], [0.03, 0.26]] as const) if (ground + h < top - 0.05) block(f, p.c, 0, (p.half + out) * 2, (half + out) * 2, ground - 0.15, ground + h, tone(base, 0.12, p.c, h).multiplyScalar(0.94));
}

function archShape(a: number, b: number, top: number, room: number): { r: number; mid: number; rise: number; spring: number } {
  const r = (b - a) / 2;
  const crownThick = Math.min(0.17, room * 0.4);
  const rise = Math.min(r, (room - crownThick) * 0.92);
  return { r, mid: (a + b) / 2, rise, spring: top - crownThick - rise };
}

/** Zeď s obloukem mezi dvěma pilíři. room je výška od vršku patra k zemi nebo k nižšímu patru. */
function arch(f: Frame, a: number, b: number, half: number, top: (s: number) => number, room: number, base: THREE.Color, seed: number): void {
  const { m, at } = f;
  const { r, mid, rise, spring } = archShape(a, b, top((a + b) / 2), room);
  const curve = (s: number): number => spring + rise * Math.sqrt(Math.max(0, 1 - ((s - mid) / r) ** 2));
  const n = r > 0.6 ? 14 : 8;
  // Dílky podle úhlu, aby byl oblouk hladký i u paty.
  const point = (i: number): number => mid - r * Math.cos((i / n) * Math.PI);
  const ring = Math.min(0.09, r * 0.25);
  const dark = paint(base.clone().multiplyScalar(0.82), surfaceOf(base));
  for (let i = 0; i < n; i++) {
    const [s0, s1] = [point(i), point(i + 1)];
    const [y0, y1] = [curve(s0), curve(s1)];
    const c = tone(base, 0.2, seed, i);
    m.quad(at(s0, -half, y0), at(s0, -half, top(s0)), at(s1, -half, top(s1)), at(s1, -half, y1), c);
    m.quad(at(s1, half, y1), at(s1, half, top(s1)), at(s0, half, top(s0)), at(s0, half, y0), c);
    m.quad(at(s0, half, y0), at(s0, -half, y0), at(s1, -half, y1), at(s1, half, y1), dark);
    // Klenáky kolem oblouku.
    const out = (s: number, y: number): [number, number] => { const dx = (s - mid) / r; const dy = (y - spring) / Math.max(rise, 0.01); const l = Math.hypot(dx, dy) || 1; return [s + (dx / l) * ring, Math.min(top(s) - 0.01, y + (dy / l) * ring)]; };
    const [p0, q0] = out(s0, y0);
    const [p1, q1] = out(s1, y1);
    const v = tone(base, 0.3, seed, i, 5).multiplyScalar(1.07);
    for (const side of [-1, 1]) {
      const o = side * (half + 0.012);
      // Klenáky vystupují před zeď; spodní hrana je spojí s klenbou, aby zpod mostu nezůstala škvíra.
      if (side < 0) m.quad(at(s0, -half, y0), at(s0, o, y0), at(s1, o, y1), at(s1, -half, y1), dark);
      else m.quad(at(s1, half, y1), at(s1, o, y1), at(s0, o, y0), at(s0, half, y0), dark);
      if (side < 0) m.quad(at(s0, o, y0), at(p0, o, q0), at(p1, o, q1), at(s1, o, y1), v);
      else m.quad(at(s1, o, y1), at(p1, o, q1), at(p0, o, q0), at(s0, o, y0), v);
    }
  }
}

// ---------------------------------------------------------------- dřevo

function planks(f: Frame, s0: number, s1: number, half: number, seed: number): void {
  const wood = f.rule.material === 'wood' ? paint(new THREE.Color(f.rule.color), Surface.Wood) : WOOD;
  const n = Math.max(1, Math.round((s1 - s0) / 0.125));
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n;
    const b = s0 + ((s1 - s0) * (i + 0.9)) / n;
    bar(f, a, b, -half, half, f.deck(a) - 0.035, f.deck(b) - 0.035, f.deck(a), f.deck(b), tone(wood, 0.3, seed, i));
  }
}

function timber(f: Frame, [a, b]: [number, number]): void {
  const { rule, v, deck, low, m, at } = f;
  const cart = rule.half > 0.3;
  const thick = cart ? 0.09 : 0.055;
  planks(f, a, b, rule.half, v.x * 64 + v.y);
  const legs = rule.half - thick / 2;
  cover(f, a, b);
  for (const o of [-legs, legs]) bar(f, a, b, o - thick / 2, o + thick / 2, deck(a) - 0.035 - thick, deck(b) - 0.035 - thick, deck(a) - 0.034, deck(b) - 0.034, tone(BEAM, 0.2, a, o));
  for (let s = a; s <= b + 1e-6; s++) {
    const p = Math.min(b - thick / 2, Math.max(a + thick / 2, s));
    const g = low(p);
    const h = deck(p);
    for (const o of [-legs, legs]) if (!rule.roof && !occupied(f, Math.min(b - 1, s)) && !bare(v, s) && !(v.end?.look === 'molo' && v.end.at === 1 && s === v.len)) post(f, p, o, h - 0.03, h + 0.24, cart ? 0.06 : 0.04, tone(BEAM, 0.2, s, o, 1));
    if (g > h - 0.1) continue;
    for (const o of [-legs, legs]) post(f, p, o, g - 0.15, h - 0.035, thick, tone(BEAM, 0.24, s, o));
    if (h - g < 0.55) continue;
    // Ztužení kozy: kříž mezi kůly a u mostu pro povozy i šikmé vzpěry.
    for (const side of [-1, 1]) m.branch(at(p, -legs * side, g + 0.08), at(p, legs * side, h - 0.1), 0.02, 0.02, BEAM);
    if (cart) for (const o of [-legs, legs]) for (const t of [-1, 1]) if (p + t * 0.4 > a && p + t * 0.4 < b) m.branch(at(p, o, h - 0.45), at(p + t * 0.4, o, h - 0.09), 0.025, 0.025, BEAM);
  }
  for (let s = a; s < b - 1e-6; s++) {
    if (!rule.roof) for (const o of [-legs, legs]) if (!occupied(f, s) && !bare(v, s)) for (const rail of cart ? [0.13, 0.22] : [0.2]) bar(f, s, s + 1, o - 0.014, o + 0.014, deck(s) + rail, deck(s + 1) + rail, deck(s) + rail + 0.028, deck(s + 1) + rail + 0.028, tone(WOOD, 0.24, s, o, rail));
  }
}

/** Výška okapu krytého mostu nad mostovkou. */
const EAVE = 0.64;
/** Krytý most: bednění do pasu, nad ním příhrada, kterou jde světlo, a šindelová střecha. Věž a volný konec mola zůstanou bez ní. */
function cover(f: Frame, a: number, b: number): void {
  const { rule, v, deck, m, at } = f;
  if (!rule.roof) return;
  const shingle = paint(new THREE.Color(rule.roof), Surface.Roof);
  // Stěny jsou skoro pořád ve stínu střechy, proto světlejší než mostovka.
  const boards = paint(new THREE.Color(rule.color).multiplyScalar(1.9), Surface.WoodWall);
  const half = rule.half - 0.025;
  const out = rule.half + 0.12;
  const rise = out * 0.8;
  const open = (s: number): boolean => occupied(f, s) || bare(v, s);
  for (let from = a; from < b; from++) {
    if (open(from)) continue;
    let to = from + 1;
    while (to < b && !open(to)) to++;
    // Štít přesahuje jen na volném konci, u věže by zajel do její stěny.
    const [s0, s1] = [from === a ? from - 0.12 : from + 0.01, to === b ? to + 0.12 : to - 0.01];
    const height = (s: number): number => deck(Math.min(v.len, Math.max(0, s)));
    const n = (to - from) * 2;
    for (const side of [-1, 1]) {
      const o = side * half;
      for (let i = 0; i <= n; i++) {
        const s = Math.min(to - 0.03, Math.max(from + 0.03, from + i / 2));
        post(f, s, o, deck(s) - 0.03, deck(s) + EAVE, 0.055, tone(BEAM, 0.2, s, side, 4));
        // Krátké vzpěry do vazného trámu drží střechu v pravém úhlu.
        m.branch(at(s, o, deck(s) + EAVE - 0.13), at(s, o - side * 0.11, deck(s) + EAVE - 0.01), 0.014, 0.014, BEAM);
        if (i === n) continue;
        const e = Math.min(to - 0.03, from + (i + 1) / 2);
        for (let k = 0; k < 4; k++) { const [p, q] = [s + ((e - s) * k) / 4, s + ((e - s) * (k + 0.94)) / 4]; bar(f, p, q, o - 0.012, o + 0.012, deck(p) - 0.03, deck(q) - 0.03, deck(p) + 0.25, deck(q) + 0.25, tone(boards, 0.24, s, k, side)); }
        m.branch(at(s, o, deck(s) + 0.27), at(e, o, deck(e) + EAVE - 0.04), 0.016, 0.016, BEAM, 4);
        m.branch(at(s, o, deck(s) + EAVE - 0.04), at(e, o, deck(e) + 0.27), 0.016, 0.016, BEAM, 4);
      }
      bar(f, from, to, o - 0.028, o + 0.028, deck(from) + 0.25, deck(to) + 0.25, deck(from) + 0.28, deck(to) + 0.28, BEAM);
      bar(f, s0, s1, o - 0.03, o + 0.03, height(s0) + EAVE - 0.03, height(s1) + EAVE - 0.03, height(s0) + EAVE + 0.025, height(s1) + EAVE + 0.025, BEAM);
    }
    for (let i = 0; i <= n; i++) { const s = Math.min(to - 0.03, Math.max(from + 0.03, from + i / 2)); bar(f, s - 0.02, s + 0.02, -half, half, deck(s) + EAVE - 0.02, deck(s) + EAVE - 0.02, deck(s) + EAVE + 0.02, deck(s) + EAVE + 0.02, BEAM); }
    // Střecha: dvě roviny s podbitím.
    const [low, top] = [EAVE - 0.03, EAVE - 0.03 + rise];
    for (let i = 0; i < to - from; i++) {
      const [p, q] = [i === 0 ? s0 : from + i, i === to - from - 1 ? s1 : from + i + 1];
      const [hp, hq] = [height(p), height(q)];
      const c = tone(shingle, 0.1, p, 8);
      m.quad(at(p, 0, hp + top), at(p, out, hp + low), at(q, out, hq + low), at(q, 0, hq + top), c);
      m.quad(at(p, -out, hp + low), at(p, 0, hp + top), at(q, 0, hq + top), at(q, -out, hq + low), c);
      m.quad(at(q, 0, hq + top - 0.03), at(q, out, hq + low - 0.03), at(p, out, hp + low - 0.03), at(p, 0, hp + top - 0.03), WOOD);
      m.quad(at(q, -out, hq + low - 0.03), at(q, 0, hq + top - 0.03), at(p, 0, hp + top - 0.03), at(p, -out, hp + low - 0.03), WOOD);
      for (const side of [-1, 1]) bar(f, p, q, Math.min(side * out, side * (out - 0.015)), Math.max(side * out, side * (out - 0.015)), hp + low - 0.035, hq + low - 0.035, hp + low + 0.004, hq + low + 0.004, BEAM);
      bar(f, p, q, -0.025, 0.025, hp + top - 0.02, hq + top - 0.02, hp + top + 0.02, hq + top + 0.02, tone(shingle, 0.1, p, 9).multiplyScalar(0.86));
    }
    for (const [s, edge] of [[from + 0.03, s0], [to - 0.03, s1]] as const) {
      const h = deck(s) + EAVE;
      const w = half + 0.03;
      const peak = deck(s) + low + rise - 0.035;
      for (const t of [s - 0.012, s + 0.012]) { m.tri(at(t, -w, h), at(t, w, h), at(t, 0, peak), boards); m.tri(at(t, w, h), at(t, -w, h), at(t, 0, peak), boards); }
      for (const side of [-1, 1]) m.branch(at(edge, side * out, height(edge) + low - 0.012), at(edge, 0, height(edge) + top - 0.012), 0.022, 0.022, BEAM, 4);
    }
    from = to;
  }
}

/** Padací díl: rám se závěsem na začátku, sklopná prkna a řetězy. */
function drawbridge(f: Frame, i: number): void {
  const { rule, deck, m, at, v } = f;
  const half = rule.half - 0.03;
  const frame = deck(i) + 0.85;
  for (const o of [-half - 0.02, half + 0.02]) post(f, i - 0.02, o, deck(i) - 0.25, frame + 0.05, 0.08, BEAM);
  const [x, , z] = at(i - 0.02, 0, 0);
  m.box(x, z, 0.08, half * 2 + 0.16, frame, frame + 0.08, BEAM, f.angle);
  if (v.open) {
    planks(f, i, i + 1, half, 77);
    for (const o of [-half * 0.7, half * 0.7]) bar(f, i, i + 1, o - 0.025, o + 0.025, deck(i) - 0.09, deck(i + 1) - 0.09, deck(i) - 0.034, deck(i + 1) - 0.034, BEAM);
    for (const o of [-half, half]) m.branch(at(i + 0.85, o, deck(i + 0.85)), at(i, o, frame), 0.012, 0.012, IRON);
    return;
  }
  const [px, , pz] = at(i + 0.06, 0, 0);
  for (let n = 0; n < 8; n++) m.box(px, pz, 0.05, half * 2, deck(i) + n / 8, deck(i) + (n + 0.92) / 8, tone(WOOD, 0.3, 77, n), f.angle);
}

// ---------------------------------------------------------------- mostní věže

/** Půlka délky věže; o chlup kratší než dílek, aby se stěny nepřekrývaly s hradbou. */
const DEPTH = 0.495;

interface Tower { c: number; base: number; half: number; opening: number; clear: number; top: number }
function towerFrame(f: Frame, t: BridgeTower): Tower {
  const size = towerSizeOf(f.rule, f.v, t.high);
  const base = Math.max(f.deck(t.i), f.deck(t.i + 1));
  return { ...size, c: t.i + 0.5, base, top: base + size.top };
}
/** Kvádr v souřadnicích mostu: s po délce, o napříč. */
export function block(f: Frame, s: number, o: number, ls: number, lo: number, y0: number, y1: number, c: THREE.Color, turn = 0): void {
  const [x, , z] = f.at(s, o, 0);
  f.m.box(x, z, ls, lo, y0, y1, c, f.angle + turn);
}

/** Jak daleko od středu věže stojí vrata, na každém konci jedna. */
const GATE = 0.4;
/** Vrata na obou koncích průjezdu; otevřená křídla stojí podél jeho stěn a míří dovnitř. */
function leaves(f: Frame, t: BridgeTower, { c, base, opening, clear }: Tower): void {
  const count = opening > 0.2 ? 2 : 1;
  const wide = (opening * 2) / count;
  for (const end of [-1, 1]) for (let n = 0; n < count; n++) {
    const s = c + end * GATE;
    // Jednokřídlá vrata mají na každém konci závěsy na jiné straně, aby se otevřená nepřekrývala.
    const side = (n === 0 ? -1 : 1) * (count === 1 ? end : 1);
    for (let j = 0; j < 3; j++) {
      const u = ((j + 0.5) / 3) * wide;
      const color = tone(WOOD, 0.3, t.i, n, j, end);
      if (t.open) block(f, s - end * u, side * (opening - 0.025), wide / 3 - 0.008, 0.035, base + 0.015, base + clear - 0.02, color);
      else block(f, s, side * (opening - u), 0.035, wide / 3 - 0.008, base + 0.015, base + clear - 0.02, color);
    }
    for (const h of [0.2, 0.62]) {
      const y = base + clear * h;
      if (t.open) block(f, s - end * wide / 2, side * (opening - 0.025), wide * 0.94, 0.05, y, y + 0.035, IRON);
      else block(f, s, side * (opening - wide / 2), 0.05, wide * 0.94, y, y + 0.035, IRON);
    }
  }
}

/** Čtyřboká střecha; ridge je půlka délky hřebene napříč mostem. */
function hipped(f: Frame, c: number, ls: number, lo: number, eave: number, ridge: number, top: number, color: THREE.Color): void {
  const { m, at } = f;
  const [a, b] = [at(c, -ridge, top), at(c, ridge, top)];
  m.quad(a, b, at(c + ls, lo, eave), at(c + ls, -lo, eave), color);
  m.quad(b, a, at(c - ls, -lo, eave), at(c - ls, lo, eave), paint(color.clone().multiplyScalar(0.93), surfaceOf(color)));
  m.tri(b, at(c - ls, lo, eave), at(c + ls, lo, eave), paint(color.clone().multiplyScalar(0.88), surfaceOf(color)));
  m.tri(a, at(c + ls, -lo, eave), at(c - ls, -lo, eave), paint(color.clone().multiplyScalar(0.88), surfaceOf(color)));
  m.quad(at(c - ls, lo, eave), at(c - ls, -lo, eave), at(c + ls, -lo, eave), at(c + ls, lo, eave), BEAM);
}

/** Kamenná věž s klenutým průjezdem. U velkého mostu má nárožní věžičky a zdobnější patro. */
function stoneTower(f: Frame, t: BridgeTower): void {
  const { rule, v, at, m } = f;
  const base = paint(new THREE.Color(rule.color), surfaceFor(rule.material));
  const grand = rule.tiles === 3;
  const z = towerFrame(f, t);
  const { c, half, opening } = z;
  const road = tierHalf(rule, v, 0);
  const lintel = z.base + z.clear + 0.17;
  const low = Math.min(f.deck(t.i), f.deck(t.i + 1)) - 0.06;
  const course = 0.2;
  const stack = (o: number, lo: number, ls: number, y0: number, y1: number): void => {
    for (let n = Math.floor(y0 / course); n * course < y1; n++) block(f, c, o, ls, lo, Math.max(y0, n * course), Math.min(y1, (n + 1) * course), tone(base, 0.2, t.i, o, n));
  };
  // Přesah přes okraj mostu nesou krakorce.
  if (half > road + 0.02) for (const side of [-1, 1]) for (let j = 0; j < 3; j++) {
    const out = road + (half - road) * (1 - j / 3);
    block(f, c, side * (out + road - 0.08) / 2, DEPTH * 2 - 0.06 * (j + 1), out - road + 0.08, low - 0.09 * (j + 1), low - 0.09 * j, tone(base, 0.16, side, j));
  }
  for (const side of [-1, 1]) stack(side * (half + opening) / 2, half - opening, DEPTH * 2, low, lintel);
  // Oblouk je stejný jako pod mostem, jen otočený napříč.
  arch({ ...f, at: (s, o, h) => at(c - o, s, h) }, -opening, opening, DEPTH, () => lintel, lintel - z.base, base, 900 + t.i);
  stack(0, half * 2, DEPTH * 2, lintel, z.top);
  const ledge = paint(base.clone().multiplyScalar(1.09), surfaceOf(base));
  block(f, c, 0, DEPTH * 2 + 0.05, half * 2 + 0.05, lintel, lintel + 0.05, ledge);
  leaves(f, t, z);
  // Okna v patrech nad průjezdem, u velkého mostu po dvou.
  for (let y = lintel + 0.2; y + 0.34 < z.top; y += 0.62) for (const side of [-1, 1]) for (const o of grand && half > 0.4 ? [-half * 0.42, half * 0.42] : [0]) {
    block(f, c + side * DEPTH, o, 0.02, 0.17, y - 0.03, y + 0.31, ledge);
    block(f, c + side * DEPTH, o, 0.03, 0.1, y, y + 0.27, GLOOM);
  }
  block(f, c, 0, DEPTH * 2 + 0.07, half * 2 + 0.07, z.top, z.top + 0.06, ledge);
  const y = z.top + 0.06;
  const roofed = towerRoof(rule, t);
  const lid = (h: number): void => { const [px, , pz] = at(c - DEPTH * 0.35, -half * 0.35, 0); hatch(m, px, pz, h, Math.min(0.2, half * 0.55), f.angle); };
  if (grand) {
    // Nárožní věžičky se špičkou a mezi nimi vysoká střecha.
    const r = Math.min(0.13, half * 0.22);
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const [px, , pz] = at(c + a * (DEPTH - r * 0.7), b * (half - r * 0.7), 0);
      m.prism(px, pz, 8, r * 0.5, r, y - 0.3, y - 0.12, () => base);
      m.prism(px, pz, 8, r, r, y - 0.12, y + 0.24, (i) => tone(base, 0.14, a, b, i));
      if (roofed) m.prism(px, pz, 8, r * 1.2, 0, y + 0.24, y + 0.24 + r * 3.6, () => SLATE);
      else for (let q = 0; q < 4; q++) { const g = f.angle + (q * Math.PI) / 2; m.box(px + Math.cos(g) * r * 0.75, pz + Math.sin(g) * r * 0.75, r * 0.4, r * 0.7, y + 0.24, y + 0.32, tone(base, 0.16, a, b, q), g); }
    }
    if (!roofed) { merlons(f, c, half, y, base); lid(y); return; }
    const rise = t.high ? 0.85 : 0.5;
    hipped(f, c, DEPTH - 0.1, half - 0.1, y, Math.max(0, half - DEPTH) * 0.8 + 0.08, y + rise * Math.min(1, half * 1.6), SLATE);
  } else {
    merlons(f, c, half, y, base);
    if (!roofed) lid(y);
    if (roofed) hipped(f, c, DEPTH - 0.1, half - 0.1, y + 0.02, 0.06, y + 0.62, TILE);
  }
}

function merlons(f: Frame, c: number, half: number, y: number, base: THREE.Color): void {
  const around = (length: number, put: (u: number, size: number) => void): void => { const n = Math.max(3, Math.round(length / 0.16) | 1); for (let i = 0; i < n; i += 2) put(-length / 2 + ((i + 0.5) * length) / n, length / n); };
  for (const side of [-1, 1]) {
    block(f, c + side * (DEPTH - 0.035), 0, 0.066, half * 2 - 0.004, y, y + SILL, base);
    block(f, c, side * (half - 0.035), DEPTH * 2 - 0.144, 0.066, y, y + SILL, base);
    around(half * 2, (u, size) => block(f, c + side * (DEPTH - 0.035), u, 0.07, size, y, y + TOOTH, tone(base, 0.2, u, side)));
    around(DEPTH * 2 - 0.14, (u, size) => block(f, c + u, side * (half - 0.035), size, 0.07, y, y + TOOTH, tone(base, 0.2, side, u)));
  }
}

/** Dřevěná věž: na lávce lehký rám se stříškou, na mostě pro povozy roubené patro nad průjezdem. */
function timberTower(f: Frame, t: BridgeTower): void {
  const { rule, v, at, m } = f;
  const cart = rule.half > 0.3;
  const z = towerFrame(f, t);
  const { c, half, opening } = z;
  const road = tierHalf(rule, v, 0);
  const thick = cart ? 0.1 : 0.065;
  const wood = paint(new THREE.Color(rule.color), Surface.Wood);
  const low = Math.min(f.deck(t.i), f.deck(t.i + 1));
  const post = half - thick / 2;
  const end = DEPTH - thick / 2;
  const floor = z.base + z.clear;
  // Uzavřené patro; nad ním může být otevřená hlídka se zábradlím, na nezastřešené věži je vždycky.
  const roofed = towerRoof(rule, t);
  const lookout = t.high > 0 || !roofed;
  const walls = t.high ? floor + (z.top - floor) * 0.55 : z.top - (cart ? 0 : 0.16);
  const posts = roofed ? z.top : walls + 0.28;
  // Trámy pod mostovkou nesou stojky vedle ní.
  for (const s of [-end, end]) {
    block(f, c + s, 0, thick, half * 2 + 0.06, low - 0.035 - thick * 1.6, low - 0.036, BEAM);
    for (const side of [-1, 1]) {
      block(f, c + s, side * post, thick, thick, low - 0.04, posts, tone(BEAM, 0.24, t.i, s, side));
      m.branch(at(c + s, side * (road - 0.06), low - 0.5), at(c + s, side * post, low - 0.06), 0.022, 0.022, BEAM);
      m.branch(at(c + s, side * post, floor - 0.24), at(c + s, side * (post - 0.2 * half * 2), floor), 0.022, 0.022, BEAM);
    }
    block(f, c + s, 0, thick, half * 2 + 0.04, floor, floor + 0.07, BEAM);
  }
  // Zesílená podpora: silné kůly pod nohama věže, svázané kleštinami a kříži.
  const feet = [-end, end].map((s) => Math.min(f.low(c + s), f.low(c)));
  const strong = thick * 1.5;
  [-end, end].forEach((s, n) => {
    const g = feet[n]!;
    const under = low - 0.035 - thick * 1.6;
    if (g > under - 0.1) return;
    for (const side of [-1, 1]) block(f, c + s, side * post, strong, strong, g - 0.15, under, tone(BEAM, 0.24, t.i, s, side, 3));
    if (under - g < 0.4) return;
    block(f, c + s, 0, thick, half * 2 + 0.05, g + 0.1, g + 0.1 + thick, tone(BEAM, 0.2, t.i, s));
    for (const side of [-1, 1]) m.branch(at(c + s, -post * side, g + 0.14), at(c + s, post * side, under - 0.04), 0.03, 0.03, BEAM);
  });
  const deep = Math.max(...feet);
  if (low - deep > 0.6) for (const side of [-1, 1]) for (const s of [-1, 1]) m.branch(at(c - s * end, side * post, deep + 0.12), at(c + s * end, side * post, low - 0.25), 0.028, 0.028, BEAM);
  // Boční stěny průjezdu, aby se brána nedala obejít.
  const planked = (y0: number, y1: number, ends: boolean): void => {
    const n = Math.max(1, Math.round((y1 - y0) / 0.115));
    for (let i = 0; i < n; i++) {
      const [a, b] = [y0 + ((y1 - y0) * i) / n, y0 + ((y1 - y0) * (i + 0.92)) / n];
      for (const side of [-1, 1]) {
        block(f, c, side * post, DEPTH * 2 - thick, 0.035, a, b, tone(wood, 0.3, t.i, i, side));
        if (ends) block(f, c + side * end, 0, 0.035, half * 2 - thick, a, b, tone(wood, 0.3, t.i, i, side, 2));
      }
    }
  };
  planked(z.base + 0.01, floor, false);
  for (const s of [-GATE, GATE]) for (const side of [-1, 1]) if (post - opening > 0.04) block(f, c + s, side * (post + opening) / 2, 0.05, post - opening, z.base + 0.01, floor, tone(wood, 0.2, side, 7));
  leaves(f, t, z);
  block(f, c, 0, DEPTH * 2, half * 2, floor + 0.05, floor + 0.08, tone(wood, 0.2, t.i));
  planked(floor + 0.08, walls, true);
  if (cart || t.high) for (const side of [-1, 1]) block(f, c + side * (end + 0.012), 0, 0.03, 0.16, (floor + walls) / 2, (floor + walls) / 2 + 0.14, GLOOM);
  if (lookout) {
    block(f, c, 0, DEPTH * 2 + 0.06, half * 2 + 0.06, walls, walls + 0.05, BEAM);
    for (const side of [-1, 1]) for (const h of [0.12, 0.22]) {
      block(f, c, side * post, DEPTH * 2, 0.03, walls + h, walls + h + 0.035, tone(WOOD, 0.2, side, h));
      block(f, c + side * end, 0, 0.03, half * 2, walls + h, walls + h + 0.035, tone(WOOD, 0.2, side, h, 1));
    }
    if (!roofed) { const [px, , pz] = at(c - DEPTH * 0.35, -half * 0.35, 0); hatch(m, px, pz, walls + 0.05, Math.min(0.2, half * 0.55), f.angle); }
  }
  if (roofed) hipped(f, c, DEPTH + 0.05, half + 0.08, z.top, cart ? 0.2 : 0.1, z.top + (cart ? 0.42 : 0.3), SHINGLE);
}

/** Vršek mostu nad bodem, nebo -Infinity mimo něj. Slouží míření myší. */
export function viaductTop(w: World, x: number, z: number): number {
  const v = w.viaductAt(Math.floor(x), Math.floor(z));
  if (!v) return -Infinity;
  const rule = w.spanRule(v);
  const s = v.dir === 0 ? x - v.x : z - v.y;
  const o = (v.dir === 0 ? z - v.y : x - v.x) - rule.tiles / 2;
  const deck = v.ha + ((v.hb - v.ha) * s) / v.len;
  const tower = towerAt(v, Math.floor(x), Math.floor(z));
  if (tower) { const size = towerSizeOf(rule, v, tower.high); return Math.abs(o) <= size.half ? deck + size.top : -Infinity; }
  const [tx, tz] = [Math.floor(x), Math.floor(z)];
  const wall = w.structureAt(tx, tz);
  if (wall?.type === 'house') return unitBase(w, tx, tz) + (wall.ruined ? ruinTop(w.rules, wall.house!) : houseHeight(w, wall) + 0.3);
  if (Math.abs(o) > tierHalf(rule, v, 0)) return -Infinity;
  if (wall) {
    const k = w.rules.walls[wall.kind]!;
    const across = v.dir === 0 ? z - tz : x - tx;
    return Math.abs(across - 0.5) <= k.widths[wall.thick]! / 2 ? crestMiddle(w, tx, tz) + riseOf(k, wall.high) : deck;
  }
  if (Math.floor(s) === v.draw && !v.open) return s - v.draw < 0.12 ? deck + 1 : -Infinity;
  return deck;
}
