import { cutAt, type Door, doorsOf, exitsOf, houseStyle, housesMeet, inBody, SIDES, unitTiles } from './houses';
import { ARCADE_DEPTH, arcadeFrom, ARCADES, GUTTER, housePlan, isFlat, isMinaret, PORCH_DEEP, roofedTower } from './housePlan';
import { frontKey, waterfront } from './waterfront';
import type { World } from './world';

/**
 * Lidé v domech. Dům má kapacitu a místa, kde je obyvatele vidět: plochou střechu, ochoz za atikou, lodžie, arkády a podloubí.
 * Všechno se odvozuje ze stejného plánu, podle kterého se dům kreslí; ukládá se jen to, kdo je kde.
 */

export const SPOTS = { strecha: 'na střeše', ochoz: 'na ochozu', lodzie: 'v lodžii', arkada: 'v arkádě', podloubi: 'v podloubí' } as const;
export interface Spot { kind: keyof typeof SPOTS; x: number; y: number; h: number; /** Kam se člověk dívá, pořadí v SIDES. */ d: number }
export interface Home {
  /** Čtverec, podle kterého se pozná, že jde o stejný dům. */
  id: number;
  tiles: [number, number][];
  /** Kolik lidí se dovnitř vejde. */
  capacity: number;
  spots: Spot[];
  doors: Door[];
}
/** Kde člověk v domě je: spot je pořadí místa, −1 = uvnitř; until = tik, kdy půjde jinam. */
export interface Stay { tile: number; spot: number; until: number }

/** Sloupy stojí uprostřed a na krajích čtverce, člověk mezi nimi. */
const ASIDE = 0.24;

const cache = new WeakMap<World, { key: string; homes: Map<number, Home> }>();

/** Dům na čtverci, nebo null, když tu žádný obyvatelný nestojí. */
export function homeAt(w: World, x: number, y: number): Home | null {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (s?.type !== 'house' || s.ruined) return null;
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads}`;
  let known = cache.get(w);
  if (known?.key !== key) cache.set(w, known = { key, homes: new Map() });
  const t = w.tile(x, y);
  let home = known.homes.get(t);
  if (!home) {
    const tiles = unitTiles(w, x, y);
    home = build(w, tiles);
    for (const [i, j] of tiles) known.homes.set(w.tile(i, j), home);
  }
  return home;
}

function build(w: World, tiles: [number, number][]): Home {
  const plan = housePlan(w, tiles);
  const { rule, base, body } = plan;
  const h = rule.floorHeight;
  const spots: Spot[] = [];
  const put = (kind: Spot['kind'], x: number, y: number, d: number, off: number, aside: number, z: number): void => {
    const [dx, dy] = SIDES[d]!;
    spots.push({ kind, x: x + 0.5 + dx * off - dy * aside, y: y + 0.5 + dy * off + dx * aside, h: z, d });
  };
  const open = (x: number, y: number, k: number): number[] => [0, 1, 2, 3].filter((d) => !housesMeet(w, x, y, SIDES[d]![0], SIDES[d]![1], k) && plan.lean?.d !== d);
  const mill = plan.craft === 'vetrny_mlyn';
  const fronts = waterfront(w, tiles);
  const from = arcadeFrom(rule);
  let rooms = 0;
  for (const p of plan.parts) {
    const holy = body !== null && inBody(body, ...p.tiles[0]!);
    const top = base + p.n * h;
    // Kostelní loď je jediná vysoká místnost.
    rooms += holy ? p.tiles.length : p.tiles.length * p.n;
    const steeple = rule.rank === 'church' && p.tower;
    if (!holy && !steeple && !plan.lean && !(mill && p.tiles.length === 1)) {
      if (p.free >= 0) { if (!roofedTower(plan)) { const [x, y] = p.tiles[0]!; put('strecha', x, y, open(x, y, p.n - 1)[0] ?? 1, 0.05, 0.05, top + 0.022); } }
      else if ((p.shape === 'battlement' || p.shape === 'terrace') && !isMinaret(plan, p)) {
        // Vedle větrné věže, plachet a květináčů.
        for (const [x, y] of p.tiles) if (!plan.winds.some(([i, j]) => i === x && j === y)) spots.push({ kind: 'strecha', x: x + 0.5 - 0.14, y: y + 0.5 - 0.05, h: top, d: open(x, y, p.n - 1)[0] ?? 1 });
      } else if (p.shape === 'parapet') for (const [x, y] of p.tiles) { const [d] = open(x, y, p.n - 1); if (d !== undefined) put('ochoz', x, y, d, 0.5 - rule.inset - GUTTER * 0.62, 0, top); }
    }
    for (const [x, y] of p.tiles) {
      const exits = exitsOf(w, x, y, body);
      for (let k = 0; k < p.n; k++) {
        const y0 = base + k * h;
        const cut = !holy && cutAt(w, x, y, k) !== null;
        if (cut) rooms--;
        for (const d of open(x, y, k)) {
          const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
          const next = plan.partAt(i, j);
          // Do šikmé střechy nižší části se nic neotvírá.
          if (next && next.n === k && (!isFlat(next.shape) || next.shape === 'dome' || next.shape === 'cupolas')) continue;
          if (cut) { put('lodzie', x, y, d, 0.5 - rule.inset - 0.13, ASIDE, y0 + (k === 0 ? 0.05 : 0.002)); break; }
          if (plan.shed || exits.some((e) => e.d === d)) continue;
          const wall = 0.5 - rule.inset;
          if (k === 0 && plan.porch?.d === d && plan.porch.tiles.has(w.tile(x, y))) { put('podloubi', x, y, d, wall - PORCH_DEEP * 0.55, ASIDE, base + 0.014); continue; }
          const yard = rule.arcades && !p.tower && plan.court(x, y, d) && k >= from && k < from + ARCADES && (!holy || k === 0);
          const water = !yard && (fronts.get(frontKey(x, y, d))?.arcade ?? 0) > k;
          if (!yard && !water) continue;
          const [dx, dy] = SIDES[d]!;
          const off = wall + ARCADE_DEPTH * 0.45;
          if (k === 0 && yard && plan.ways.some((v) => v.tiles.some(([a, b]) => a === x && b === y))) continue;
          put('arkada', x, y, d, off, ASIDE, k === 0 && yard ? w.ground(x + 0.5 + dx * off, y + 0.5 + dy * off) : y0);
        }
      }
    }
  }
  return { id: w.tile(...tiles[0]!), tiles, capacity: Math.max(1, rooms) * houseStyle(w, w.structureAt(...tiles[0]!)!).people, spots, doors: doorsOf(w, tiles) };
}

/** Lidé, kteří jsou v domě. */
export const peopleIn = (w: World, home: Home): World['units'] => w.units.filter((u) => u.home && homeAt(w, u.home.tile % w.w, Math.floor(u.home.tile / w.w)) === home);
/** Kde přesně člověk v domě stojí, nebo null, když je uvnitř a není vidět. */
export function spotOf(w: World, stay: Stay): Spot | null {
  return stay.spot < 0 ? null : homeAt(w, stay.tile % w.w, Math.floor(stay.tile / w.w))?.spots[stay.spot] ?? null;
}
/** Práh dveří: kousek uvnitř zdi, kterou dveře vedou. */
export function threshold(w: World, door: Door): [number, number] {
  const off = 0.5 - houseStyle(w, w.structureAt(door.x, door.y)!).inset - 0.02;
  return [door.x + 0.5 + SIDES[door.d]![0] * off, door.y + 0.5 + SIDES[door.d]![1] * off];
}
