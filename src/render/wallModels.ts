import * as THREE from 'three';
import { DIRS, DX, LEVEL_H, SUB } from '../sim/constants';
import type { WallRule } from '../sim/rules';
import { type Exit, exitsOf, houseStyle, housesMeet, SIDES, wallMeetsHouse } from '../sim/houses';
import { platform } from './church';
import { bridgeAt, endToward } from '../sim/bridges';
import { PIPE_HEIGHT } from '../sim/water';
import { BATTLEMENT, BIG_R, isRound, levelSide, riseOf, TOWER_R, towerFace, arm, type Arm, armOfStructure, crest, crestMiddle, gateSize, groundDoor, hasWalk, isPassage, isTower, links, towerTop, walkHeight, footprint, hasRoof, isGateSide, isWaterGate, WATER_GATE, WIDE_WATER_GATE, waterGateTop } from '../sim/walls';
import { deckOf, towerBeside } from '../sim/viaducts';
import type { Structure, World } from '../sim/world';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';

/** Procedurální hradby, věže a brány. Vzhled určuje jen druh hradby (walls.json), tvar se odvodí ze sousedů a terénu. */

const DARK = new THREE.Color('#2c241c');
const IRON = new THREE.Color('#4b4f55');
const PLANK = new THREE.Color('#6b4a2e');
const BEAMS = new THREE.Color('#5a3f2b');
/** Výška vrstvy zdiva a jak moc se vrstvy liší odstínem. */
const STYLE: Record<WallRule['style'], { course: number; vary: number }> = {
  wood: { course: 0.125, vary: 0.3 }, stone: { course: 0.2, vary: 0.2 }, brick: { course: 0.1, vary: 0.32 },
};

interface Skin { rule: WallRule; base: THREE.Color; roof: THREE.Color; walk: THREE.Color; course: number; vary: number }
function skin(rule: WallRule): Skin {
  const base = new THREE.Color(rule.color);
  return { rule, base, roof: new THREE.Color(rule.accent), walk: base.clone().lerp(new THREE.Color('#d8cfbd'), rule.style === 'wood' ? 0.18 : 0.35), ...STYLE[rule.style] };
}
/** Dům, který má na čtverci hradby ve směru d plošinu k ochozu. */
function beside(w: World, x: number, y: number, d: number): Exit | undefined {
  if (d % 2 === 1) return undefined;
  const [dx, dy] = DIRS[d]!;
  return w.structureAt(x + dx, y + dy)?.type === 'house' ? exitsOf(w, x + dx, y + dy).find((e) => e.beside && e.d === (d / 2 + 2) % 4) : undefined;
}
const tone = (c: THREE.Color, vary: number, ...seed: number[]): THREE.Color => c.clone().multiplyScalar(1 - vary * 0.55 + vary * hash(...seed));

export function wallModel(m: MeshBuilder, w: World, x: number, y: number, s: Structure): void {
  const k = skin(w.rules.walls[s.kind]!);
  const deck = w.viaductAt(x, y);
  const low = deck ? Math.min(deckOf(deck, x, y), deckOf(deck, x + 1, y + 1)) - 0.02 : w.lowest(x, y) - 0.15;
  const on = links(w, x, y).map((v, d) => v || towerBeside(w, x, y, d) || wallMeetsHouse(w, x, y, d));
  const passage = isPassage(s);
  // Od středu vede rameno ke každému sousedovi a končí přesně na hraně čtverce, kde ho převezme rameno souseda.
  DIRS.forEach((_, d) => {
    const a = arm(w, x, y, d, on[d]!);
    if (!a) return;
    if (a.thick === 0 && a.rule.style === 'wood') palisade(m, w, x, y, d, a, low, passage ? 0.2 : 0.05);
    else wallArm(m, w, x, y, d, a, low, passage ? (s.size === 0 ? 0.17 : 0.36) : 0);
  });
  if (s.type === 'wall') SIDES.forEach(([dx, dy], i) => {
    const e = beside(w, x, y, i * 2);
    if (!e) return;
    const [hx, hy] = [x + dx, y + dy];
    const more = (side: number): boolean => housesMeet(w, hx, hy, dx === 0 ? side : 0, dy === 0 ? side : 0, 0);
    platform(m, w, x, y, i, k.rule.widths[s.thick]! / 2, houseStyle(w, w.structureAt(hx, hy)!).inset, e.h, [!more(-1), !more(1)], k.base);
  });
  if (isGateSide(s)) hub(m, w, x, y, s, k, low, on);
  else if (passage && isWaterGate(s)) { if (s.at[0] + s.at[1] === 0) waterGate(m, w, x, y, s, k, low); }
  else if (passage) gate(m, w, x, y, s, k, low);
  else if (s.type === 'wall') {
    hub(m, w, x, y, s, k, low, on);
    if (s.culvert) culvert(m, w, x, y, s, on);
  } else tower(m, w, x, y, s, k, low, on);
}

// ---------------------------------------------------------------- zeď

/** Hradba s ochozem i tenká zděná zeď. Vršek sleduje terén; na útesu přejde ve schody. */
function wallArm(m: MeshBuilder, w: World, x: number, y: number, d: number, a: Arm, low: number, from: number): void {
  const k = skin(a.rule);
  const [dx, dy] = DIRS[d]!;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uz = dy / len;
  const cx = x + 0.5;
  const cz = y + 0.5;
  const mid = (SUB - 1) / 2;
  const g = (t: number): number => crest(w, x, y, d, Math.min(0.5, t));
  const more = beyond(w, x, y, d);
  const steep = Math.abs(g(0.5) - g(0)) > LEVEL_H * 1.01;
  const at = (t: number, o: number, h: number): V3 => [cx + ux * t * len - uz * o, h, cz + uz * t * len + ux * o];
  // Úseky odpovídají buňkám vody, takže vidět je přesně ta výška, přes kterou voda přetéká.
  const last = more > 0 ? mid + 1 : mid;
  for (let i = 0; i <= last; i++) {
    const t0 = Math.max(from, i === 0 ? 0 : (i - 0.5) * DX);
    const t1 = i > mid ? 0.5 + more : (i + 0.5) * DX;
    if (t1 <= t0) continue;
    const h0 = (steep ? g(i * DX) : g(t0)) + a.height;
    const h1 = (steep ? g(i * DX) : g(t1)) + a.height;
    for (const o of [-a.half, a.half]) {
      // Vrstvy jsou všude ve stejné výšce, takže navazují i mezi čtverci.
      for (let n = Math.floor(low / k.course); n * k.course < Math.max(h0, h1); n++) {
        const b = n * k.course;
        const t = b + k.course;
        // Cihly a kvádry se po vrstvách střídají na vazbu; trámy běží v celé délce.
        const shift = k.rule.style === 'wood' ? 0 : i + ((n & 1) === 0 ? 0.5 : 0);
        const c = tone(k.base, k.vary, x * 8 + d, y * 8 + shift, n, o);
        const [p0, p1, q0, q1] = [Math.min(b, h0), Math.min(b, h1), Math.min(t, h0), Math.min(t, h1)];
        if (o < 0) m.quad(at(t0, o, p0), at(t0, o, q0), at(t1, o, q1), at(t1, o, p1), c);
        else m.quad(at(t1, o, p1), at(t1, o, q1), at(t0, o, q0), at(t0, o, p0), c);
      }
    }
    m.quad(at(t0, -a.half, h0), at(t0, a.half, h0), at(t1, a.half, h1), at(t1, -a.half, h1), tone(k.walk, 0.14, x * 8 + d, y * 8 + i));
    if (steep || i === last) endCap(m, at, t1, a.half, low, h1, k, 1);
    if (steep) endCap(m, at, t0, a.half, low, h0, k, -1);
  }
  if (steep) return;
  const angle = Math.atan2(uz, ux);
  const top = (dist: number): number => g(dist / len) + a.height;
  if (a.thick === 0) {
    // tenká zeď má jen krycí desku
    for (let i = 0; i < 2; i++) {
      const dist = (Math.max(from, i * 0.25) + (i + 1) * 0.25) / 2 * len;
      const size = ((i + 1) * 0.25 - Math.max(from, i * 0.25)) * len;
      if (size > 0.02) m.box(cx + ux * dist, cz + uz * dist, size, a.half * 2 + 0.05, top(dist) - 0.01, top(dist) + 0.035, tone(k.walk, 0.16, x, y, d, i), angle);
      // Samotné cimbuří u země: na desce stojí aspoň nízké zuby.
      if (size > 0.02 && w.structureAt(x, y)?.high === BATTLEMENT) m.box(cx + ux * dist, cz + uz * dist, size * 0.55, a.half * 2, top(dist), top(dist) + 0.13, tone(k.base, k.vary, x, y, d, i, 5), angle);
    }
    return;
  }
  parapet(m, k, a.half, from * len, (0.5 + more) * len, (dist, o) => [cx + ux * dist - uz * o, top(dist), cz + uz * dist + ux * o], angle, x * 64 + y * 8 + d,
    // proti padacímu mostu zůstane v zábradlí mezera
    [-1, 1].filter((side) => d % 2 === 0 && bridgeAt(w, x, y, (d + side * 2 + 8) % 8, 1)),
    // K hradu, který stojí hned vedle, se z ochozu přechází po celé délce.
    [-1, 1].filter((side) => (d % 2 === 0 && beside(w, x, y, (d + side * 2 + 8) % 8)) || levelSide(w, x, y, d + side * 2, d, 0.3)));
}

/** O kolik se zeď protáhne za hranu čtverce, aby dosáhla až ke zdi domu. */
function beyond(w: World, x: number, y: number, d: number): number {
  if (!wallMeetsHouse(w, x, y, d)) return 0;
  const [dx, dy] = DIRS[d]!;
  return houseStyle(w, w.structureAt(x + dx, y + dy)!).inset + 0.02;
}

function endCap(m: MeshBuilder, at: (t: number, o: number, h: number) => V3, t: number, half: number, low: number, top: number, k: Skin, side: 1 | -1): void {
  const c = tone(k.base, k.vary * 0.6, t, top, side);
  if (side > 0) m.quad(at(t, half, low), at(t, -half, low), at(t, -half, top), at(t, half, top), c);
  else m.quad(at(t, -half, low), at(t, half, low), at(t, half, top), at(t, -half, top), c);
}

/** Cimbuří nebo zábradlí po obou stranách ochozu. */
function parapet(m: MeshBuilder, k: Skin, half: number, from: number, to: number, at: (dist: number, o: number) => V3, angle: number, seed: number, gaps: number[], open: number[]): void {
  if (k.rule.parapet === 'none') return;
  const count = Math.max(1, Math.round((to - from) / 0.25));
  const step = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const dist = from + (i + 0.5) * step;
    for (const side of [-1, 1]) {
      if ((dist < 0.22 && gaps.includes(side)) || open.includes(side)) continue;
      const [px, h, pz] = at(dist, side * (half - 0.03));
      if (k.rule.parapet === 'merlons') m.box(px, pz, step * 0.5, 0.06, h - 0.06, h + 0.12, tone(k.base, k.vary, seed, i, side), angle);
      else {
        m.box(px, pz, 0.03, 0.035, h - 0.04, h + 0.15, tone(k.base, k.vary, seed, i, side), angle);
        m.box(px, pz, step, 0.025, h + 0.1, h + 0.135, tone(k.base, k.vary, seed, i, side, 2), angle);
      }
    }
  }
}

/** Z kůlů se cimbuří udělat nedá, místo něj je nízký plůtek. */
const LOW_STAKES = 0.22;

/** Palisáda: řada zašpičatělých kůlů s příčným trámem. */
function palisade(m: MeshBuilder, w: World, x: number, y: number, d: number, a: Arm, low: number, from: number): void {
  const k = skin(a.rule);
  const [dx, dy] = DIRS[d]!;
  const len = Math.hypot(dx, dy);
  const high = Math.max(a.height, LOW_STAKES);
  const n = d % 2 === 1 ? 7 : 5;
  const angle = Math.atan2(dy, dx);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * 0.5;
    if (t < from - 1e-6) continue;
    stake(m, k, x + 0.5 + dx * t, y + 0.5 + dy * t, low, crest(w, x, y, d, t) + high, a.half * 0.62, x * 8 + d, y * 8 + i);
  }
  const more = beyond(w, x, y, d);
  if (more > 0) stake(m, k, x + 0.5 + dx * (0.5 + more / 2), y + 0.5 + dy * (0.5 + more / 2), low, crest(w, x, y, d, 0.5) + high, a.half * 0.62, x * 8 + d, y * 8 + n);
  const t = (from + 0.5) / 2;
  const h = crest(w, x, y, d, t) + high - 0.17;
  const size = (0.5 - from) * len;
  if (Math.abs(crest(w, x, y, d, 0.5) - crest(w, x, y, d, 0)) < 0.05) m.box(x + 0.5 + dx * t, y + 0.5 + dy * t, size, a.half * 1.5, h, h + 0.05, tone(PLANK, 0.2, x, y, d), angle);
}

function stake(m: MeshBuilder, k: Skin, px: number, pz: number, low: number, top: number, r: number, a: number, b: number): void {
  const c = tone(k.base, k.vary, a, b);
  const tip = top + 0.05 * (hash(a, b, 1) - 0.3);
  m.prism(px, pz, 6, r, r, low, tip - 0.1, () => c, hash(a, b, 2), false);
  m.prism(px, pz, 6, r, 0, tip - 0.1, tip + 0.05, () => c.clone().multiplyScalar(1.12), hash(a, b, 2));
}

/** Rohy, konce a křížení spojí pilíř; rovný průběh ho nepotřebuje. */
function hub(m: MeshBuilder, w: World, x: number, y: number, s: Structure, k: Skin, low: number, on: boolean[]): void {
  const count = on.filter(Boolean).length;
  const top = crestMiddle(w, x, y) + riseOf(k.rule, s.high);
  const a = armOfStructure(w, s, on.some((v, d) => v && d % 2 === 1));
  if (s.thick === 0 && k.rule.style === 'wood') {
    if (count !== 2 || !on.some((v, d) => d < 4 && v && on[d + 4])) stake(m, k, x + 0.5, y + 0.5, low, Math.max(top, top - riseOf(k.rule, s.high) + LOW_STAKES) + 0.04, a.half * 0.85, x, y);
    return;
  }
  if (count === 2 && on.some((v, d) => d < 4 && v && on[d + 4])) return;
  const r = a.half / Math.cos(Math.PI / 8) + 0.02;
  courses(m, k, x + 0.5, y + 0.5, 8, r, low, top + 0.025, Math.PI / 8, x * 16 + y);
  if (s.thick === 0 || k.rule.parapet === 'none') return;
  for (let d = 0; d < 8; d++) {
    if (on[d] || bridgeAt(w, x, y, d, 1) || (count > 1 && d % 2 === 1) || levelSide(w, x, y, d)) continue; // směrem k navazující hradbě zůstane průchod
    const [dx, dy] = DIRS[d]!;
    const l = Math.hypot(dx, dy);
    const size = k.rule.parapet === 'merlons' ? 0.12 : 0.15;
    m.box(x + 0.5 + (dx / l) * (a.half - 0.02), y + 0.5 + (dy / l) * (a.half - 0.02), 0.05, a.half * 0.5, top, top + size, tone(k.base, k.vary, x, y, d), Math.atan2(dy, dx));
  }
}

/** Hranol poskládaný z vrstev zdiva. r je vzdálenost rohu od osy. */
function courses(m: MeshBuilder, k: Skin, cx: number, cz: number, n: number, r: number, low: number, top: number, turn: number, seed: number, cap = true): void {
  for (let i = Math.floor(low / k.course); i * k.course < top; i++) {
    const b = Math.max(low, i * k.course);
    const t = Math.min(top, (i + 1) * k.course);
    m.prism(cx, cz, n, r, r, b, t, (side) => tone(k.base, k.vary, seed, side, i), turn, cap && t >= top);
  }
}

/** Oblouk s mříží u paty na obou stranách zdi. */
function culvert(m: MeshBuilder, w: World, x: number, y: number, s: Structure, on: boolean[]): void {
  // Osa propustku je kolmá na zeď; u šikmé zdi na její skutečný směr.
  const d = Math.max(0, on.findIndex(Boolean));
  const [dx, dy] = DIRS[d]!;
  const l = Math.hypot(dx, dy);
  const nx = -dy / l;
  const nz = dx / l;
  const { half } = armOfStructure(w, s, d % 2 === 1);
  const angle = Math.atan2(nz, nx);
  for (const side of [-1, 1]) {
    const o = side * (half + (on.filter(Boolean).length === 2 ? 0 : 0.03));
    const px = x + 0.5 + nx * o;
    const pz = y + 0.5 + nz * o;
    const g = w.ground(x + 0.5 + nx * side * (half + 0.03), y + 0.5 + nz * side * (half + 0.03));
    m.box(px, pz, 0.03, 0.26, g - 0.05, g + PIPE_HEIGHT + 0.07, tone(new THREE.Color('#8f8a80'), 0.15, x, y, side), angle);
    m.box(px, pz, 0.05, 0.18, g - 0.05, g + PIPE_HEIGHT + 0.02, DARK, angle);
    for (const b of [-0.055, 0, 0.055]) m.box(px - nz * b, pz + nx * b, 0.075, 0.014, g - 0.05, g + PIPE_HEIGHT + 0.02, IRON, angle);
  }
}

// ---------------------------------------------------------------- brány

function gate(m: MeshBuilder, w: World, x: number, y: number, s: Structure, k: Skin, low: number): void {
  const size = gateSize(k.rule, s);
  const base = crestMiddle(w, x, y);
  const top = base + size.top;
  const clear = base + size.clear;
  const turn = s.dir === 0 ? 0 : Math.PI / 2;
  // u podél zdi, v napříč (směr průchodu)
  const bx = (u: number, v: number, su: number, sv: number, y0: number, y1: number, c: THREE.Color, a = 0): void => {
    m.box(x + 0.5 + (s.dir === 0 ? u : -v), y + 0.5 + (s.dir === 0 ? v : u), su, sv, y0, y1, c, turn + a);
  };
  const stack = (u: number, su: number, y0: number, y1: number): void => {
    for (let i = Math.floor(y0 / k.course); i * k.course < y1; i++) bx(u, 0, su, size.depth * 2, Math.max(y0, i * k.course), Math.min(y1, (i + 1) * k.course), tone(k.base, k.vary, x * 32 + y, u, i));
  };
  // Pilíře po stranách, překlad a práh.
  const outer = s.size === 0 ? 0.27 : s.size === 1 ? 0.48 : 0.7;
  for (const side of [-1, 1]) stack(side * (size.opening + outer) / 2, outer - size.opening, low, top);
  stack(0, size.opening * 2, clear, top);
  bx(0, 0, size.opening * 2, size.depth * 2, low, base + 0.012, k.walk);
  for (const side of [-1, 1]) bx(0, side * size.depth, size.opening * 2 + 0.1, 0.05, clear - 0.02, clear + 0.06, k.rule.style === 'wood' ? PLANK : k.walk);

  if (s.size > 0) {
    if (hasRoof(k.rule, s) && s.size === 1) {
      gable(m, (u, v, h) => [x + 0.5 + (s.dir === 0 ? u : -v), h, y + 0.5 + (s.dir === 0 ? v : u)], outer + 0.05, size.depth + 0.07, top + 0.3, top + 0.62, k.roof);
      for (const u of [-1, 1]) for (const v of [-1, 1]) bx(u * (outer - 0.05), v * (size.depth - 0.05), 0.05, 0.05, top, top + 0.32, PLANK);
    }
    for (const side of [-1, 1]) {
      const n = Math.round(outer * 8);
      for (let i = 0; i < n; i++) {
        const u = -outer + ((i + 0.5) / n) * outer * 2;
        if (Math.abs(u) < 0.2 && bridgeAt(w, x, y, s.dir === 0 ? (side > 0 ? 2 : 6) : side > 0 ? 4 : 0, 1)) continue;
        bx(u, side * (size.depth - 0.035), (outer / n) * (k.rule.parapet === 'merlons' ? 1.1 : 2), 0.06, top, top + 0.13, tone(k.base, k.vary, x, y, i, side));
      }
    }
  }

  // Křídla vrat: zavřená stojí v průjezdu, otevřená jsou odklopená k jeho stěnám.
  const leaves = s.size === 0 ? 1 : 2;
  const wide = (size.opening * 2) / leaves;
  const height = clear - 0.02;
  for (let i = 0; i < leaves; i++) {
    const side = leaves === 1 ? -1 : i === 0 ? -1 : 1;
    const hinge = side * (size.opening - 0.02);
    const plank = (t: number, c: THREE.Color, thick: number, y0: number, y1: number, su: number): void => {
      if (s.open) bx(hinge, size.depth - 0.02 + (s.size === 0 ? t : t - wide / 2), thick, su, y0, y1, c);
      else bx(hinge - side * t, s.size === 0 ? 0 : size.depth * 0.45, su, thick, y0, y1, c);
    };
    for (let j = 0; j < 3; j++) plank(((j + 0.5) / 3) * wide, tone(PLANK, 0.28, x, y, i, j), 0.035, base + 0.015, height, wide / 3 - 0.008);
    for (const h of [0.22, 0.75]) plank(wide / 2, IRON, 0.05, base + size.clear * h, base + size.clear * h + 0.035, wide * 0.94);
  }
  if (s.size === 2) {
    // Padací mříž; otevřené bráně vykukuje jen spodek.
    const y0 = s.open ? clear - 0.13 : base + 0.02;
    for (let i = -3; i <= 3; i++) bx(i * 0.094, -size.depth + 0.07, 0.022, 0.022, y0, clear, IRON);
    for (let h = clear - 0.06; h > y0; h -= 0.16) bx(0, -size.depth + 0.07, size.opening * 2, 0.02, h, h + 0.022, IRON);
  }
}

/** Vodní brána: dva pilíře, práh a pár dřevěných vrat s vahadly jako u zdymadla. Nahoře je otevřená. */
function waterGate(m: MeshBuilder, w: World, x: number, y: number, s: Structure, k: Skin, lowHere: number): void {
  const size = gateSize(k.rule, s);
  const top = waterGateTop(w, x, y);
  const wide = s.size !== WATER_GATE;
  const { opening } = size;
  const planks = wide ? 7 : 3;
  // Vrata přes dva čtverce mají střed na hraně mezi nimi.
  const shift = s.size === WIDE_WATER_GATE ? 0.5 : 0;
  const low = Math.min(lowHere, ...footprint('gate', s.size, s.dir).map(([ox, oy]) => w.lowest(x + ox, y + oy)).map((h) => h - 0.15));
  const angle = s.dir === 0 ? 0 : Math.PI / 2;
  const at = (u: number, v: number): [number, number] => [x + 0.5 + (s.dir === 0 ? u + shift : -v), y + 0.5 + (s.dir === 0 ? v : u + shift)];
  const floor = Math.min(...(wide ? [-0.5, 0, 0.5] : [0]).flatMap((u) => [-0.01, 0.01].map((v) => { const [px, pz] = at(u, v); return w.ground(px, pz); })));
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * (opening + 0.1), 0);
    for (let i = Math.floor(low / k.course); i * k.course < top; i++) m.box(px, pz, 0.2, size.depth * 2, Math.max(low, i * k.course), Math.min(top, (i + 1) * k.course), tone(k.base, k.vary, x * 32 + y, side, i), angle);
    m.box(px, pz, 0.23, size.depth * 2 + 0.04, top, top + 0.04, tone(k.walk, 0.14, x, y, side), angle);
  }
  { const [px, pz] = at(0, 0); m.box(px, pz, opening * 2, 0.16, low, floor + 0.012, tone(BEAMS, 0.2, x, y), angle); }
  // Zavřená křídla se opírají do sebe v mírném klínu, otevřená stojí podél pilířů.
  for (const side of [-1, 1]) {
    const lean = s.open ? side * 1.45 : side * (wide ? 0.12 : 0.24);
    const hinge = [side * opening, 0] as const;
    const len = s.open ? opening - 0.03 : opening / Math.cos(lean);
    const du = -side * Math.cos(lean);
    const dv = -Math.sin(Math.abs(lean));
    const turn = angle + Math.atan2(dv, du);
    const part = (t: number, su: number, sv: number, y0: number, y1: number, c: THREE.Color, o = 0): void => { const [px, pz] = at(hinge[0] + du * t + side * dv * o, hinge[1] + dv * t - side * du * o); m.box(px, pz, su, sv, y0, y1, c, turn); };
    for (let i = 0; i < planks; i++) part(((i + 0.5) / planks) * len, len / planks - 0.008, 0.04, floor + 0.01, top - 0.01, tone(PLANK, 0.28, x, y, side, i));
    for (const h of [0.2, 0.8]) part(len / 2, len * 0.96, 0.06, floor + (top - floor) * h, floor + (top - floor) * h + 0.04, IRON);
    if (s.walkway) {
      // Lávka je připevněná ke křídlu a otáčí se s ním; při zavřených vratech navazuje na ochoz.
      const lane = 0.05; // posun k ose zdi, od které klín vrat uhýbá
      const boards = Math.round(len / 0.1);
      for (let i = 0; i < boards; i++) part(((i + 0.5) / boards) * len, len / boards - 0.01, 0.32, top - 0.03, top + 0.004, tone(PLANK, 0.3, x, side, i, 4), lane);
      for (const o of [lane - 0.1, lane + 0.1]) part(len / 2, len, 0.04, top - 0.08, top - 0.03, BEAMS, o);
      for (const o of [lane - 0.145, lane + 0.145]) {
        const posts = wide ? 3 : 2;
        for (let i = 0; i < posts; i++) part(0.03 + ((len - 0.06) * i) / (posts - 1), 0.03, 0.03, top - 0.03, top + 0.2, tone(BEAMS, 0.2, side, i), o);
        part(len / 2, len, 0.028, top + 0.17, top + 0.2, tone(BEAMS, 0.2, side, o), o);
      }
      continue;
    }
    // vahadlo, kterým se křídlo otáčí
    part((len - 0.32) / 2, len + 0.32, 0.055, top + 0.045, top + 0.1, tone(BEAMS, 0.2, side, x));
  }
}

/** Sedlová střecha s hřebenem podél zdi. */
function gable(m: MeshBuilder, at: (u: number, v: number, h: number) => V3, u: number, v: number, eave: number, ridge: number, color: THREE.Color): void {
  const under = PLANK;
  m.quad(at(-u, v, eave), at(u, v, eave), at(u, 0, ridge), at(-u, 0, ridge), color);
  m.quad(at(u, -v, eave), at(-u, -v, eave), at(-u, 0, ridge), at(u, 0, ridge), color.clone().multiplyScalar(0.92));
  m.quad(at(u, v, eave), at(-u, v, eave), at(-u, 0, ridge - 0.03), at(u, 0, ridge - 0.03), under);
  m.quad(at(-u, -v, eave), at(u, -v, eave), at(u, 0, ridge - 0.03), at(-u, 0, ridge - 0.03), under);
  m.tri(at(u - 0.04, v - 0.03, eave), at(u - 0.04, -v + 0.03, eave), at(u - 0.04, 0, ridge - 0.02), under);
  m.tri(at(-u + 0.04, -v + 0.03, eave), at(-u + 0.04, v - 0.03, eave), at(-u + 0.04, 0, ridge - 0.02), under);
}

// ---------------------------------------------------------------- věže

function tower(m: MeshBuilder, w: World, x: number, y: number, s: Structure, k: Skin, low: number, on: boolean[]): void {
  const big = s.type === 'tower' && s.size === 2;
  const top = towerTop(w, x, y);
  const r = big ? BIG_R : TOWER_R;
  const round = isRound(k.rule, s);
  const n = round ? 16 : 4;
  const turn = Math.PI / n;
  const out = r / Math.cos(turn); // roh hranolu, aby stěna byla přesně ve vzdálenosti r
  const cx = big ? x - s.at[0] + 1 : x + 0.5;
  const cz = big ? y - s.at[1] + 1 : y + 0.5;
  const main = s.type === 'gate' || (s.at[0] === 0 && s.at[1] === 0);
  const seed = hash(cx, cz);
  if (main) {
    const bottom = big ? Math.min(...[0, 1].flatMap((i) => [0, 1].map((j) => w.lowest(x + i, y + j)))) - 0.15 : low;
    body(m, k, cx, cz, n, out, turn, bottom, top, s.ruined, hasRoof(k.rule, s), seed);
  }
  if (s.ruined) return;
  // Dveře v úrovni ochozu tam, kde navazuje hradba, po které se dá chodit.
  on.forEach((yes, d) => {
    if (!yes) return;
    const [dx, dy] = DIRS[d]!;
    const o = w.structureAt(x + dx, y + dy);
    if (!o || !hasWalk(o) || isTower(o)) return;
    door(m, x, y, d, towerFace(w, s, d), big && round, walkHeight(w, x + dx, y + dy), k, false);
  });
  for (const d of [0, 2, 4, 6]) {
    const e = endToward(w, x, y, d, 1);
    if (e) door(m, x, y, d, towerFace(w, s, d), big && round, e.h, k, false);
  }
  const g = groundDoor(w, x, y);
  if (g && g.x === x && g.y === y) {
    const [dx, dy] = DIRS[g.d]!;
    const e = endToward(w, x, y, g.d, 0);
    door(m, x, y, g.d, towerFace(w, s, g.d), big && round, e?.h ?? Math.max(w.ground(x + 0.5 + dx * 0.42, y + 0.5 + dy * 0.42), low + 0.15), k, true);
  }
}

function door(m: MeshBuilder, x: number, y: number, d: number, r: number, porch: boolean, h: number, k: Skin, ground: boolean): void {
  const [dx, dy] = DIRS[d]!;
  const l = Math.hypot(dx, dy);
  // Do oblé stěny velké věže se dveře dívají šikmo, proto mají hlubší portál.
  const deep = porch ? 0.2 : 0;
  const px = x + 0.5 + (dx / l) * r;
  const pz = y + 0.5 + (dy / l) * r;
  const angle = Math.atan2(dy, dx);
  const wide = ground ? 0.2 : 0.17;
  const high = ground ? 0.44 : 0.36;
  m.box(px, pz, 0.045 + deep, wide + 0.07, h, h + high + 0.05, k.rule.style === 'wood' ? PLANK : k.walk, angle);
  m.box(px, pz, 0.075 + deep, wide, h, h + high, ground ? tone(PLANK, 0.2, x, y) : DARK, angle);
  if (ground) for (const t of [0.1, 0.3]) m.box(px, pz, 0.09 + deep, wide, h + t, h + t + 0.025, IRON, angle);
}

function body(m: MeshBuilder, k: Skin, cx: number, cz: number, n: number, r: number, turn: number, low: number, top: number, ruined: boolean, roofed: boolean, seed: number): void {
  const flat = r * Math.cos(Math.PI / n);
  m.prism(cx, cz, n, r + 0.05, r + 0.03, low, Math.min(low + 0.3, top), (i) => tone(k.base, k.vary, seed, i).multiplyScalar(0.82), turn);
  courses(m, k, cx, cz, n, r, low, top, turn, seed, ruined); // celou věž uzavře až koruna
  const around = (count: number, f: (t: number, i: number, px: number, pz: number) => unknown, dist: number): void => {
    // Body po obvodu mnohoúhelníku, stejný počet na každé straně.
    for (let side = 0; side < n; side++) {
      const t = turn + ((side + 0.5) / n) * Math.PI * 2;
      const len = 2 * dist * Math.tan(Math.PI / n);
      for (let i = 0; i < count; i++) {
        const o = ((i + 0.5) / count - 0.5) * len;
        f(t, side * count + i, cx + Math.cos(t) * dist - Math.sin(t) * o, cz + Math.sin(t) * dist + Math.cos(t) * o);
      }
    }
  };
  if (ruined) {
    around(n === 4 ? 2 : 1, (t, i, px, pz) => m.box(px, pz, 0.1, n === 4 ? 0.24 : 0.17, top, top + hash(seed, i, 7) * 0.4, tone(new THREE.Color('#6a5b4c'), 0.2, seed, i), t), flat - 0.06);
    return;
  }
  // rozšířená koruna
  m.prism(cx, cz, n, r, r + 0.07, top - 0.22, top - 0.1, () => k.base.clone().multiplyScalar(0.8), turn, false);
  m.prism(cx, cz, n, r + 0.07, r + 0.07, top - 0.1, top, (i) => tone(k.walk, 0.16, seed, i, 40), turn);
  const big = flat > 0.5;
  const per = n === 16 ? 1 : big ? 5 : 2;
  // Malá kulatá věž má zub na každé druhé z šestnácti stěn, ostatní na všech.
  const sparse = n === 16 && !big && k.rule.parapet !== 'rail';
  const wide = ((2 * flat * Math.tan(Math.PI / n)) / per) * (k.rule.parapet === 'rail' ? 1.02 : sparse ? 1.1 : 0.6);
  around(per, (t, i, px, pz) => (!sparse || i % 2 === 0) && m.box(px, pz, 0.07, wide, top, top + 0.15, tone(k.base, k.vary, seed, i, 41), t), flat + 0.03);
  // střílny
  for (let h = low + 1.1; h < top - 0.55; h += 0.9) around(big && n === 4 ? 2 : 1, (t, i, px, pz) => { if (n === 4 || i % (big ? 2 : 4) === 1) m.box(px, pz, 0.014, 0.045, h, h + 0.2, DARK, t); }, flat);
  if (!roofed) return;
  const eave = top + 0.34;
  around(1, (t, i, px, pz) => (n === 4 || i % (big ? 2 : 4) === 1) && m.box(px, pz, 0.05, 0.05, top, eave + 0.05, PLANK, t), flat - 0.03);
  const roof = k.roof;
  m.prism(cx, cz, n, r + 0.14, 0, eave, eave + 0.35 + flat * 0.75, (i) => tone(roof, 0.16, seed, i, 50), turn);
  // spodek střechy
  m.prism(cx, cz, n, 0.01, r + 0.14, eave - 0.004, eave, () => PLANK, turn, false);
}
