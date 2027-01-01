import { cutAt, type Door, doorsOf, exitsOf, houseStyle, housesMeet, inBody, noDoor, SIDES, unitTiles } from './houses';
import { ARCADE_DEPTH, arcadeFrom, ARCADES, facadeOf, GUTTER, housePlan, insetsOf, isFlat, isMinaret, PORCH_DEEP, roofedTower } from './housePlan';
import { roofClimbKind, roofClimbProblem } from './roofClimbs';
import { frontKey, waterfront } from './waterfront';
import type { World } from './world';

/**
 * Lidé v domech. Dům má kapacitu a místa, kde je obyvatele vidět: plochou střechu, ochoz za atikou, lodžie, arkády a podloubí.
 * Všechno se odvozuje ze stejného plánu, podle kterého se dům kreslí; ukládá se jen to, kdo je kde.
 */

export const SPOTS = { strecha: 'na střeše', ochoz: 'na ochozu', lodzie: 'v lodžii', arkada: 'v arkádě', podloubi: 'v podloubí', balkon: 'na balkoně' } as const;
export interface Spot { kind: keyof typeof SPOTS; x: number; y: number; h: number; /** Kam se člověk dívá, pořadí v SIDES. */ d: number }
export interface Home {
  /** Čtverec, podle kterého se pozná, že jde o stejný dům. */
  id: number;
  tiles: [number, number][];
  /** Kolik lidí se dovnitř vejde. */
  capacity: number;
  spots: Spot[];
  doors: Door[];
  /** Plochá střecha, po které se chodí jako po zemi: výška na každém jejím čtverci. */
  roof: Map<number, number>;
  /** Čtverce s poklopem, kterým se na střechu vylézá; každá souvislá střecha má jeden. */
  hatches: number[];
  /** Výška přízemí, výška podlaží a odsazení zdí po podlažích. */
  base: number; floor: number; insets: number[];
}
/** Kde člověk v domě je: spot je pořadí místa, −1 = uvnitř; until = tik, kdy půjde jinam. Koho na místo postavil hráč (kept), ten na něm zůstane. */
export interface Stay { tile: number; spot: number; until: number; kept?: boolean }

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
  const roof = new Map<number, number>();
  const put = (kind: Spot['kind'], x: number, y: number, d: number, off: number, aside: number, z: number): void => {
    const [dx, dy] = SIDES[d]!;
    spots.push({ kind, x: x + 0.5 + dx * off - dy * aside, y: y + 0.5 + dy * off + dx * aside, h: z, d });
  };
  const open = (x: number, y: number, k: number): number[] => [0, 1, 2, 3].filter((d) => !housesMeet(w, x, y, SIDES[d]![0], SIDES[d]![1], k) && plan.lean?.d !== d);
  const mill = plan.craft === 'vetrny_mlyn';
  const fronts = waterfront(w, tiles);
  const from = arcadeFrom(rule);
  const pair = (kind: Spot['kind'], x: number, y: number, d: number, off: number, z: number): void => { for (const side of [1, -1]) put(kind, x, y, d, off, ASIDE * side, z); };
  const doors = doorsOf(w, tiles);
  const main = plan.door;
  const insets = insetsOf(w, tiles, rule, Math.max(...plan.parts.map((p) => p.n)));
  const front = main && !plan.grand && !w.structureAt(main.x, main.y)!.house!.cuts && !plan.court(main.x, main.y, main.d) && !plan.sacred && !plan.partAt(main.x, main.y)!.tower ? facadeOf(rule, tiles.length, plan.partAt(main.x, main.y)!.n, plan.unit) : null;
  let rooms = 0;
  for (const p of plan.parts) {
    const holy = body !== null && inBody(body, ...p.tiles[0]!);
    const top = base + p.n * h;
    // Kostelní loď je jediná vysoká místnost.
    rooms += holy ? p.tiles.length : p.tiles.length * p.n;
    const steeple = rule.rank === 'church' && p.tower;
    if (!holy && !steeple && !plan.lean && !(mill && p.tiles.length === 1)) {
      if (p.free >= 0) { if (!roofedTower(plan)) { const [x, y] = p.tiles[0]!; roof.set(w.tile(x, y), top); put('strecha', x, y, open(x, y, p.n - 1)[0] ?? 1, 0.05, 0.05, top + 0.022); } }
      else if ((p.shape === 'battlement' || p.shape === 'terrace') && !isMinaret(plan, p)) {
        // Vedle větrné věže, plachet a květináčů.
        for (const [x, y] of p.tiles) if (!plan.winds.some(([i, j]) => i === x && j === y)) { roof.set(w.tile(x, y), top); spots.push({ kind: 'strecha', x: x + 0.5 - 0.14, y: y + 0.5 - 0.05, h: top, d: open(x, y, p.n - 1)[0] ?? 1 }); }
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
          if (cut) { pair('lodzie', x, y, d, 0.5 - rule.inset - 0.13, y0 + (k === 0 ? 0.05 : 0.002)); break; }
          if (plan.shed || p.annex || exits.some((e) => e.d === d)) continue;
          const wall = 0.5 - rule.inset;
          if (k === 0 && plan.porch?.d === d && plan.porch.tiles.has(w.tile(x, y))) { pair('podloubi', x, y, d, wall - PORCH_DEEP * 0.55, base + 0.014); continue; }
          const yard = rule.arcades && !p.tower && plan.court(x, y, d) && k >= from && k < from + ARCADES && (!holy || k === 0);
          const water = !yard && (fronts.get(frontKey(x, y, d))?.arcade ?? 0) > k;
          if (!yard && !water) {
            const house = w.structureAt(x, y)!.house!;
            const wish = k > 0 ? house.doors?.find((e) => e.d === d && e.k === k)?.kind : undefined;
            const shore = fronts.get(frontKey(x, y, d));
            const quay = shore !== undefined && k !== shore.crane && shore.balcony(k) && !(k === 1 && house.shore?.some((e) => e.d === d && e.kind === 'molo')) && !(k < 3 && plan.grand);
            const own = wish !== undefined ? !noDoor(wish) && wish !== 'vrata' : quay || (k === 1 && front === 'balcony' && main!.x === x && main!.y === y && main!.d === d);
            if (k > 0 && !p.tower && !holy && own && !(next && next.n === k)) put('balkon', x, y, d, 0.5 - insets[k]! + 0.075, 0, y0);
            continue;
          }
          const [dx, dy] = SIDES[d]!;
          const off = wall + ARCADE_DEPTH * 0.45;
          if (k === 0 && yard && plan.ways.some((v) => v.tiles.some(([a, b]) => a === x && b === y))) continue;
          pair('arkada', x, y, d, off, k === 0 && yard ? w.ground(x + 0.5 + dx * off, y + 0.5 + dy * off) : y0);
        }
      }
    }
  }
  return { id: w.tile(...tiles[0]!), tiles, capacity: Math.max(1, rooms) * houseStyle(w, w.structureAt(...tiles[0]!)!).people, spots, doors, roof, hatches: hatchesOf(w, roof), base, floor: h, insets };
}

/** Smí se po střeše přejít ze čtverce na sousední? Jen tam, kde na sebe navazují a jsou stejně vysoko. */
function roofStep(w: World, roof: ReadonlyMap<number, number>, x: number, y: number, dx: number, dy: number, next: ReadonlyMap<number, number>): boolean {
  const [a, b] = [roof.get(w.tile(x, y)), next.get(w.tile(x + dx, y + dy))];
  if (a === undefined || b === undefined || Math.abs(a - b) > ROOF_STEP) return false;
  const k = Math.min(...[[x, y], [x + dx, y + dy]].map(([i, j]) => w.structureAt(i!, j!)!.house!.floors.length)) - 1;
  return housesMeet(w, x, y, dx, dy, k);
}
const ROOF_STEP = 0.3;
/** Kam se dá ze čtverce střechy přejít; šikmo jen tehdy, když jsou střechou i oba čtverce vedle. */
export function roofSteps(w: World, x: number, y: number, visit: (x: number, y: number, cost: number) => void): void {
  const roof = homeAt(w, x, y)?.roof;
  if (!roof?.has(w.tile(x, y))) return;
  const climbs = w.clutter.size > 0;
  const straight = SIDES.map(([dx, dy]) => { const next = homeAt(w, x + dx, y + dy)?.roof; return next !== undefined && roofStep(w, roof, x, y, dx, dy, next); });
  SIDES.forEach(([dx, dy], d) => {
    if (straight[d]) visit(x + dx, y + dy, 1);
    // Po schodišti o patro výš a zase dolů.
    else if (climbs && ((roofClimbKind(w, x, y, d) && roofClimbProblem(w, x, y, d) === null) || (w.isLand(x + dx, y + dy) && roofClimbKind(w, x + dx, y + dy, (d + 2) % 4) && roofClimbProblem(w, x + dx, y + dy, (d + 2) % 4) === null))) visit(x + dx, y + dy, 2);
    const [ex, ey] = SIDES[(d + 1) % 4]!;
    const [i, j] = [dx + ex, dy + ey];
    const [a, b] = [homeAt(w, x + dx, y + dy)?.roof, homeAt(w, x + i, y + j)?.roof];
    if (straight[d] && straight[(d + 1) % 4] && a && b && roofStep(w, a, x + dx, y + dy, ex, ey, b)) visit(x + i, y + j, 1.4142);
  });
}
/** Výška ploché střechy, po které se chodí, nebo null. */
export const roofAt = (w: World, x: number, y: number): number | null => homeAt(w, x, y)?.roof.get(w.tile(x, y)) ?? null;

function hatchesOf(w: World, roof: ReadonlyMap<number, number>): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const t of roof.keys()) {
    if (seen.has(t)) continue;
    const area = [t];
    seen.add(t);
    for (const a of area) for (const [dx, dy] of SIDES) {
      const [x, y] = [a % w.w, Math.floor(a / w.w)];
      const n = w.tile(x + dx, y + dy);
      if (!seen.has(n) && roofStep(w, roof, x, y, dx, dy, roof)) { seen.add(n); area.push(n); }
    }
    out.push(area[Math.floor(area.length / 2)]!);
  }
  return out;
}
/** Místo v domě nejblíž bodu, na který se kliklo; null = klik mířil jinam než na balkon, lodžii, arkádu, podloubí nebo ochoz. */
export function spotNear(spots: readonly Pick<Spot, 'kind' | 'x' | 'y' | 'h'>[], x: number, y: number, h: number, reach = 0.62): number | null {
  let [best, least] = [-1, reach];
  spots.forEach((s, i) => {
    if (s.kind === 'strecha') return;
    // Na podlahu, na zábradlí i na zeď nad ní, ne o patro výš.
    const d = h < s.h - 0.16 || h > s.h + 0.52 ? Infinity : Math.hypot(s.x - x, s.y - y);
    if (d < least) { least = d; best = i; }
  });
  return best >= 0 ? best : null;
}
/** Kam míří klik na dům nebo těsně před něj: na místo v domě, na plochou střechu, nebo nikam z toho. */
export function placeAt(w: World, x: number, y: number, px: number, py: number, h: number): { x: number; y: number; floor: 1 | 2; spot?: number } | null {
  const home = homeAt(w, x, y);
  if (home) {
    const roof = home.roof.get(w.tile(x, y));
    if (roof !== undefined && h > roof - 0.06) return { x, y, floor: 2 };
    const spot = spotNear(home.spots, px, py, h);
    return spot === null ? null : { x, y, floor: 1, spot };
  }
  // Arkáda a balkon čnějí nad sousední čtverec.
  for (const [dx, dy] of SIDES) {
    const near = homeAt(w, x + dx, y + dy);
    const spot = near && spotNear(near.spots, px, py, h, 0.2);
    if (near && spot !== null) return { x: near.tiles[0]![0], y: near.tiles[0]![1], floor: 1, spot };
  }
  return null;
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
