import { LEVEL_H } from './constants';
import { craftOf, waterStyle } from './crafts';
import { courtyards, doorsOf, footOf, houseStyle, houseTile, type HouseTile, housesMeet, isCityTower, isHouseTower, isShed, sameUnit, SIDES, turnHouse, unitTiles } from './houses';
import { porchOf } from './roads';
import type { Rules } from './rules';
import type { World } from './world';

/**
 * Knihovna budov. Šablona je jeden hotový dům: jeho čtverce a všechno, co si o nich hra pamatuje. Nese i číslo, ze kterého se losuje vzhled,
 * a rozhodnutí, která si dům jinak dělá podle okolí (dveře, řemeslo, podloubí…), takže jinde vypadá stejně jako doma.
 */
export const TEMPLATE_FORMAT = 'hradby-budova';
export const LIBRARY_FORMAT = 'hradby-knihovna';
/** Víc čtverců nemá žádný dům hry. */
const MOST = 200;
export interface TemplateTile { x: number; y: number; house: HouseTile }
export interface HouseTemplate { format: typeof TEMPLATE_FORMAT; name: string; tiles: TemplateTile[] }
export interface HouseLibrary { format: typeof LIBRARY_FORMAT; buildings: HouseTemplate[] }

/** Zapíše do čtverců domu, jak teď vypadá, aby ho okolí už nezměnilo. */
export function fixLook(w: World, tiles: [number, number][]): void {
  const first = w.structureAt(...tiles[0]!)!;
  const yards = courtyards(w);
  const doors = doorsOf(w, tiles);
  const porch = porchOf(w, tiles, (x, y) => yards[w.tile(x, y)] === 1);
  const common = { craft: craftOf(w, ...tiles[0]!), shed: isShed(w, ...tiles[0]!), water: waterStyle(w, tiles) };
  const row = (x: number, y: number): number[] => SIDES.flatMap(([dx, dy], d) => (w.isLand(x + dx, y + dy) && w.structureAt(x + dx, y + dy)?.type === 'house' && !sameUnit(first, w.structureAt(x + dx, y + dy)) && housesMeet(w, x, y, dx, dy, 0) ? [d] : []));
  // Nejdřív se všechno spočítá, teprve pak zapíše: zapsaný čtverec by měnil odpovědi pro další.
  const out = tiles.map(([x, y]) => ({
    ...common, tower: houseStyle(w, first).rank === 'town' && isCityTower(w, x, y), ...(isHouseTower(w, x, y) ? { spire: true as const } : {}),
    doors: doors.flatMap((e, i) => (e.x === x && e.y === y ? [{ d: e.d, ...(e.back ? { back: true as const } : {}), ...(i === 0 ? { main: true as const } : {}) }] : [])),
    ...(porch?.tiles.has(w.tile(x, y)) ? { porch: porch.d } : {}), ...(row(x, y).length > 0 ? { row: row(x, y) } : {}),
  }));
  tiles.forEach(([x, y], i) => {
    const h = w.structureAt(x, y)!.house!;
    h.proto = { ...(h.proto ?? { unit: h.unit, x, y, turn: 0 }), fixed: out[i]! };
  });
}
/** Dům se zase řídí okolím, jen náhoda mu zůstane stejná. */
export function looseLook(h: HouseTile): void { if (h.proto) { const { fixed: _, ...rest } = h.proto; h.proto = rest; } }

/** Šablona domu na čtverci; text = proč to nejde. */
export function templateOf(w: World, x: number, y: number, name: string): HouseTemplate | string {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (s?.type !== 'house') return 'Do knihovny se ukládá jen dům.';
  if (s.ruined) return 'Ruinu nejdřív obnov, do knihovny se ukládá celý dům.';
  const tiles = unitTiles(w, x, y);
  const houses = tiles.map(([i, j]) => w.structureAt(i, j)!.house!);
  const before = houses.map((h) => h.proto);
  // Zmrazený dům už svůj vzhled zapsaný má.
  if (!houses.every((h) => h.proto?.fixed)) fixLook(w, tiles);
  const [x0, y0] = [Math.min(...tiles.map((t) => t[0])), Math.min(...tiles.map((t) => t[1]))];
  const out = tiles.map(([i, j], k): TemplateTile => { const { shore: _, dent: __, ruin: ___, frozen: ____, ...house } = structuredClone(houses[k]!); return { x: i - x0, y: j - y0, house: { ...house, unit: 1 } }; });
  houses.forEach((h, k) => { if (before[k]) h.proto = before[k]!; else delete h.proto; });
  return { format: TEMPLATE_FORMAT, name: name.trim() || 'Dům', tiles: out };
}

/** Přečte šablonu z cizích dat; co není dům téhle hry, odmítne s vysvětlením. */
export function readTemplate(data: unknown, rules: Rules): HouseTemplate {
  const o = (typeof data === 'object' && data !== null ? data : {}) as Partial<HouseTemplate>;
  if (o.format !== TEMPLATE_FORMAT || !Array.isArray(o.tiles) || o.tiles.length === 0 || o.tiles.length > MOST) throw new Error('Soubor není budova ani knihovna budov.');
  const { styles, materials } = rules.houses;
  const seen = new Set<string>();
  const tiles = o.tiles.map((t): TemplateTile => {
    const h = t?.house as Partial<HouseTile> | undefined;
    if (!Number.isInteger(t?.x) || !Number.isInteger(t?.y) || typeof h !== 'object' || h === null || !Array.isArray(h.floors) || seen.has(`${t.x},${t.y}`)) throw new Error('V šabloně budovy je chyba.');
    if (!styles[h.style ?? ''] || h.floors.length === 0 || h.floors.some((m) => !materials[m])) throw new Error('Budova je ze zástavby nebo materiálu, který hra nezná.');
    seen.add(`${t.x},${t.y}`);
    const { shore: _, dent: __, ruin: ___, frozen: ____, ...house } = houseTile(h, rules);
    return { x: t.x, y: t.y, house: { ...house, unit: 1 } };
  });
  const reached = new Set([`${tiles[0]!.x},${tiles[0]!.y}`]);
  for (const key of reached) { const [x, y] = key.split(',').map(Number) as [number, number]; for (const [dx, dy] of SIDES) if (seen.has(`${x + dx},${y + dy}`)) reached.add(`${x + dx},${y + dy}`); }
  if (reached.size !== seen.size || tiles.some((t) => t.house.style !== tiles[0]!.house.style)) throw new Error('V šabloně budovy je chyba.');
  return { format: TEMPLATE_FORMAT, name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 80) : 'Dům', tiles };
}
/** Jedna budova, nebo celá knihovna ze souboru. */
export function readLibrary(data: unknown, rules: Rules): HouseTemplate[] {
  const o = data as Partial<HouseLibrary> | null;
  return typeof o === 'object' && o !== null && o.format === LIBRARY_FORMAT && Array.isArray(o.buildings) ? o.buildings.map((b) => readTemplate(b, rules)) : [readTemplate(data, rules)];
}

/** Kam padnou čtverce šablony otočené o turn čtvrtin, když je její střed na x, y. */
export function spotsOf(t: HouseTemplate, turn: number, x: number, y: number): TemplateTile[] {
  const q = ((turn % 4) + 4) % 4;
  const at = t.tiles.map((e) => { let [i, j] = [e.x, e.y]; for (let k = 0; k < q; k++) [i, j] = [-j, i]; return [i, j] as const; });
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [cx, cy] = [Math.floor((Math.max(...xs) - x0) / 2), Math.floor((Math.max(...ys) - y0) / 2)];
  return t.tiles.map((e, k) => ({ x: x + at[k]![0] - x0 - cx, y: y + at[k]![1] - y0 - cy, house: turnHouse(e.house, q) }));
}
/** Proč se sem budova z knihovny postavit nedá; null = jde to. */
export function placeProblem(w: World, spots: readonly TemplateTile[]): string | null {
  const style = w.rules.houses.styles[spots[0]?.house.style ?? ''];
  if (!style || spots.some((s) => s.house.floors.some((m) => !w.rules.houses.materials[m]))) return 'Tuhle budovu pravidla mapy neznají.';
  for (const { x, y } of spots) {
    if (!w.isLand(x, y)) return 'Budova by stála zčásti v moři.';
    if (w.viaductAt(x, y)) return 'Budova z knihovny na most nepatří.';
    const s = w.structureAt(x, y);
    if (s && (!s.ruined || s.house?.frozen)) return 'Tady už něco stojí.';
    if (w.rocks[w.tile(x, y)]! > 0) return 'Tady stojí skála.';
    if (w.sources.some((o) => o.x === x && o.y === y)) return 'Na prameni se nestaví.';
  }
  const foot = spots.map(({ x, y }) => footOf(w, x, y));
  return Math.max(...foot) - Math.min(...foot) > style.spread * LEVEL_H + 1e-9 ? 'Svah je tu na tuhle budovu moc velký.' : null;
}
/** Cena: stejná, jako by se budova stavěla po podlažích. */
export function templateCost(rules: Rules, tiles: readonly TemplateTile[]): [string, number][] {
  const sum: Record<string, number> = {};
  for (const { house } of tiles) for (const m of house.floors) for (const [r, n] of Object.entries(rules.houses.materials[m]!.cost)) sum[r] = (sum[r] ?? 0) + n;
  return Object.entries(sum);
}
