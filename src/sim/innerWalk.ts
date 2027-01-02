import { DIRS } from './constants';
import { gateEnds, hasWalk, isTower, links, wallMeets } from './walls';
import type { Structure, World } from './world';

/**
 * Dřevěný ochoz za zdí: leží jen na jedné straně hradby, zeď nad ním pokračuje a kryje ho.
 * Stranu drží číslo inner u každého dílu: směr (0–7) do úhlu mezi rameny, ve kterém ochoz leží.
 */

/** Jak daleko od osy zdi ochoz končí a kudy se po něm chodí. */
export const INNER_OUT = 0.36;
export const INNER_MID = 0.25;
/** Strana se teprve dopočítá podle okolí. */
export const INNER_AUTO = -1;

/** Na které straně ramene d leží směr inner: 1 po směru hodin (d + 2), −1 proti, 0 když to z tvaru neplyne. */
function sideBy(on: readonly boolean[], d: number, inner: number): number {
  let [cw, ccw] = [true, true];
  for (let k = 1; k < 8; k++) {
    const [a, b] = [(d + k) % 8, (d - k + 8) % 8];
    if (cw && a === inner) return 1;
    if (ccw && b === inner) return -1;
    if (on[a]) cw = false;
    if (on[b]) ccw = false;
  }
  return 0;
}
/** Střed úhlu, který od ramene d na dané straně končí dalším ramenem. */
function middle(on: readonly boolean[], d: number, side: number): number {
  let k = 1;
  while (k < 8 && !on[(d + side * k + 16) % 8]) k++;
  return (d + side * (k === 8 ? 2 : Math.max(1, Math.floor(k / 2))) + 16) % 8;
}

/** Všechna ramena dílu včetně toho, čím se dotýká domu nebo mostní věže. */
export const armsOn = (w: World, x: number, y: number): boolean[] => links(w, x, y).map((v, d) => v || wallMeets(w, x, y, d));

/**
 * Hradby jako síť dílů. Ve hře leží díly na čtvercové mapě a směr se cestou nemění; na křivé síti (osada.ts) má každá buňka
 * svoje vlastní natočení, a krok proto říká i to, kterým ramenem se do sousedního dílu přišlo.
 */
export interface Walls {
  at(t: number): Structure | null;
  /** Ramena, kterými díl navazuje na hradby. */
  links(t: number): readonly boolean[];
  /** Všechna ramena včetně domů a mostních věží. */
  arms(t: number): readonly boolean[];
  /** Soused ve směru d a rameno, které v něm vede zpátky. */
  step(t: number, d: number): [number, number] | null;
  /** Střed dílu a jednotkový směr d na mapě. */
  spot(t: number): [number, number];
  way(t: number, d: number): [number, number];
  /** Středy domů kolem dílu. */
  houses(t: number): [number, number][];
  center: [number, number];
}
function flat(w: World): Walls {
  const xy = (t: number): [number, number] => [t % w.w, Math.floor(t / w.w)];
  return {
    at: (t) => w.structures[t] ?? null,
    links: (t) => links(w, ...xy(t)),
    arms: (t) => armsOn(w, ...xy(t)),
    step: (t, d) => { const [x, y] = xy(t); const [i, j] = [x + DIRS[d]![0], y + DIRS[d]![1]]; return i < 0 || j < 0 || i >= w.w || j >= w.h ? null : [w.tile(i, j), back(d)]; },
    spot: xy,
    way: (_, d) => unit(d),
    houses: (t) => { const [x, y] = xy(t); const out: [number, number][] = []; for (let j = Math.max(0, y - 6); j <= Math.min(w.h - 1, y + 6); j++) for (let i = Math.max(0, x - 6); i <= Math.min(w.w - 1, x + 6); i++) if (w.structureAt(i, j)?.type === 'house') out.push([i, j]); return out; },
    center: [w.w / 2 - 0.5, w.h / 2 - 0.49],
  };
}

const count = (on: readonly boolean[]): number => on.filter(Boolean).length;
const back = (d: number): number => (d + 4) % 8;
/** Kudy hradba za dílem pokračuje, když se do něj přijde ramenem d; na křížení jen rovně, jinak null. */
function onward(on: readonly boolean[], d: number): number | null {
  if (count(on) > 2) return on[back(d)] ? back(d) : null;
  const out = on.findIndex((v, e) => v && e !== d);
  return out < 0 ? null : out;
}

/** Na které straně ramene d vede ochoz za zdí (1 po směru hodin, −1 proti), 0 když tu žádný takový není. */
export function innerSide(w: World, x: number, y: number, d: number, on = armsOn(w, x, y)): number {
  if (w.structureAt(x, y)?.inner === undefined) return 0;
  // Na rozvinutém kusu křivé sítě není vidět celý tah hradby, strany spočítala celá síť.
  const known = w.net?.sides?.[w.tile(x, y) * 8 + d] ?? 0;
  return known !== 0 ? known : sideOf(flat(w), w.tile(x, y), d, on);
}
/**
 * Strana, na které ochoz za zdí pokračuje přes bránu: 1 po směru hodin od směru d podél zdi, −1 proti, 0 když vede středem.
 * Řídí se hradbou na tom konci, kam d míří, a když tam žádná s ochozem za zdí není, tak tou na druhém. U hradby samé je to innerSide.
 */
export function laneSide(w: World, x: number, y: number, d: number): number {
  const s = w.structureAt(x, y);
  if (s?.type === 'wall') return innerSide(w, x, y, d);
  if (s?.type !== 'gate' || s.size === 2) return 0;
  const ends = gateEnds(s, x, y);
  for (const way of [0, 4]) for (const [i, j, e] of ends) {
    if (e !== (d + way) % 8 || w.structureAt(i, j)?.type !== 'wall') continue;
    const side = -innerSide(w, i, j, back(e));
    if (side !== 0) return way === 0 ? side : -side;
  }
  return 0;
}
export function sideOf(g: Walls, t: number, d: number, on = g.arms(t)): number {
  const s = g.at(t);
  if (s?.inner === undefined) return 0;
  if (count(on) > 2) return crossSide(g, t, d, on);
  const own = sideBy(on, d, s.inner);
  if (own !== 0) return own;
  const next = g.step(t, d);
  const o = next && g.at(next[0]);
  return (next && o?.type === 'wall' && o.inner !== undefined && -sideBy(g.arms(next[0]), next[1], o.inner)) || 1;
}

/** Na křížení má každé rameno stranu podle hradby, která jím vede dál; díl sám drží jen jedno číslo. */
function crossSide(g: Walls, t: number, d: number, on: readonly boolean[]): number {
  const follow = (from: number): number => {
    let [n, out] = [t, from];
    for (let k = 0; k < 64; k++) {
      const next = g.links(n)[out] ? g.step(n, out) : null;
      if (!next) return 0;
      n = next[0];
      const o = g.at(n);
      if (o?.type !== 'wall' || o.inner === undefined) return 0;
      const arms = g.arms(n);
      if (count(arms) < 3) return -sideBy(arms, next[1], o.inner);
      const on = onward(arms, next[1]);
      if (on === null) return 0;
      out = on;
    }
    return 0;
  };
  // Mezi dvěma kříženími rozhoduje to dřívější, aby oba konce vyšly stejně.
  const next = g.links(t)[d] ? g.step(t, d) : null;
  const o = next && g.at(next[0]);
  if (next && o?.type === 'wall' && o.inner !== undefined && next[0] < t) {
    const arms = g.arms(next[0]);
    if (count(arms) > 2) return -crossSide(g, next[0], next[1], arms);
  }
  return follow(d) || (on[back(d)] ? -follow(back(d)) : 0) || sideBy(on, d, g.at(t)!.inner!) || 1;
}

export interface CrossArm { d: number; side: number; /** Nad ramenem se přechází, zeď tu nad podlahu neční. */ open: boolean }
/** Úhel mezi rameny a a b (po směru hodin), turn je jeho velikost v osminách. */
export interface CrossSector { a: CrossArm; b: CrossArm; turn: number; floor: boolean }
/** Jak daleko od středu křížení sahá společná podlaha. */
export const CROSS = INNER_OUT;

/** Křížení nebo odbočka hradeb s ochozem za zdí: kde je podlaha a přes která ramena se přejde. Jinde null. */
export function crossing(w: World, x: number, y: number): { arms: CrossArm[]; sectors: CrossSector[] } | null {
  const s = w.structureAt(x, y);
  if (s?.type !== 'wall' || s.inner === undefined) return null;
  const on = armsOn(w, x, y);
  if (count(on) < 3) return null;
  const arms = on.flatMap((v, d): CrossArm[] => (v ? [{ d, side: innerSide(w, x, y, d, on), open: false }] : []));
  const n = arms.length;
  const sectors = arms.map((a, i): CrossSector => { const b = arms[(i + 1) % n]!; return { a, b, turn: (b.d - a.d + 8) % 8, floor: a.side > 0 || b.side < 0 }; });
  const before = (i: number): CrossSector => sectors[(i + n - 1) % n]!;
  // Podlahy, které by se nepotkaly, spojí nejmenší kout mezi nimi.
  while (sectors.filter((q, i) => q.floor && !before(i).floor).length > 1) sectors.filter((q) => !q.floor).sort((p, q) => p.turn - q.turn)[0]!.floor = true;
  arms.forEach((a, i) => { a.open = sectors[i]!.floor && before(i).floor; });
  return { arms, sectors };
}

const unit = (d: number): [number, number] => { const [a, b] = DIRS[(d + 16) % 8]!; const l = Math.hypot(a, b); return [a / l, b / l]; };

/** Leží ochoz za zdí na straně d (0, 2, 4, 6) tohohle dílu? */
export function innerToward(w: World, x: number, y: number, d: number): boolean {
  const cross = crossing(w, x, y);
  if (cross) return cross.sectors.some((q) => q.floor && (d - q.a.d + 8) % 8 < q.turn);
  const on = armsOn(w, x, y);
  if (!on.some(Boolean)) return w.structureAt(x, y)?.inner === d;
  const e = unit(d);
  return on.some((v, a) => { const n = unit(a + innerSide(w, x, y, a, on) * 2); return v && n[0] * e[0] + n[1] * e[1] > 0.01; });
}

/** Body křížení od středu ven, ze kterých se vybírá průchozí. */
const SPOTS = Array.from({ length: 49 }, (_, i): [number, number] => [((i % 7) - 3) / 8, (Math.floor(i / 7) - 3) / 8]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
/** Místo na křížení, ze kterého se rovně dojde na ochoz každého ramene, aniž by cesta vedla skrz zeď. */
function through(arms: readonly CrossArm[]): [number, number] {
  const rays = arms.map((a) => ({ u: unit(a.d), open: a.open }));
  const goals = arms.map((a): [number, number] => { const [d, n] = [DIRS[a.d]!, unit(a.d + a.side * 2)]; return [d[0] + n[0] * INNER_MID, d[1] + n[1] * INNER_MID]; });
  let best: [number, number] = [0, 0];
  let least = Infinity;
  for (const p of SPOTS) {
    let hits = 0;
    for (const g of goals) for (let k = 0; k <= 16; k++) {
      const [px, py] = [p[0] + ((g[0] - p[0]) * k) / 16, p[1] + ((g[1] - p[1]) * k) / 16];
      // Za hranou dílu už vede cestu soused.
      if (Math.max(Math.abs(px), Math.abs(py)) > 0.5) break;
      for (const { u, open } of rays) if (px * u[0] + py * u[1] > (open ? CROSS - 0.04 : -0.08) && Math.abs(px * u[1] - py * u[0]) < 0.17) hits++;
    }
    if (hits < least) { least = hits; best = p; }
    if (hits === 0) break;
  }
  return best;
}

/** O kolik je střed ochozu posunutý od středu čtverce; v rohu leží na průsečíku obou pruhů, na křížení tam, kde se přechází. */
export function innerShift(w: World, x: number, y: number): [number, number] {
  const s = w.structureAt(x, y);
  if (s?.type === 'gate' || s?.type === 'tower') return forwardShift(w, x, y, s);
  if (s?.inner === undefined) return [0, 0];
  const cross = crossing(w, x, y);
  if (cross) return through(cross.arms);
  const on = armsOn(w, x, y);
  const sides = on.flatMap((v, d) => (v ? [unit(d + innerSide(w, x, y, d, on) * 2)] : []));
  return meet(sides, sides[0] ?? unit(s.inner));
}
/** Do věže i přes bránu se z ochozu za zdí pokračuje rovně, tedy mimo jejich osu. */
function forwardShift(w: World, x: number, y: number, s: Structure): [number, number] {
  if (!isTower(s)) {
    const d = s.dir === 0 ? 0 : 2;
    const side = hasWalk(s) ? laneSide(w, x, y, d) : 0;
    return side === 0 ? [0, 0] : meet([], unit(d + side * 2));
  }
  const sides = links(w, x, y).flatMap((v, d) => { const [i, j] = [x + DIRS[d]![0], y + DIRS[d]![1]]; return v && w.structureAt(i, j)?.type === 'wall' && w.structureAt(i, j)!.inner !== undefined ? [unit(d - innerSide(w, i, j, back(d)) * 2)] : []; });
  return sides.length === 0 ? [0, 0] : meet(sides, sides[0]!);
}
/** Průsečík pruhů ochozu, které leží na stranách sides. */
function meet(sides: readonly [number, number][], first: [number, number]): [number, number] {
  const other = sides.find((n) => Math.abs(n[0] * first[0] + n[1] * first[1]) < 0.99);
  const k = INNER_MID / (other ? Math.max(0.6, 1 + first[0] * other[0] + first[1] * other[1]) : 1);
  const clamp = (v: number): number => Math.min(0.42, Math.max(-0.42, v));
  return [clamp((first[0] + (other?.[0] ?? 0)) * k), clamp((first[1] + (other?.[1] ?? 0)) * k)];
}

/** Díl tahu hradby: rameno d a strana, která na něm odpovídá jedné a téže straně celého tahu. */
interface Link { t: number; d: number; side: number; on: readonly boolean[] }
/** Celý tah hradby, který vede dílem t přes rameno d: přes rohy, věže a brány, křížením rovně. */
function chain(g: Walls, t: number, d: number): Link[] {
  const out: Link[] = [{ t, d, side: 1, on: g.arms(t) }];
  const seen = new Set([t]);
  for (const forward of [true, false]) {
    let [n, side] = [t, forward ? 1 : -1];
    let arm: number | null = forward ? d : onward(out[0]!.on, d);
    while (arm !== null) {
      const next: [number, number] | null = g.links(n)[arm] ? g.step(n, arm) : null;
      if (!next || seen.has(next[0])) break;
      n = next[0];
      seen.add(n);
      const on = g.arms(n);
      out.push({ t: n, d: next[1], side: -side, on });
      arm = onward(on, next[1]);
    }
  }
  return out;
}

/** Druhá strana ochozu: číslo pro každý díl, kterého se prohození týká. Mění se vždycky celý tah, aby ochoz nikde neskočil přes zeď. */
export const flipInner = (w: World, tiles: readonly number[]): Map<number, number> => flipped(flat(w), tiles);
export function flipped(g: Walls, tiles: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  const plain = (on: readonly boolean[]): boolean => count(on) < 3;
  const arms = tiles.filter((t) => g.at(t)?.inner !== undefined).map((t) => ({ t, on: g.arms(t) }));
  // Křížení patří víc tahům; vybrané samo prohodí ten, který jím vede rovně.
  const pick = arms.some((q) => plain(q.on)) ? arms.filter((q) => plain(q.on)) : arms;
  for (const { t, on } of pick) {
    if (out.has(t)) continue;
    const d = Math.max(on.findIndex((v, e) => v && on[back(e)]), on.findIndex(Boolean));
    if (d < 0) { out.set(t, back(g.at(t)!.inner!)); continue; }
    const all = chain(g, t, plain(on) ? on.findIndex(Boolean) : d);
    for (const q of all) {
      const s = g.at(q.t)!;
      if (s.type === 'wall' && s.inner !== undefined && plain(q.on)) out.set(q.t, middle(q.on, q.d, -sideOf(g, q.t, q.d, q.on)));
    }
  }
  return out;
}

/**
 * Dopočítá stranu dílům, které ji mají určit samy, pro každý tah hradby zvlášť. Přednost má strana hotového ochozu, potom
 * vnitřek celé hradby, potom strana s domy a nakonec ta blíž středu mapy. Na pořadí dílů ani směru tažení nezáleží.
 */
export const orientInner = (w: World, tiles: Iterable<number>): void => orient(flat(w), tiles, (t, inner) => { w.structures[t]!.inner = inner; });
export function orient(g: Walls, tiles: Iterable<number>, set: (t: number, inner: number) => void): void {
  const wait = new Set([...tiles].filter((t) => g.at(t)?.inner === INNER_AUTO));
  for (const start of [...wait].sort((a, b) => a - b)) {
    if (!wait.has(start)) continue;
    const on0 = g.arms(start);
    if (count(on0) > 2) continue;
    const list = count(on0) === 0 ? [{ t: start, d: 0, side: 1, on: on0 }] : chain(g, start, on0.findIndex(Boolean));
    // Souhlas s ochozem, který už na tahu stojí.
    let score = 0;
    for (const { t, d, side, on } of list) {
      const s = g.at(t)!;
      if (s.type === 'wall' && s.inner !== undefined && s.inner !== INNER_AUTO && count(on) < 3) score += side * sideBy(on, d, s.inner);
    }
    const pull = (px: number, py: number, far = Infinity): number => list.reduce((n, { t, d, side }) => { const [x, y] = g.spot(t); const [a, b] = g.way(t, (d + side * 2 + 8) % 8); const l = Math.hypot(px - x, py - y); return l > far ? n : n + (a * (px - x) + b * (py - y)) / Math.max(1, l); }, 0);
    if (score === 0) {
      const whole = new Set(list.map((q) => q.t));
      for (const t of whole) g.links(t).forEach((v, d) => { const next = v ? g.step(t, d) : null; if (next) whole.add(next[0]); });
      const mean = [0, 1].map((k) => [...whole].reduce((n, t) => n + g.spot(t)[k]!, 0) / whole.size);
      score = pull(mean[0]!, mean[1]!);
      if (Math.abs(score) < 0.3) score = 0;
    }
    if (score === 0) {
      const near = new Map<string, [number, number]>();
      for (const { t } of list) for (const p of g.houses(t)) near.set(p.join(), p);
      for (const p of near.values()) score += pull(...p, 6);
    }
    if (Math.abs(score) < 0.05) score = pull(...g.center);
    for (const { t, d, side, on } of list) if (count(on) < 3 && wait.delete(t)) set(t, middle(on, d, score < 0 ? -side : side));
  }
  // Křížení se řídí sousedy, vlastní číslo je jen záloha.
  for (const t of wait) { const on = g.arms(t); set(t, middle(on, on.findIndex(Boolean), 1)); }
}
