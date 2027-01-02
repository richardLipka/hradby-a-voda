import { DIRS } from './constants';
import { bridgeAt } from './bridges';
import { doorsOf, innerYards, houseStyle, SIDES, standsAlone, unitTiles } from './houses';
import { landing, laneOf, spanTile } from './viaducts';
import { groundDoor, isPassage, isTower, isWaterGate } from './walls';
import type { RoadRule } from './rules';
import type { World } from './world';

/**
 * Cesty vedou středem čtverce a navazují na sousedy jako hradby, dlažba náměstí vyplní celý čtverec.
 * Dlažba zůstává uložená i pod stavbou; vidět a započítaná je jen tam, kde nad ní nic nestojí, kde jde projít branou a pod padacím mostem.
 */
export function roadAt(w: World, x: number, y: number): RoadRule | null {
  const k = w.isLand(x, y) ? w.roads[w.tile(x, y)]! : 0;
  if (k === 0) return null;
  // Stavba na mostě cestu pod ním nezakryje.
  const s = w.viaductAt(x, y) ? null : w.structureAt(x, y);
  return s && s.type !== 'bridge' && !isPassage(s) ? null : w.rules.roads[w.roadIds[k - 1]!]!;
}

/** Cesta nebo podlaha z prken. */
export const isWooden = (r: RoadRule | null): boolean => r?.look === 'planks' || r?.look === 'deck';
export const isPaved = (r: RoadRule | null): boolean => r !== null && r.half === null;

/** Na které z osmi sousedů navazuje cesta na jinou cestu; šikmo jen tehdy, když nejde spojit do pravého úhlu. Dlažba nenavazuje, ta má celý čtverec. */
export function roadJoins(w: World, x: number, y: number): boolean[] {
  const own = roadAt(w, x, y);
  if (!own || own.half === null) return DIRS.map(() => false);
  return DIRS.map(([dx, dy]) => {
    const o = roadAt(w, x + dx, y + dy);
    if (!o) return false;
    return dx === 0 || dy === 0 || (o.half !== null && !w.net?.seams.has((y + (dy > 0 ? 1 : 0)) * (w.w + 1) + x + (dx > 0 ? 1 : 0)) && !roadAt(w, x + dx, y) && !roadAt(w, x, y + dy));
  });
}

/**
 * Jak se cesta na čtverci x, y dotýká stavby na své straně opačné k d (d je pořadí strany v SIDES směrem od stavby k cestě):
 * 0 vůbec, 1 vede kolem nebo je to dlažba, 2 končí tu bokem, 3 míří přímo na ni.
 */
export function roadTouch(w: World, x: number, y: number, d: number): number {
  const r = roadAt(w, x, y);
  if (!r) return 0;
  if (r.half === null) return 1;
  const on = roadJoins(w, x, y);
  const n = on.filter(Boolean).length;
  return n === 0 || (n === 1 && on[d * 2]) ? 3 : n === 1 ? 2 : 1;
}

/** Končí tu cesta čelem proti stavbě? */
export function roadAims(w: World, x: number, y: number): boolean {
  const on = roadJoins(w, x, y);
  const from = on.indexOf(true);
  if (from < 0 || from % 2 === 1 || on.filter(Boolean).length !== 1) return false;
  const [i, j] = [x - DIRS[from]![0], y - DIRS[from]![1]];
  return w.isLand(i, j) && w.structureAt(i, j) !== null;
}

export interface Frontage { /** Vchody domů a věží: čtverec stavby × 4 + strana v SIDES. */ doors: Set<number>; /** Řadové domy do ulice: čtverec domu × 4 + strana, kam cesta dojde po celé délce zdi. */ rows: Set<number> }
const fronts = new WeakMap<World, { key: string; map: Frontage }>();
/** Vchody a průčelí rozvinutého kusu sítě; o dveřích se rozhoduje u každého domu zvlášť. */
export function setFrontage(w: World, map: Frontage): void { fronts.set(w, { key: `${w.rev.structures},${w.rev.terrain},${w.rev.roads}`, map }); }
/** Kde se cesty dotahují ke stavbám: k samostatnému domu a k věži jen ke dveřím, k řadovému domu ve městě po celém průčelí, ve dvoře jen ke dvířkům. */
export function frontage(w: World): Frontage {
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads}`;
  const old = fronts.get(w);
  if (old?.key === key) return old.map;
  const map: Frontage = { doors: new Set(), rows: new Set() };
  const seen = new Set<number>();
  const yards = innerYards(w);
  const narrow = (x: number, y: number): boolean => (roadAt(w, x, y)?.half ?? null) !== null;
  w.structures.forEach((s, t) => {
    if (!s || s.ruined || seen.has(t)) return;
    const [x, y] = [t % w.w, Math.floor(t / w.w)];
    if (w.viaductAt(x, y)) return;
    if (isTower(s)) {
      const door = groundDoor(w, x, y);
      if (door) map.doors.add(w.tile(door.x, door.y) * 4 + door.d / 2);
      return;
    }
    if (s.type !== 'house') return;
    const tiles = unitTiles(w, x, y);
    for (const [i, j] of tiles) seen.add(w.tile(i, j));
    const sides = tiles.flatMap(([i, j]) => SIDES.map(([dx, dy], d) => ({ i, j, d, x: i + dx, y: j + dy }))).filter((p) => w.isLand(p.x, p.y) && narrow(p.x, p.y));
    if (sides.length === 0) return;
    for (const door of doorsOf(w, tiles)) if (sides.some((p) => p.i === door.x && p.j === door.y && p.d === door.d)) map.doors.add(w.tile(door.x, door.y) * 4 + door.d);
    if (!houseStyle(w, s).row || standsAlone(w, tiles)) return;
    // Ulice podél řady domů: cesta se rozšíří až k jejich zdem. Cesta, která do řady jen narazí, zůstane úzká.
    for (const p of sides) {
      if (yards[w.tile(p.x, p.y)] === 1) continue;
      const on = roadJoins(w, p.x, p.y);
      if (on[(p.d * 2 + 2) % 8] || on[(p.d * 2 + 6) % 8]) map.rows.add(w.tile(p.i, p.j) * 4 + p.d);
    }
  });
  fronts.set(w, { key, map });
  return map;
}

/** Vede z cesty na čtverci x, y ve směru d (pořadí v DIRS) most, padací most, brána nebo dveře? */
function roadEnds(w: World, x: number, y: number, d: number): boolean {
  if (d % 2 === 1) return false;
  const [i, j] = [x + DIRS[d]![0], y + DIRS[d]![1]];
  if (!w.isLand(i, j)) return false;
  const v = w.viaductAt(x, y) ? null : w.viaductAt(i, j);
  if (v) {
    if (!landing(w, v, i, j, (d + 4) % 8)) return false;
    // Na široký most vede cesta středem; ke kraji mostu se dotáhne, jen když před středem žádná není.
    const mid = (w.spanRule(v).tiles - 1) / 2;
    if (laneOf(v, i, j) === mid) return true;
    const [mx, my] = spanTile(v, v.dir === 0 ? i - v.x : j - v.y, mid);
    return roadAt(w, mx - DIRS[d]![0], my - DIRS[d]![1]) === null;
  }
  if (w.viaductAt(i, j)) return false;
  if (bridgeAt(w, x, y, d, 0)) return true;
  const s = w.structureAt(i, j);
  if (!s || s.ruined) return false;
  if (isPassage(s) && !isWaterGate(s)) return (s.dir === 0) === (DIRS[d]![1] !== 0);
  return frontage(w).doors.has(w.tile(i, j) * 4 + ((d / 2 + 2) % 4));
}

/** Kam všude ze středu čtverce vede rameno cesty: k sousedním cestám, na mosty, do bran a ke dveřím. */
export function roadLinks(w: World, x: number, y: number): boolean[] {
  const on = roadJoins(w, x, y);
  const own = roadAt(w, x, y);
  return own && own.half !== null ? on.map((yes, d) => yes || roadEnds(w, x, y, d)) : on;
}
/** Strany čtverce s cestou (bity podle SIDES), kde cesta dojde až ke zdi řadových domů. */
export function roadFills(w: World, x: number, y: number): number {
  const own = roadAt(w, x, y);
  if (!own || own.half === null) return 0;
  const { rows } = frontage(w);
  return rows.size === 0 ? 0 : SIDES.reduce((m, [dx, dy], d) => (w.isLand(x + dx, y + dy) && rows.has(w.tile(x + dx, y + dy) * 4 + ((d + 2) % 4)) ? m | (1 << d) : m), 0);
}

export const NOTHING = 0;
export const STREET = 1;
export const SQUARE = 2;
/** Náměstí je dlažba, do které se vejde volný čtverec o téhle straně; užší dlažba je ulice. */
export const SQUARE_MIN = 3;

const known = new WeakMap<World, { roads: number; structures: number; map: Uint8Array }>();
/** Ulice a náměstí rozvinutého kusu sítě. */
export function setGround(w: World, map: Uint8Array): void { known.set(w, { roads: w.rev.roads, structures: w.rev.structures, map }); }
/** Pro každý čtverec: nic, ulice, nebo náměstí. */
export function townGround(w: World): Uint8Array {
  const old = known.get(w);
  if (old && old.roads === w.rev.roads && old.structures === w.rev.structures) return old.map;
  const map = new Uint8Array(w.w * w.h);
  for (let y = 1; y < w.h - 1; y++) for (let x = 1; x < w.w - 1; x++) if (isPaved(roadAt(w, x, y))) map[w.tile(x, y)] = STREET;
  const wide: number[] = [];
  for (let y = 1; y < w.h - SQUARE_MIN; y++) {
    for (let x = 1; x < w.w - SQUARE_MIN; x++) {
      const block = Array.from({ length: SQUARE_MIN * SQUARE_MIN }, (_, i) => w.tile(x + (i % SQUARE_MIN), y + Math.floor(i / SQUARE_MIN)));
      if (block.every((t) => map[t] !== NOTHING && (!w.structures[t] || w.structures[t]!.type === 'bridge'))) wide.push(...block);
    }
  }
  for (const t of wide) map[t] = SQUARE;
  known.set(w, { roads: w.rev.roads, structures: w.rev.structures, map });
  return map;
}

export interface Porch { /** Pořadí strany v SIDES. */ d: number; tiles: Set<number> }
/**
 * Podloubí městského domu: kamenné přízemí, nad ním aspoň jedno podlaží a půdorys aspoň 2 × 3. Je jen na jedné straně,
 * a to na té, kterou dům sousedí s náměstím nejvíc.
 */
export function porchOf(w: World, tiles: [number, number][], inYard: (x: number, y: number) => boolean): Porch | null {
  const first = w.structureAt(...tiles[0]!)!;
  const { styles, materials } = w.rules.houses;
  if (first.ruined || !styles[first.house!.style]!.porch) return null;
  if (first.house!.proto?.fixed) {
    const side = tiles.map(([x, y]) => w.structureAt(x, y)!.house!.proto?.fixed?.porch).find((d) => d !== undefined);
    if (side === undefined) return null;
    const [dx, dy] = SIDES[side]!;
    const open = tiles.filter(([x, y]) => w.structureAt(x, y)!.house!.proto?.fixed?.porch === side && w.isLand(x + dx, y + dy) && !w.structureAt(x + dx, y + dy));
    return open.length > 0 ? { d: side, tiles: new Set(open.map(([x, y]) => w.tile(x, y))) } : null;
  }
  const span = (i: 0 | 1): number => Math.max(...tiles.map((t) => t[i])) - Math.min(...tiles.map((t) => t[i])) + 1;
  if (Math.min(span(0), span(1)) < 2 || Math.max(span(0), span(1)) < 3) return null;
  if (tiles.some(([x, y]) => materials[w.structureAt(x, y)!.house!.floors[0]!]!.style !== 'stone')) return null;
  const ground = townGround(w);
  let best: Porch | null = null;
  for (const [d, [dx, dy]] of SIDES.entries()) {
    const front = tiles.filter(([x, y]) => w.structureAt(x, y)!.house!.floors.length > 1 && !w.structureAt(x, y)!.house!.cuts?.some((e) => e.k === 0) && w.isLand(x + dx, y + dy) && ground[w.tile(x + dx, y + dy)] === SQUARE && !w.structureAt(x + dx, y + dy) && !inYard(x + dx, y + dy));
    if (front.length > (best?.tiles.size ?? 0)) best = { d, tiles: new Set(front.map(([x, y]) => w.tile(x, y))) };
  }
  return best;
}
