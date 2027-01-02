import * as THREE from 'three';
import { DIRS, DX, LEVEL_H, SUB } from '../sim/constants';
import type { WallRule } from '../sim/rules';
import { type Exit, exitsOf, houseStyle, housesMeet, SIDES, wallMeetsHouse } from '../sim/houses';
import { platform } from './church';
import { bridgeAt, endToward } from '../sim/bridges';
import { PIPE_HEIGHT } from '../sim/water';
import { climbKind, climbOf, LANDING } from '../sim/climbs';
import { armsOn, CROSS, crossing, INNER_MID, INNER_OUT, innerSide, laneSide } from '../sim/innerWalk';
import { bankDoor, bankTower, towerGap, wallMeets, type Merlon, merlonOf, hatchSpot, BATTLEMENT, GALLERY_HALF, walkHalf, BIG_R, isRound, levelSide, riseOf, TOWER_R, towerFace, arm, type Arm, armOfStructure, crest, crestMiddle, footMiddle, gateEnds, gateRise, GATE_STEPS, towerFaceAt, gateSize, groundDoor, hasWalk, isPassage, isTower, links, towerTop, walkHeight, footprint, hasRoof, isGateSide, isWaterGate, WATER_GATE, WIDE_WATER_GATE, waterGateTop } from '../sim/walls';
import { deckOf } from '../sim/viaducts';
import type { Structure, World } from '../sim/world';
import { hash, type MeshBuilder, paint, Surface, surfaceOf, type V3, wood } from './meshBuilder';
import { surfaceFor } from './surfaces';
import { hatch, merlon, SILL, TOOTH } from './battlement';

/** Procedurální hradby, věže a brány. Vzhled určuje jen druh hradby (walls.json), tvar se odvodí ze sousedů a terénu. */

const DARK = new THREE.Color('#2c241c');
const IRON = new THREE.Color('#4b4f55');
const PLANK = wood('#6b4a2e');
/** Prkna dřevěného ochozu: světlejší, aby na slunci i ve stínu byla vidět podlaha a střílny. */
const DECKING = wood('#94694a');
const BEAMS = wood('#5a3f2b');
/** Výška vrstvy zdiva a jak moc se vrstvy liší odstínem. */
const STYLE: Record<WallRule['style'], { course: number; vary: number }> = {
  wood: { course: 0.125, vary: 0.3 }, stone: { course: 0.2, vary: 0.2 }, brick: { course: 0.1, vary: 0.32 },
};

interface Skin { rule: WallRule; merlon: Merlon; base: THREE.Color; roof: THREE.Color; walk: THREE.Color; course: number; vary: number }
function skin(rule: WallRule, s?: Structure | null): Skin {
  const base = paint(new THREE.Color(rule.color), surfaceFor(rule.style));
  return { rule, merlon: merlonOf(rule, s), base, roof: paint(new THREE.Color(rule.accent), Surface.Roof), walk: paint(base.clone().lerp(new THREE.Color('#d8cfbd'), rule.style === 'wood' ? 0.18 : 0.35), rule.style === 'wood' ? Surface.Wood : Surface.Plain), ...STYLE[rule.style] };
}
/** Dům, který má na čtverci hradby ve směru d plošinu k ochozu. */
function beside(w: World, x: number, y: number, d: number): Exit | undefined {
  if (d % 2 === 1) return undefined;
  const [dx, dy] = DIRS[d]!;
  return w.structureAt(x + dx, y + dy)?.type === 'house' ? exitsOf(w, x + dx, y + dy).find((e) => e.beside && e.d === (d / 2 + 2) % 4) : undefined;
}
const tone = (c: THREE.Color, vary: number, ...seed: number[]): THREE.Color => paint(c.clone().multiplyScalar(1 - vary * 0.55 + vary * hash(...seed)), surfaceOf(c));

export function wallModel(m: MeshBuilder, w: World, x: number, y: number, s: Structure): void {
  const k = skin(w.rules.walls[s.kind]!, s);
  const deck = w.viaductAt(x, y);
  // Zeď protažená k věži širokého mostu stojí i na terénu pod jeho krajem.
  const low = deck ? Math.min(deckOf(deck, x, y), deckOf(deck, x + 1, y + 1)) - 0.02 : Math.min(w.lowest(x, y), ...DIRS.flatMap(([dx, dy], d) => (bankTower(w, x, y, d) ? [w.lowest(x + dx, y + dy)] : []))) - 0.15;
  const on = links(w, x, y).map((v, d) => v || wallMeets(w, x, y, d));
  const passage = isPassage(s);
  // Od středu vede rameno ke každému sousedovi a končí přesně na hraně čtverce, kde ho převezme rameno souseda.
  DIRS.forEach((_, d) => {
    const a = arm(w, x, y, d, on[d]!);
    if (!a || (s.walkway && passage)) return; // pilíř vodní brány s lávkou zabere celý zbytek čtverce
    if (a.thick === 0 && a.rule.style === 'wood') palisade(m, w, x, y, d, a, low, passage ? 0.2 : 0);
    else wallArm(m, w, x, y, d, a, low, passage ? (s.size === 0 ? 0.17 : 0.36) : 0);
    // Dvířka z ochozu do mostní věže.
    if (bankDoor(w, x, y, d)) door(m, x, y, d, (0.5 + beyond(w, x, y, d) - 0.02) * Math.hypot(...DIRS[d]!), 0, crest(w, x, y, d, 0.5) + a.height, k, false, a.side * INNER_MID);
  });
  if (s.type === 'wall') for (let d = 0; d < 8; d++) gateStairs(m, w, x, y, d, k.rule, s);
  if (s.type === 'wall' && s.inner !== undefined) crossDeck(m, w, x, y, k.rule, s);
  if (s.type === 'wall') SIDES.forEach(([dx, dy], i) => {
    const e = beside(w, x, y, i * 2);
    if (!e) return;
    const [hx, hy] = [x + dx, y + dy];
    const more = (side: number): boolean => housesMeet(w, hx, hy, dx === 0 ? side : 0, dy === 0 ? side : 0, 0);
    platform(m, w, x, y, i, walkHalf(k.rule, s), houseStyle(w, w.structureAt(hx, hy)!).inset, e.h, [!more(-1), !more(1)], k.base);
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

/** Nad vrátky v tenké hradbě vede dřevěný ochoz dál; začíná proto už uprostřed brány, ne až za jejím průchodem. */
const deckFrom = (s: Structure, from: number): number => (s.type === 'gate' && s.gallery ? 0 : from);

/** Dřevěné schody z ochozu na vršek brány, která hradbu převyšuje. */
function gateStairs(m: MeshBuilder, w: World, x: number, y: number, d: number, rule: WallRule, s: Structure): void {
  const up = gateRise(w, x, y, d);
  if (up === 0) return;
  const [dx, dy] = DIRS[d]!;
  const side = innerSide(w, x, y, d);
  const mid = side * (0.06 + INNER_OUT - 0.04) / 2;
  const wide = side ? INNER_OUT - 0.1 : Math.min(0.5, walkHalf(rule, s) * 2 - 0.16);
  const n = Math.max(2, Math.round(up / 0.085));
  const floor = crest(w, x, y, d, 0.5) + riseOf(rule, s.high);
  for (let i = 0; i < n; i++) {
    const t = 0.5 - GATE_STEPS + ((i + 0.5) / n) * GATE_STEPS + 0.01;
    m.box(x + 0.5 + dx * t - dy * mid, y + 0.5 + dy * t + dx * mid, GATE_STEPS / n + 0.012, wide, floor - 0.01, floor + (up * (i + 1)) / n, tone(DECKING, 0.25, x, y, d, i), Math.atan2(dy, dx));
  }
}

/** Hradba s ochozem i tenká zděná zeď. Vršek sleduje terén; na útesu přejde ve schody. */
function wallArm(m: MeshBuilder, w: World, x: number, y: number, d: number, a: Arm, low: number, from: number): void {
  const k = skin(a.rule, w.structureAt(x, y));
  const [dx, dy] = DIRS[d]!;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uz = dy / len;
  const cx = x + 0.5;
  const cz = y + 0.5;
  const mid = (SUB - 1) / 2;
  const g = (t: number): number => crest(w, x, y, d, Math.min(0.5, t));
  const more = beyond(w, x, y, d);
  // Na křížení se přes otevřené rameno přechází, zeď u něj končí u podlahy.
  const open = a.side !== 0 && crossing(w, x, y)?.arms.some((q) => q.d === d && q.open) === true;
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
        if (k.rule.style === 'wood') paint(c, Surface.WoodWall);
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
  const wall = w.structureAt(x, y)?.type === 'wall';
  const deck0 = deckFrom(w.structureAt(x, y)!, from);
  /** Podesta schodiště na straně side (−1, 1) tohohle ramene. */
  const landing = (side: number): boolean => { const e = (d + side * 2 + 8) % 8; return wall && d % 2 === 0 && climbKind(w, x, y, e / 2) !== null && DIRS[d]![0] === climbOf(w, x, y, e / 2).along[0] * climbOf(w, x, y, e / 2).up && DIRS[d]![1] === climbOf(w, x, y, e / 2).along[1] * climbOf(w, x, y, e / 2).up; };
  // S dřevěným ochozem se střílí z něj, u paty zdi střílny nejsou.
  if (a.loops && wall && !a.gallery) for (const side of [-1, 1]) {
    if (d % 2 === 0 && climbKind(w, x, y, ((d + side * 2 + 8) % 8) / 2)) continue;
    const h = g(0.25 / len) + (a.height > 0.8 ? 0.3 : 0.13);
    loophole(m, k, cx + ux * 0.25 - uz * side * a.half, cz + uz * 0.25 + ux * side * a.half, h, a.height > 0.8 && hash(x, y, 17) < 0.4, angle);
  }
  if (a.side !== 0) {
    // Zeď nad podlahou: plná do pasu nebo se střílnami, nahoře krycí deska nebo zuby.
    innerGallery(m, w, x, y, d, a, deck0);
    const end = 0.5 * len + more * len;
    const begin = open ? CROSS : deck0 * len;
    const n = Math.max(1, Math.round((end - begin) / 0.25));
    const step = (end - begin) / n;
    const out = (d - a.side * 2 + 8) % 8;
    for (let i = 0; i < n; i++) {
      const dist = begin + (i + 0.5) * step;
      if ((wall || deck0 < from) && dist < 0.22 && bridgeAt(w, x, y, out, 1)) continue;
      const [px, h, pz] = [cx + ux * dist, top(dist), cz + uz * dist];
      const solid = h + (a.crenel ? 0.17 : BREAST);
      m.box(px, pz, step, a.half * 2, h - 0.01, solid, tone(k.base, k.vary * 0.6, x * 8 + d, y * 8 + i, 7), angle);
      if (a.crenel) merlon(m, k.merlon, { x: px, z: pz, step, share: 0.56, depth: a.half * 2, y: solid, high: 0.15, angle }, tone(k.base, k.vary, x * 8 + d, y * 8 + i, 8));
      else m.box(px, pz, step, a.half * 2 + 0.05, solid, solid + 0.035, tone(k.walk, 0.16, x, y, d, i), angle);
      if (a.loops && step > 0.12) loophole(m, k, px, pz, h + 0.07, false, angle, a.half * 2 + 0.02, a.crenel ? 0.19 : 0.15);
    }
    return;
  }
  const on = links(w, x, y).map((v, e) => v || wallMeets(w, x, y, e));
  /** Kolik osmin otáčky je na téhle straně k dalšímu rameni; 4 = pokračuje rovně, 8 = jiné rameno není. */
  const turn = (side: number): number => { let n = 1; while (n < 8 && !on[(d + side * n + 16) % 8]) n++; return n; };
  if (a.gallery) {
    const back = (d + 4) % 8;
    const free = (e: number): boolean => bridgeAt(w, x, y, e, 1) !== null || beside(w, x, y, e) !== undefined;
    const gap = (side: number, dist: number): boolean => (d % 2 === 0 && ((dist < 0.22 && bridgeAt(w, x, y, (d + side * 2 + 8) % 8, 1) !== null) || beside(w, x, y, (d + side * 2 + 8) % 8) !== undefined)) || (dist > LANDING && landing(side));
    // Na konci zdi podlahu uzavře příčné zábradlí; u podesty schodiště je v něm mezera.
    const stairs = d % 2 === 0 && climbKind(w, x, y, back / 2) ? climbOf(w, x, y, back / 2) : null;
    const across = (o: number): boolean => (d % 2 === 0 && free(back)) || (stairs !== null && Math.abs(o) > LANDING && Math.sign(o) === Math.sign((-uz * stairs.along[0] + ux * stairs.along[1]) * stairs.up));
    gallery(m, wall ? null : deck0 * len, (0.5 + more) * len, (dist, o, up) => [cx + ux * dist - uz * o, top(Math.max(0, dist)) + up, cz + uz * dist + ux * o], a, angle, x * 64 + y * 8 + d, [turn(-1), turn(1)], gap, across);
    return;
  }
  if (a.thick === 0) {
    // tenká zeď má jen krycí desku
    for (let i = 0; i < 2; i++) {
      const dist = (Math.max(from, i * 0.25) + (i + 1) * 0.25) / 2 * len;
      const size = ((i + 1) * 0.25 - Math.max(from, i * 0.25)) * len;
      if (size > 0.02) m.box(cx + ux * dist, cz + uz * dist, size, a.half * 2 + 0.05, top(dist) - 0.01, top(dist) + 0.035, tone(k.walk, 0.16, x, y, d, i), angle);
      // Cimbuří na desce; samotné cimbuří u země má aspoň nízké zuby.
      if (size > 0.02 && (a.crenel || w.structureAt(x, y)?.high === BATTLEMENT)) merlon(m, k.merlon, { x: cx + ux * dist, z: cz + uz * dist, step: size, share: 0.55, depth: a.half * 2, y: top(dist), high: 0.13, angle }, tone(k.base, k.vary, x, y, d, i, 5));
    }
    return;
  }
  // V rohu končí cimbuří tam, kde se potká s cimbuřím sousedního ramene, jinak by zuby stály napříč ochozem. Vnější roh uzavře hub.
  const hubbed = on.filter(Boolean).length !== 2 || !on[(d + 4) % 8];
  const begins = ([-1, 1] as const).map((side) => { const n = turn(side); return !wall ? from * len : n < 4 ? (a.half - 0.03) / Math.tan((n * Math.PI) / 8) : hubbed ? a.half * FACE : 0; }) as [number, number];
  parapet(m, k, a.half, begins, (0.5 + more) * len, (dist, o) => [cx + ux * dist - uz * o, top(dist), cz + uz * dist + ux * o], angle, x * 64 + y * 8 + d,
    // proti padacímu mostu zůstane v zábradlí mezera
    (side, dist) => (dist < 0.22 && d % 2 === 0 && bridgeAt(w, x, y, (d + side * 2 + 8) % 8, 1) !== null) || (dist > LANDING && landing(side)),
    // K hradu, který stojí hned vedle, se z ochozu přechází po celé délce.
    [-1, 1].filter((side) => (d % 2 === 0 && beside(w, x, y, (d + side * 2 + 8) % 8)) || levelSide(w, x, y, d + side * 2, d, 0.3)));
}

/** O kolik se zeď protáhne za hranu čtverce, aby dosáhla až ke zdi domu nebo mostní věže. */
function beyond(w: World, x: number, y: number, d: number): number {
  const span = bankTower(w, x, y, d);
  if (span) return towerGap(w, span, d) + 0.02;
  if (!wallMeetsHouse(w, x, y, d)) return 0;
  const [dx, dy] = DIRS[d]!;
  return houseStyle(w, w.structureAt(x + dx, y + dy)!).inset + 0.02;
}

function endCap(m: MeshBuilder, at: (t: number, o: number, h: number) => V3, t: number, half: number, low: number, top: number, k: Skin, side: 1 | -1): void {
  const c = tone(k.base, k.vary * 0.6, t, top, side);
  if (side > 0) m.quad(at(t, half, low), at(t, -half, low), at(t, -half, top), at(t, half, top), c);
  else m.quad(at(t, -half, low), at(t, half, low), at(t, half, top), at(t, -half, top), c);
}

/** Úzká střílna v kamenném ostění, občas křížová. */
function loophole(m: MeshBuilder, k: Skin, px: number, pz: number, h: number, cross: boolean, angle: number, thick = 0.03, tall = 0.2, frame = k.walk): void {
  const stone = tone(frame, 0.1, px, pz);
  m.box(px, pz, 0.075, thick, h - 0.025, h + tall + 0.025, stone, angle);
  m.box(px, pz, 0.024, thick + 0.006, h, h + tall, DARK, angle);
  if (cross) { m.box(px, pz, 0.12, 0.03, h + 0.09, h + 0.155, stone, angle); m.box(px, pz, 0.088, 0.036, h + 0.11, h + 0.134, DARK, angle); }
}

/** Zábradlí dřevěného ochozu, nebo bednění se střílnami mezi prkny. at(vzdálenost, napříč, výška nad podlahou). */
type OnGallery = (dist: number, o: number, up: number) => V3;
function breastwork(m: MeshBuilder, p: V3, len: number, loops: boolean, angle: number, seed: number): void {
  const [x, h, z] = p;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const b = (u: number, su: number, sv: number, y0: number, y1: number, k: THREE.Color): void => m.box(x + c * u, z + s * u, su, sv, h + y0, h + y1, k, angle);
  b(len / 2 - 0.016, 0.032, 0.036, -0.06, loops ? 0.3 : 0.2, BEAMS);
  b(0, len, 0.034, loops ? 0.285 : 0.18, loops ? 0.31 : 0.205, BEAMS);
  if (!loops) { b(0, len, 0.02, 0.09, 0.11, tone(DECKING, 0.2, seed)); return; }
  // Uprostřed zůstane svislá škvíra, dole i nahoře ji drží prkno.
  b(0, len, 0.022, -0.02, 0.09, tone(DECKING, 0.2, seed, 1));
  for (const side of [-1, 1]) b(side * (len / 4 + 0.008), len / 2 - 0.016, 0.022, 0.09, 0.285, tone(DECKING, 0.24, seed, side + 5));
}
/** Prkna podlahy: nahoře se spárami, pod nimi tmavý podklad, aby spárami neprosvítala zem. */
function deck(face: (p: V3, q: V3, r: V3, s: V3, c: THREE.Color) => void, at: OnGallery, o0: number, o1: number, [p0, p1]: [number, number], [q0, q1]: [number, number], [e0, e1]: [number, number], c: THREE.Color): void {
  face(at(p0, o0, 0.014), at(p1, o1, 0.014), at(q1, o1, 0.014), at(q0, o0, 0.014), c);
  face(at(p0, o0, 0.006), at(p1, o1, 0.006), at(e1, o1, 0.006), at(e0, o0, 0.006), UNDER);
  face(at(e0, o0, -0.016), at(e1, o1, -0.016), at(p1, o1, -0.016), at(p0, o0, -0.016), c);
}
const UNDER = paint(DECKING.clone().multiplyScalar(0.45), surfaceOf(DECKING));
/**
 * Dřevěný ochoz na tenké zdi: jeden pruh od osy k hraně čtverce. V rozích se pruhy sejdou na pokos, podlaha i zábradlí tak navazují bez mezer.
 * from je začátek mimo rohy (u brány), null = začíná v ose zdi; turns jsou úhly k sousedním ramenům po obou stranách.
 */
function gallery(m: MeshBuilder, from: number | null, to: number, at: OnGallery, a: Arm, angle: number, seed: number, turns: [number, number], gap: (side: number, dist: number) => boolean, across: (o: number) => boolean): void {
  const half = GALLERY_HALF;
  const lone = from === null && turns[0] === 8;
  const start = (o: number): number => {
    if (from !== null) return from;
    if (lone) return -half;
    const n = turns[o < 0 ? 0 : 1];
    return Math.min(to, Math.max(-half, n === 4 ? 0 : Math.abs(o) / Math.tan((n * Math.PI) / 8)));
  };
  const [s0, s1, s2] = [start(-half), start(0), start(half)];
  const first = Math.min(s0, s1, s2);
  const n = Math.max(1, Math.round((to - first) / 0.1));
  const face = (p: V3, q: V3, r: V3, s: V3, c: THREE.Color): void => m.quad(p, q, r, s, c);
  for (let i = 0; i < n; i++) {
    const p = first + ((to - first) * i) / n;
    const e = first + ((to - first) * (i + 1)) / n;
    const q = p + (e - p) * 0.95;
    const c = tone(DECKING, 0.3, seed, i);
    const strip = (o0: number, o1: number, b0: number, b1: number): void => {
      if (e <= Math.min(b0, b1) + 1e-6) return;
      const lim = (t: number): [number, number] => [Math.max(t, b0), Math.max(t, b1)];
      deck(face, at, o0, o1, lim(p), lim(q), lim(e), c);
    };
    if (p >= Math.max(s0, s1, s2) - 1e-6) strip(-half, half, p, p);
    else { strip(-half, 0, s0, s1); strip(0, half, s1, s2); }
    if (e > s0) m.quad(at(Math.max(p, s0), -half, -0.016), at(Math.max(p, s0), -half, 0.014), at(e, -half, 0.014), at(e, -half, -0.016), c);
    if (e > s2) m.quad(at(e, half, -0.016), at(e, half, 0.014), at(Math.max(p, s2), half, 0.014), at(Math.max(p, s2), half, -0.016), c);
  }
  if (lone) m.quad(at(-half, half, -0.016), at(-half, half, 0.014), at(-half, -half, 0.014), at(-half, -half, -0.016), DECKING);
  // Trámy prostrčené zdí a šikmé vzpěry opřené o její líc.
  for (let k = 0; 0.125 + k * 0.25 < to; k++) {
    const dist = 0.125 + k * 0.25;
    if (dist < (from ?? 0)) continue;
    const [x, h, z] = at(dist, 0, 0);
    m.box(x, z, 0.036, half * 2 - 0.02, h - 0.06, h - 0.016, BEAMS, angle);
    for (const side of [-1, 1]) if (half - a.half > 0.03) m.branch(at(dist, side * a.half, -0.22), at(dist, side * (half - 0.03), -0.05), 0.016, 0.016, BEAMS, 4);
  }
  const rim = half - 0.02;
  const corner = (dist: number, o: number): void => { const [x, h, z] = at(dist, o, 0); m.box(x, z, 0.036, 0.036, h - 0.06, h + (a.loops ? 0.31 : 0.205), BEAMS, angle); };
  for (const side of [-1, 1]) {
    const begin = lone ? -rim : start(side * rim);
    const count = Math.max(1, Math.round((to - begin) / 0.25));
    const step = (to - begin) / count;
    if (step < 0.05) continue;
    for (let i = 0; i < count; i++) {
      const dist = begin + (i + 0.5) * step;
      if (!gap(side, dist)) breastwork(m, at(dist, side * rim, 0), step, a.loops, angle, seed * 16 + i * 2 + side);
    }
    if (from === null && (lone || (side > 0 && turns[1] !== 4)) && !gap(side, begin + 0.01)) corner(begin, side * rim);
  }
  if (lone) for (const o of [-rim / 2, rim / 2]) if (!across(o * 1.5)) breastwork(m, at(-rim, o, 0), rim, a.loops, angle + Math.PI / 2, seed * 16 + o);
}

/** Jak vysoko nad podlahou končí zeď, za kterou ochoz vede. */
const BREAST = 0.28;
/** Ochoz za zdí: prkna jen na straně a.side, konzoly opřené o zeď a na volném kraji zábradlí. V rozích se pruhy potkají na pokos. */
function innerGallery(m: MeshBuilder, w: World, x: number, y: number, d: number, a: Arm, from: number): void {
  const [dx, dy] = DIRS[d]!;
  const len = Math.hypot(dx, dy);
  const [ux, uz] = [dx / len, dy / len];
  const wall = w.structureAt(x, y)!.type === 'wall';
  const top = (dist: number): number => crest(w, x, y, d, Math.min(0.5, Math.max(0, dist / len))) + a.height;
  const at = (dist: number, o: number, up: number): V3 => [x + 0.5 + ux * dist - uz * o * a.side, top(dist) + up, y + 0.5 + uz * dist + ux * o * a.side];
  const [o0, o1] = [Math.max(0.05, a.half * 0.62), INNER_OUT];
  const end = (0.5 + beyond(w, x, y, d)) * len;
  // Další rameno na straně ochozu určí, pod jakým úhlem se pruhy sejdou; na konci zdi podlaha kousek přesahuje.
  const on = wall ? armsOn(w, x, y) : [];
  let turn = 1;
  while (turn < 8 && !on[(d + a.side * turn + 16) % 8]) turn++;
  const lone = wall && turn === 8;
  const slope = !wall || lone || crossing(w, x, y) ? 0 : 1 / Math.tan((turn * Math.PI) / 8);
  const cross = wall && crossing(w, x, y) !== null;
  const base = cross ? CROSS : wall ? (lone ? -a.half : -Infinity) : Math.max(from * len, isTower(w.structureAt(x, y)!) ? 0.2 : 0);
  const start = (o: number): number => Math.min(end, Math.max(base, o * slope));
  const angle = Math.atan2(uz, ux);
  const first = Math.min(start(o0), start(o1));
  const n = Math.max(1, Math.round((end - first) / 0.1));
  // Pořadí rohů se se stranou ochozu obrací, aby plochy mířily ven.
  const face = (p: V3, q: V3, r: V3, s: V3, c: THREE.Color): void => { if (a.side > 0) m.quad(p, q, r, s, c); else m.quad(s, r, q, p, c); };
  for (let i = 0; i < n; i++) {
    const [p, e] = [first + ((end - first) * i) / n, first + ((end - first) * (i + 1)) / n];
    const q = p + (e - p) * 0.95;
    const [p0, p1] = [Math.max(p, start(o0)), Math.max(p, start(o1))];
    if (e <= Math.min(p0, p1) + 1e-6) continue;
    const [e0, e1] = [Math.max(e, p0), Math.max(e, p1)];
    const c = tone(DECKING, 0.3, x * 64 + y * 8 + d, i);
    deck(face, at, o0, o1, [p0, p1], [Math.max(q, p0), Math.max(q, p1)], [e0, e1], c);
    face(at(e1, o1, -0.016), at(e1, o1, 0.014), at(p1, o1, 0.014), at(p1, o1, -0.016), c);
  }
  // Volný konec podlahy za poslední zdí.
  if (lone) face(at(base, o0, -0.016), at(base, o0, 0.014), at(base, o1, 0.014), at(base, o1, -0.016), DECKING);
  // Konzoly: vodorovný trám ze zdi a šikmá vzpěra pod ním.
  for (let k = 0; 0.125 + k * 0.25 < end; k++) {
    const dist = 0.125 + k * 0.25;
    if (dist < Math.max(from * len, start(o1))) continue;
    const [px, h, pz] = at(dist, (o0 + o1) / 2, 0);
    m.box(px, pz, 0.036, o1 - o0 - 0.01, h - 0.06, h - 0.016, BEAMS, angle);
    m.branch(at(dist, a.half * 0.9, -0.3), at(dist, o1 - 0.04, -0.05), 0.018, 0.018, BEAMS, 4);
  }
  // U věže zábradlí končí sloupkem a krátkým příčným kusem až k její stěně.
  if (!wall && isTower(w.structureAt(x, y)!)) {
    const [px, h, pz] = at(base + 0.018, o1 - 0.05, 0);
    m.box(px, pz, 0.036, 0.1, h - 0.03, h + 0.205, BEAMS, angle);
  }
  // Zábradlí s mezerou proti padacímu mostu a u podesty schodiště.
  const edge = (d + a.side * 2 + 8) % 8;
  const climb = wall && d % 2 === 0 && climbKind(w, x, y, edge / 2) !== null ? climbOf(w, x, y, edge / 2) : null;
  const stairs = climb !== null && climb.along[0] * climb.up === dx && climb.along[1] * climb.up === dy;
  const bridge = (wall || w.structureAt(x, y)!.type === 'gate') && d % 2 === 0 && bridgeAt(w, x, y, edge, 1) !== null;
  const r0 = Math.max(start(o1), bridge ? 0.22 : -Infinity);
  const r1 = stairs ? LANDING : end;
  const count = Math.max(1, Math.round((r1 - r0) / 0.25));
  const step = (r1 - r0) / count;
  if (step > 0.05) for (let i = 0; i < count; i++) breastwork(m, at(r0 + (i + 0.5) * step, o1 - 0.018, 0), step, false, angle, (x * 64 + y * 8 + d) * 16 + i);
  if (lone) breastwork(m, at(base + 0.018, (o0 + o1) / 2, 0), o1 - o0, false, angle + Math.PI / 2, x * 64 + y * 8 + d);
}

/** Společná podlaha na křížení ochozů: vyplní kouty, kterými se prochází, a přejde přes zdi mezi nimi. */
function crossDeck(m: MeshBuilder, w: World, x: number, y: number, rule: WallRule, s: Structure): void {
  const cross = crossing(w, x, y);
  if (!cross) return;
  const mid = crestMiddle(w, x, y) + riseOf(rule, s.high);
  const half = rule.widths[s.thick]! / 2;
  const unit = (d: number): [number, number] => { const [a, b] = DIRS[(d + 16) % 8]!; const l = Math.hypot(a, b); return [a / l, b / l]; };
  cross.sectors.forEach((q, i) => {
    if (!q.floor) return;
    const seed = x * 64 + y * 8 + i;
    // Oba kraje koutu: rameno, kolmice do koutu a na jaké délce se jejich vnější okraje protnou.
    const kink = q.turn < 2 ? CROSS : INNER_OUT / Math.tan((q.turn * Math.PI) / 8);
    const edges = ([[q.a, 1], [q.b, -1]] as const).map(([arm, side]) => {
      const [u, n] = [unit(arm.d), unit(arm.d + side * 2)];
      const h = crest(w, x, y, arm.d, CROSS / Math.hypot(...DIRS[arm.d]!)) + riseOf(rule, s.high);
      const at = (dist: number, o: number): V3 => [x + 0.5 + u[0] * dist + n[0] * o, mid + (h - mid) * Math.min(1, Math.max(0, dist / CROSS)), y + 0.5 + u[1] * dist + n[1] * o];
      return { arm, side, u, n, at };
    });
    const [e, f] = [edges[0]!, edges[1]!];
    const rim: V3[] = [e.at(CROSS, 0), ...(q.turn < 2 ? [] : [e.at(CROSS, INNER_OUT), e.at(kink, INNER_OUT), f.at(CROSS, INNER_OUT)]), f.at(CROSS, 0)];
    const c = tone(DECKING, 0.16, seed);
    const lift = (p: V3, up: number): V3 => [p[0], p[1] + up, p[2]];
    const middle: V3 = [x + 0.5, mid, y + 0.5];
    for (let j = 1; j < rim.length; j++) {
      const [p, r] = [rim[j - 1]!, rim[j]!];
      m.tri(lift(middle, 0.014), lift(r, 0.014), lift(p, 0.014), c);
      m.tri(lift(middle, -0.016), lift(p, -0.016), lift(r, -0.016), c);
      // Tloušťka prken na volném kraji.
      m.quad(lift(r, -0.016), lift(p, -0.016), lift(p, 0.014), lift(r, 0.014), c);
    }
    for (const { arm, side, u, n, at } of q.turn < 2 ? [] : edges) {
      // Volný kraj podél ramene; proti padacímu mostu zůstane mezera.
      const out = (arm.d + side * 2 + 8) % 8;
      const from = Math.max(kink, out % 2 === 0 && bridgeAt(w, x, y, out, 1) ? 0.22 : -Infinity);
      if (CROSS - from > 0.05) breastwork(m, at((from + CROSS) / 2, INNER_OUT - 0.018), CROSS - from, false, Math.atan2(u[1], u[0]), seed * 4 + side);
      // Kde ochoz za ramenem na téhle straně nepokračuje, podlaha končí příčným zábradlím.
      if (arm.side !== side) breastwork(m, at(CROSS - 0.018, (half + INNER_OUT) / 2), INNER_OUT - half, false, Math.atan2(n[1], n[0]), seed * 4 + side + 2);
      m.branch(lift(at(0.2, half * 0.9), -0.3), lift(at(0.3, INNER_OUT - 0.05), -0.04), 0.018, 0.018, BEAMS, 4);
    }
  });
}

/** Cimbuří nebo zábradlí po obou stranách ochozu. */
/** Půlka stěny osmibokého pilíře v poměru k jeho poloměru. */
const FACE = Math.tan(Math.PI / 8);
function parapet(m: MeshBuilder, k: Skin, half: number, begins: [number, number], to: number, at: (dist: number, o: number) => V3, angle: number, seed: number, gap: (side: number, dist: number) => boolean, open: number[]): void {
  if (k.rule.parapet === 'none') return;
  for (const side of [-1, 1]) {
    const from = begins[side < 0 ? 0 : 1];
    if (open.includes(side) || to - from < 0.05) continue;
    const count = Math.max(1, Math.round((to - from) / 0.25));
    const step = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const dist = from + (i + 0.5) * step;
      if (gap(side, dist)) continue;
      const [px, h, pz] = at(dist, side * (half - 0.03));
      if (k.rule.parapet === 'merlons') {
        const color = tone(k.base, k.vary, seed, i, side);
        m.box(px, pz, step, 0.06, h - 0.06, h + SILL, color, angle);
        merlon(m, k.merlon, { x: px, z: pz, step, depth: 0.06, y: h + SILL, high: TOOTH - SILL, angle }, color);
      }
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
  // Nad ochozem kůly pokračují a kryjí ho; proti padacímu mostu končí u podlahy.
  const cover = a.side === 0 ? 0 : BREAST;
  const open = a.side !== 0 && crossing(w, x, y)?.arms.some((q) => q.d === d && q.open) === true;
  const door = a.side !== 0 && d % 2 === 0 && bridgeAt(w, x, y, (d - a.side * 2 + 8) % 8, 1) !== null;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) * 0.5;
    if (t < from - 1e-6) continue;
    stake(m, k, x + 0.5 + dx * t, y + 0.5 + dy * t, low, crest(w, x, y, d, t) + high + ((door && t * len < 0.2) || (open && t * len < CROSS) ? -0.07 : cover), a.half * 0.62, x * 8 + d, y * 8 + i);
  }
  const more = beyond(w, x, y, d);
  for (let i = 0, q = more > 0 ? Math.max(1, Math.round((more * len) / 0.12)) : 0; i < q; i++) {
    const t = 0.5 + (more * (i + 0.5)) / q;
    stake(m, k, x + 0.5 + dx * t, y + 0.5 + dy * t, low, crest(w, x, y, d, 0.5) + high, a.half * 0.62, x * 8 + d, y * 8 + n + i);
  }
  if (a.side !== 0) {
    innerGallery(m, w, x, y, d, a, deckFrom(w.structureAt(x, y)!, from));
    if (deckFrom(w.structureAt(x, y)!, from) < from) for (let i = 0, q = Math.round(from / 0.1); i < q; i++) stake(m, k, x + 0.5 + dx * (i + 0.5) * 0.1, y + 0.5 + dy * (i + 0.5) * 0.1, crestMiddle(w, x, y) + high - 0.03, crestMiddle(w, x, y) + high + (door ? -0.07 : BREAST), a.half * 0.62, x * 8 + d, y * 8 + i + 20);
    if (a.loops && !door && !open) for (const t of [0.15, 0.35]) if (t > from) loophole(m, k, x + 0.5 + dx * t, y + 0.5 + dy * t, crest(w, x, y, d, t) + high + 0.07, false, angle, a.half * 1.5, 0.13, DECKING);
  }
  if (open) from = CROSS / len; else if (a.side !== 0 && !door && from < 0.1) from = 0;
  const t = (from + 0.5) / 2;
  const h = crest(w, x, y, d, t) + high + (door ? -0.17 : cover - (cover > 0 ? 0.09 : 0.17));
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
    if (count !== 2 || !on.some((v, d) => d < 4 && v && on[d + 4])) stake(m, k, x + 0.5, y + 0.5, low, Math.max(top, top - riseOf(k.rule, s.high) + LOW_STAKES) + 0.04 + (s.inner === undefined ? 0 : crossing(w, x, y) ? -0.12 : [0, 2, 4, 6].some((d) => bridgeAt(w, x, y, d, 1)) ? 0 : BREAST), a.half * 0.85, x, y);
    return;
  }
  if (count === 2 && on.some((v, d) => d < 4 && v && on[d + 4])) return;
  const r = a.half / Math.cos(Math.PI / 8) + 0.02;
  courses(m, k, x + 0.5, y + 0.5, 8, r, low, top + (s.inner !== undefined ? (crossing(w, x, y) || [0, 2, 4, 6].some((d) => bridgeAt(w, x, y, d, 1)) ? -0.01 : BREAST + 0.035) : s.gallery ? -0.02 : s.thick === 0 ? 0.025 : 0.008), Math.PI / 8, x * 16 + y);
  if (s.crenel && !crossing(w, x, y)) {
    // Sloupek na rohu má vršek podle tvaru zubů: rovný, odstupněný, nebo oblý.
    const high = s.inner === undefined ? 0.17 : BREAST + 0.09;
    const line: [number, number][] = k.merlon === 'goticke' ? [[0.8, 1], [0.8, 1]] : k.merlon === 'islamske' ? [[0.95, 0.4], [0.95, 0.4], [0.7, 0.72], [0.7, 0.72], [0.4, 1.08], [0.4, 1.08]] : [[0.95, 0.45], [0.95, 0.45], [0.82, 0.78], [0.52, 1.02], [0.02, 1.1]];
    let y0 = top;
    for (let i = 1; i < line.length; i++) { const y1 = top + high * line[i]![1]; if (y1 > y0 + 1e-6) m.prism(x + 0.5, y + 0.5, 8, r * line[i - 1]![0], r * line[i]![0], y0, y1, (side) => tone(k.base, k.vary, x, y, side), Math.PI / 8); y0 = y1; }
  }
  if (s.inner !== undefined) {
    // Samotný sloupek bez sousedů: malá plošina na té straně, kterou má zvolenou.
    if (count === 0) { const [dx, dy] = DIRS[s.inner]!; m.box(x + 0.5 + dx * 0.22, y + 0.5 + dy * 0.22, 0.26, 0.26, top - 0.016, top + 0.014, DECKING); }
    return;
  }
  if (s.gallery) {
    // Samotný sloupek bez sousedů; jinak podlahu i zábradlí v rohu složí ramena.
    if (count > 0) return;
    const half = GALLERY_HALF;
    m.box(x + 0.5, y + 0.5, half * 2, half * 2, top - 0.014, top + 0.018, tone(DECKING, 0.2, x, y));
    for (const d of [0, 2, 4, 6]) {
      if (bridgeAt(w, x, y, d, 1) || beside(w, x, y, d)) continue;
      const [dx, dy] = DIRS[d]!;
      const stairs = climbKind(w, x, y, d / 2) ? climbOf(w, x, y, d / 2) : null;
      for (const t of [1, -1]) {
        // Kus u podesty schodiště zůstane volný.
        const len = stairs && stairs.up === t ? LANDING : half;
        const u = (t * len) / 2;
        breastwork(m, [x + 0.5 + dx * (half - 0.02) - dy * u, top, y + 0.5 + dy * (half - 0.02) + dx * u], len, a.loops, Math.atan2(dx, -dy), x * 32 + y * 4 + d + t);
      }
    }
    return;
  }
  if (s.thick === 0 || k.rule.parapet === 'none') return;
  for (let d = 0; d < 8; d++) {
    if (on[d] || on[(d + 1) % 8] || on[(d + 7) % 8] || bridgeAt(w, x, y, d, 1) || levelSide(w, x, y, d)) continue; // stěny vedle ramene jsou schované v něm a cimbuří tam vede podél zdi
    const [dx, dy] = DIRS[d]!;
    const l = Math.hypot(dx, dy);
    const [px, pz, angle, color] = [x + 0.5 + (dx / l) * (a.half - 0.02), y + 0.5 + (dy / l) * (a.half - 0.02), Math.atan2(dy, dx), tone(k.base, k.vary, x, y, d)];
    if (k.rule.parapet !== 'merlons') { m.box(px, pz, 0.05, a.half * 0.5, top, top + 0.15, color, angle); continue; }
    m.box(px, pz, 0.05, a.half * 0.8, top, top + SILL, color, angle);
    merlon(m, k.merlon, { x: px, z: pz, step: a.half * 0.8, depth: 0.05, y: top + SILL, high: TOOTH - SILL, angle: angle + Math.PI / 2, share: 0.62 }, color);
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
  const base = footMiddle(w, x, y);
  // V zarovnané hradbě dosáhne brána stejně vysoko jako ona, průchod zůstane u země.
  const top = crestMiddle(w, x, y) + size.top;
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
        const color = tone(k.base, k.vary, x, y, i, side);
        const v = side * (size.depth - 0.035);
        bx(u, v, (outer / n) * 2, 0.06, top, top + (k.rule.parapet === 'merlons' ? SILL : 0.13), color);
        if (k.rule.parapet !== 'merlons') continue;
        merlon(m, k.merlon, { x: x + 0.5 + (s.dir === 0 ? u : -v), z: y + 0.5 + (s.dir === 0 ? v : u), step: (outer * 2) / n, depth: 0.06, y: top + SILL, high: TOOTH - SILL, angle: turn, share: 0.55 }, color);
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
  // Na které straně osy vede ochoz za zdí; lávka na něj navazuje rovně.
  const lane = s.walkway ? laneSide(w, x, y, s.dir === 0 ? 0 : 2) : 0;
  // Vrata přes dva čtverce mají střed na hraně mezi nimi.
  const shift = s.size === WIDE_WATER_GATE ? 0.5 : 0;
  const low = Math.min(lowHere, ...footprint('gate', s.size, s.dir).map(([ox, oy]) => w.lowest(x + ox, y + oy)).map((h) => h - 0.15));
  const angle = s.dir === 0 ? 0 : Math.PI / 2;
  const at = (u: number, v: number): [number, number] => [x + 0.5 + (s.dir === 0 ? u + shift : -v), y + 0.5 + (s.dir === 0 ? v : u + shift)];
  const floor = Math.min(...(wide ? [-0.5, 0, 0.5] : [0]).flatMap((u) => [-0.01, 0.01].map((v) => { const [px, pz] = at(u, v); return w.ground(px, pz); })));
  for (const side of [-1, 1]) {
    const [px, pz] = at(side * (opening + 0.1), 0);
    for (let i = Math.floor(low / k.course); i * k.course < top; i++) m.box(px, pz, 0.2, size.depth * 2, Math.max(low, i * k.course), Math.min(top, (i + 1) * k.course), tone(k.base, k.vary, x * 32 + y, side, i), angle);
    if (!s.walkway) { m.box(px, pz, 0.23, size.depth * 2 + 0.04, top, top + 0.04, tone(k.walk, 0.14, x, y, side), angle); continue; }
    // Ochoz přejde z hradby přes pilíř na lávku, proto je jeho vršek rovný.
    m.box(px, pz, 0.2, size.depth * 2 + 0.04, top - 0.05, top + 0.002, tone(k.walk, 0.14, x, y, side), angle);
    const end = gateEnds(s, x, y)[side > 0 ? 0 : 1]!;
    const o = w.structureAt(end[0], end[1]);
    if (o?.type !== 'wall' || !o.gallery) continue;
    const half = k.rule.widths[s.thick]! / 2;
    const [o0, o1] = lane === 0 ? [-GALLERY_HALF, GALLERY_HALF] : lane > 0 ? [half * 0.62, INNER_OUT] : [-INNER_OUT, -half * 0.62];
    const at2 = (u: number, v: number): [number, number] => at(side * (opening + u), v);
    for (let i = 0; i < 2; i++) { const [qx, qz] = at2(0.05 + i * 0.1, (o0 + o1) / 2); m.box(qx, qz, 0.095, o1 - o0, top - 0.016, top + 0.014, tone(DECKING, 0.3, x, side, i), angle); }
    // Lávka vedle osy končí kvůli klínu vrat kousek před pilířem, mezeru překryje prkno.
    if (lane !== 0) { const gap = wide ? 0.05 : 0.09; const [qx, qz] = at2(-gap / 2, (o0 + o1) / 2); m.box(qx, qz, gap, o1 - o0, top - 0.016, top + 0.012, tone(DECKING, 0.3, x, side, 2), angle); }
    for (const v of lane === 0 ? [o0 + 0.018, o1 - 0.018] : [lane > 0 ? o1 - 0.018 : o0 + 0.018]) { const [qx, qz] = at2(0.1, v); breastwork(m, [qx, top, qz], 0.2, false, angle, x * 64 + y * 8 + side); }
    if (lane !== 0) {
      // Zeď, která ochoz kryje, končí na vnějším kraji pilíře.
      const [qx, qz] = at2(0.1, 0);
      m.box(qx, qz, 0.2, half * 2, top - 0.01, top + BREAST, tone(k.base, k.vary * 0.6, x, y, side, 7), angle);
      if (k.rule.style !== 'wood') m.box(qx, qz, 0.2, half * 2 + 0.05, top + BREAST, top + BREAST + 0.035, tone(k.walk, 0.16, x, y, side), angle);
    }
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
      const mid = 0.05 + lane * (INNER_MID - 0.045); // posun k ose zdi, od které klín vrat uhýbá, a k ochozu za zdí
      const boards = Math.round(len / 0.1);
      for (let i = 0; i < boards; i++) part(((i + 0.5) / boards) * len, len / boards - 0.01, 0.32, top - 0.03, top + 0.004, tone(PLANK, 0.3, x, side, i, 4), mid);
      for (const o of [mid - 0.1, mid + 0.1]) part(len / 2, len, 0.04, top - 0.08, top - 0.03, BEAMS, o);
      for (const o of [mid - 0.145, mid + 0.145]) {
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
  m.quad(at(u, -v, eave), at(-u, -v, eave), at(-u, 0, ridge), at(u, 0, ridge), paint(color.clone().multiplyScalar(0.92), surfaceOf(color)));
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
  if (main && !hasRoof(k.rule, s)) { const at = hatchSpot(s); hatch(m, cx + at[0], cz + at[1], top, at[2]); }
  // Do oblé stěny velké věže se dveře dívají šikmo, proto mají hlubší portál.
  const porch = big && round ? 0.2 : 0;
  // Dveře v úrovni ochozu tam, kde navazuje hradba, po které se dá chodit.
  on.forEach((yes, d) => {
    if (!yes) return;
    const [dx, dy] = DIRS[d]!;
    const o = w.structureAt(x + dx, y + dy);
    if (!o || !hasWalk(o) || isTower(o)) return;
    // K ochozu za zdí vedou dvířka vedle osy, tam, kde je jeho podlaha.
    const side = o.type === 'wall' ? -innerSide(w, x + dx, y + dy, (d + 4) % 8) * (round && !big ? 0.2 : INNER_MID) : 0;
    door(m, x, y, d, towerFaceAt(w, s, d, side), !round ? 0 : big ? 0.2 : side ? 0.1 : 0, crest(w, x + dx, y + dy, (d + 4) % 8, 0.5) + walkHeight(w, x + dx, y + dy) - crestMiddle(w, x + dx, y + dy), k, false, side);
  });
  for (const d of [0, 2, 4, 6]) {
    const e = endToward(w, x, y, d, 1);
    if (e) door(m, x, y, d, towerFace(w, s, d), porch, e.h, k, false);
  }
  const g = groundDoor(w, x, y);
  if (g && g.x === x && g.y === y) {
    const [dx, dy] = DIRS[g.d]!;
    const e = endToward(w, x, y, g.d, 0);
    door(m, x, y, g.d, towerFace(w, s, g.d), porch, e?.h ?? Math.max(w.ground(x + 0.5 + dx * 0.42, y + 0.5 + dy * 0.42), low + 0.15), k, true);
  }
}

function door(m: MeshBuilder, x: number, y: number, d: number, r: number, deep: number, h: number, k: Skin, ground: boolean, side = 0): void {
  const [dx, dy] = DIRS[d]!;
  const l = Math.hypot(dx, dy);
  const px = x + 0.5 + (dx * r - dy * side) / l;
  const pz = y + 0.5 + (dy * r + dx * side) / l;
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
  around(per, (t, i, px, pz) => {
    const color = tone(k.base, k.vary, seed, i, 41);
    if (k.rule.parapet === 'rail') { m.box(px, pz, 0.07, wide, top, top + 0.15, color, t); return; }
    m.box(px, pz, 0.07, sparse ? wide : wide / 0.6, top, top + SILL, color, t);
    if (sparse && i % 2 !== 0) return;
    merlon(m, k.merlon, { x: px, z: pz, step: sparse ? wide * 1.3 : wide / 0.6, depth: 0.07, y: top + SILL, high: TOOTH - SILL, angle: t + Math.PI / 2, share: sparse ? 0.77 : 0.6 }, color);
  }, flat + 0.03);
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
