import { clutterProblem, CENTER, edgeKey, fenceProblem, fieldProblem, onTerraces, hasClutter, isWicket, landAt, openGround, slotKey, SLOTS } from './clutter';
import { courtyards, doorOf, houseStyle, SIDES, unitTiles } from './houses';
import { type Edge, edgeOf, overWater, pierAt } from './edges';
import { isQuay } from './quays';
import { dressFields } from './fieldItems';
import { lightRamparts, RAMPARTS } from './ramparts';
import { porchOf, roadAt, SQUARE, STREET, townGround } from './roads';
import type { ClutterRule, Land } from './rules';
import { DIRS } from './constants';
import { fillGap, gapOf, stairSlot } from './stairs';
import type { World } from './world';

/** Skupina, kterou si k drobnostem přidává náhodné vybavení. */
export const FIELDS = 'pole';
export interface Area { x0: number; y0: number; x1: number; y1: number }
export interface FurnishWish {
  /** Skupiny z clutter.json a navíc „pole“. */
  groups: string[];
  /** 0–1 */
  density: number;
  /** null = podle domů v okolí. */
  land: Land | null;
}
/** Na jednom náměstí stačí jedna. */
const RARE = new Set(['sloup', 'pranyr']);
type Spot = 'quay' | 'square' | 'street' | 'yard' | 'garden';
/** Kolik čtverců od domu sahá jeho zahrada. */
const REACH = { village: 3, town: 2, castle: 0, church: 0 };
const FURROW: [number, number] = [3, 6];

/**
 * Náhodně vybaví oblast. Kolem vesnických a městských domů narostou zahrady, na jejich hranici ploty s brankou;
 * lavičky, sudy a necky stojí zády ke zdem a plotům, kašny a stánky na náměstích, pole ve volném terénu.
 */
export function furnish(w: World, area: Area, wish: FurnishWish): void {
  const { rng } = w;
  const { items, crops } = w.rules.clutter;
  const want = new Set(wish.groups);
  const density = Math.min(1, Math.max(0, wish.density));
  if (want.has(RAMPARTS)) lightRamparts(w, area, density);
  const inside = (x: number, y: number): boolean => x >= area.x0 && x <= area.x1 && y >= area.y0 && y <= area.y1;
  const tiles: [number, number][] = [];
  for (let y = area.y0; y <= area.y1; y++) for (let x = area.x0; x <= area.x1; x++) if (openGround(w, x, y)) tiles.push([x, y]);
  const edges: Edge[] = [];
  if (Object.values(items).some((r) => r.find?.quay && want.has(r.group))) for (let y = area.y0; y <= area.y1; y++) for (let x = area.x0; x <= area.x1; x++) {
    if (isQuay(w, x, y) || w.bevels[w.tile(x, y)] || pierAt(w, x, y)) for (let d = 0; d < 4; d++) { const e = edgeOf(w, x, y, d); if (e && overWater(w, e)) edges.push(e); }
  }
  if (tiles.length === 0 && edges.length === 0) return;
  const lands = new Map<number, Land>();
  const land = (x: number, y: number): Land => {
    if (wish.land) return wish.land;
    const t = w.tile(x, y);
    if (!lands.has(t)) lands.set(t, landAt(w, x, y));
    return lands.get(t)!;
  };
  const shuffled = <T,>(list: T[]): T[] => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
  const ground = townGround(w);
  const yards = courtyards(w);
  const chance = (p: number): boolean => rng.range(0, 1) < p;

  // Domy v oblasti a kousek za ní: dveře zůstanou volné a zahrady vědí, komu patří.
  const shut = new Set<number>(); // čtverec * 4 + strana, kam se nic nestaví
  const steps = new Set<number>(); // čtverec přede dveřmi
  const homes: { tiles: [number, number][]; reach: number; door: { x: number; y: number; d: number } | null }[] = [];
  const seen = new Set<number>();
  for (let y = area.y0 - 4; y <= area.y1 + 4; y++) for (let x = area.x0 - 4; x <= area.x1 + 4; x++) {
    const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
    if (s?.type !== 'house' || s.ruined || seen.has(w.tile(x, y)) || w.viaductAt(x, y)) continue;
    const own = unitTiles(w, x, y);
    for (const [i, j] of own) seen.add(w.tile(i, j));
    const door = doorOf(w, own);
    if (door) {
      const [i, j] = [door.x + SIDES[door.d]![0], door.y + SIDES[door.d]![1]];
      steps.add(w.tile(i, j));
      shut.add(w.tile(i, j) * 4 + ((door.d + 2) % 4));
    }
    const porch = porchOf(w, own, () => false);
    if (porch) for (const t of porch.tiles) { const [i, j] = [(t % w.w) + SIDES[porch.d]![0], Math.floor(t / w.w) + SIDES[porch.d]![1]]; if (w.isLand(i, j)) shut.add(w.tile(i, j) * 4 + ((porch.d + 2) % 4)); }
    homes.push({ tiles: own, reach: REACH[houseStyle(w, s).rank], door });
  }

  // Zahrady rostou od všech domů zároveň, dokud nenarazí na cestu, dlažbu, vodu nebo sousedovu zahradu.
  const owner = new Map<number, number>();
  let front: { x: number; y: number; h: number; left: number }[] = homes.flatMap((h, i) => h.tiles.map(([x, y]) => ({ x, y, h: i, left: h.reach })));
  while (front.length > 0) {
    const next: typeof front = [];
    for (const f of front) {
      if (f.left <= 0) continue;
      // I přes roh, aby zahrada byla obdélník a ne kosočtverec.
      for (const [dx, dy] of DIRS) {
        const [x, y] = [f.x + dx, f.y + dy];
        if (dx !== 0 && dy !== 0 && !openGround(w, x, f.y) && !openGround(w, f.x, y)) continue;
        if (!openGround(w, x, y) || !inside(x, y) || w.roads[w.tile(x, y)] || yards[w.tile(x, y)] || w.fields[w.tile(x, y)] || owner.has(w.tile(x, y))) continue;
        if (Math.abs(w.ground(x + 0.5, y + 0.5) - w.ground(f.x + 0.5, f.y + 0.5)) > 1.2) continue;
        owner.set(w.tile(x, y), f.h);
        next.push({ x, y, h: f.h, left: f.left - 1 });
      }
    }
    front = next;
  }
  const gardens = new Map<number, [number, number][]>();
  for (const [t, h] of owner) { const list = gardens.get(h) ?? []; list.push([t % w.w, Math.floor(t / w.w)]); gardens.set(h, list); }

  // Ploty po hranicích zahrad. O společnou hranici se postará ten, kdo přijde první.
  if (want.has('ploty')) for (const [h, garden] of [...gardens].sort((a, b) => a[0] - b[0])) {
    if (garden.length < 3 || !chance(0.35 + 0.65 * density)) continue;
    const kinds = Object.entries(items).filter(([, r]) => r.place === 'edge' && !isWicket(r) && !r.burnt && r.lands.includes(land(...garden[0]!)));
    if (kinds.length === 0) continue;
    const [kind, rule] = kinds[rng.int(kinds.length)]!;
    const { door } = homes[h]!;
    const at = door ? [door.x + SIDES[door.d]![0], door.y + SIDES[door.d]![1]] : garden[0]!;
    let gate = -1;
    let least = Infinity;
    const line: number[] = [];
    for (const [x, y] of garden) for (const [d, [dx, dy]] of SIDES.entries()) {
      const [i, j] = [x + dx, y + dy];
      if (!w.isLand(i, j) || owner.get(w.tile(i, j)) === h || fenceProblem(w, x, y, d, kind) || !openGround(w, i, j)) continue;
      const e = edgeKey(w, x, y, d);
      // Branka vede nejraději na cestu nebo do ulice a co nejblíž ke dveřím.
      const cost = Math.abs(x - at[0]!) + Math.abs(y - at[1]!) - (w.roads[w.tile(i, j)] ? 4 : 0) + (owner.has(w.tile(i, j)) ? 8 : 0);
      if (cost < least) { least = cost; gate = e; }
      if (!w.fences.has(e)) line.push(e);
    }
    for (const e of line) w.fences.set(e, kind);
    if (gate >= 0 && rule.gate) w.fences.set(gate, rule.gate);
  }

  // Čtverec, kterému by věc uprostřed zahradila průchod, zůstane volný.
  const narrow = (x: number, y: number): boolean => {
    const open = SIDES.map(([dx, dy]) => w.isLand(x + dx, y + dy) && !w.structureAt(x + dx, y + dy));
    return (!open[0] && !open[2]) || (!open[1] && !open[3]);
  };
  /** Stojí poblízku věc stejného druhu, u vody jakákoli voda? */
  const near = (kind: string, x: number, y: number, r: number): boolean => {
    const same = (k: string | undefined): boolean => k !== undefined && (k === kind || (items[kind]!.group === 'voda' && items[k]!.group === 'voda'));
    for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (w.isLand(i, j)) for (let s = CENTER; s < CENTER + 4; s++) if (same(w.clutter.get(slotKey(w, i, j, s)))) return true;
    return false;
  };
  const choose = (spot: Spot, place: ClutterRule['place'], l: Land, ok: (kind: string) => boolean): string | null => {
    const list = Object.entries(items).filter(([k, r]) => r.place === place && want.has(r.group) && r.lands.includes(l) && (r.find?.[spot] ?? 0) > 0 && ok(k));
    let pick = rng.range(0, 1) * list.reduce((n, [, r]) => n + r.find![spot]!, 0);
    for (const [k, r] of list) { pick -= r.find![spot]!; if (pick <= 0) return k; }
    return null;
  };
  const spotOf = (x: number, y: number): Spot | null => {
    const t = w.tile(x, y);
    if (yards[t] === 1) return 'yard';
    if (ground[t] === SQUARE) return 'square';
    if (ground[t] === STREET) return 'street';
    if (roadAt(w, x, y)) return null;
    return owner.has(t) ? 'garden' : null;
  };
  const put = (kind: string, x: number, y: number, slot: number): boolean => { if (clutterProblem(w, kind, x, y, slot)) return false; w.clutter.set(slotKey(w, x, y, slot), kind); return true; };

  /** Hrany nábřeží a mol. Nejdřív schody a žebříky, pak věci na kraji a nakonec čluny; mezi věcmi zůstává volný kraj. */
  const dockside = (): void => {
    const family = (kind: string): string => kind.split('_')[0]!;
    const spread = 1.6 - 0.6 * density;
    // Mezera v nábřeží je pro schodiště nejlepší místo, proto přijde na řadu první.
    for (const [x, y] of [...edges.filter((e) => !e.pier).map((e): [number, number] => [e.berth.x, e.berth.y])]) {
      const gap = gapOf(w, x, y);
      if (!gap || stairSlot(w, w.tile(x, y)) >= 0 || !chance(0.4 + 0.6 * density)) continue;
      const kind = Object.keys(items).find((k) => items[k]!.cut === 'gap' && items[k]!.lands.includes(land(x, y)) && !items[k]!.stone === gap.wood);
      const fill = kind && fillGap(w, kind, x, y, gap.d);
      if (fill) for (const t of fill.tiles) w.clutter.set(t * SLOTS + fill.slot, fill.kind);
    }
    const inUse = (at: { x: number; y: number; slot: number }): string | undefined => w.clutter.get(slotKey(w, at.x, at.y, at.slot));
    for (const pass of ['edge', 'deck', 'berth'] as const) {
      const spot = (e: Edge): { x: number; y: number; slot: number } => (pass === 'berth' ? e.berth : e);
      const fits = (r: ClutterRule): boolean => (pass === 'berth' ? r.water === true : !r.water && (r.edge !== undefined) === (pass === 'edge'));
      // Co na kraji už stojí, třeba od hráče, se do rozestupů počítá taky.
      const near = edges.flatMap((e) => { const k = inUse(spot(e)); return k ? [{ e, k }] : []; });
      const away = (e: Edge, r: number, same: (k: string) => boolean): boolean => !near.some((n) => same(n.k) && Math.hypot(n.e.px - e.px, n.e.pz - e.pz) < r);
      // Schody nejraději tam, kde pod zdí začíná molo.
      const order = shuffled(edges);
      if (pass === 'edge') order.sort((a, b) => Number(!b.pier && pierAt(w, b.berth.x, b.berth.y) !== null) - Number(!a.pier && pierAt(w, a.berth.x, a.berth.y) !== null));
      for (const e of order) {
        const at = spot(e);
        if (inUse(at) || shut.has(w.tile(e.x, e.y) * 4 + e.slot) || !away(e, (pass === 'berth' ? 2.4 : 1.8) * spread, () => true) || !chance(density * (pass === 'berth' ? 0.5 : 0.75))) continue;
        const kind = choose('quay', 'side', land(e.x, e.y), (k) => fits(items[k]!) && away(e, (items[k]!.gap ?? 4) * spread, (o) => family(o) === family(k)) && clutterProblem(w, k, at.x, at.y, at.slot) === null);
        if (kind && put(kind, at.x, at.y, at.slot)) near.push({ e, k: kind });
      }
    }
  };

  // Uprostřed každého náměstí a dvora nejdřív voda.
  if (want.has('voda')) {
    const done = new Set<number>();
    for (const [x, y] of tiles) {
      const spot = spotOf(x, y);
      if ((spot !== 'square' && spot !== 'yard') || done.has(w.tile(x, y))) continue;
      const part: [number, number][] = [[x, y]];
      done.add(w.tile(x, y));
      for (let k = 0; k < part.length; k++) for (const [dx, dy] of SIDES) {
        const [i, j] = [part[k]![0] + dx, part[k]![1] + dy];
        if (!inside(i, j) || !openGround(w, i, j) || done.has(w.tile(i, j)) || spotOf(i, j) !== spot) continue;
        done.add(w.tile(i, j));
        part.push([i, j]);
      }
      if (part.length < 8 || part.some(([i, j]) => { const c = [4, 5, 6, 7].map((s) => w.clutter.get(slotKey(w, i, j, s))).find(Boolean); return c !== undefined && items[c]!.group === 'voda'; })) continue;
      const [cx, cy] = [part.reduce((n, p) => n + p[0], 0) / part.length, part.reduce((n, p) => n + p[1], 0) / part.length];
      const free = part.filter(([i, j]) => !steps.has(w.tile(i, j)) && !narrow(i, j) && w.trees[w.tile(i, j)]!.length === 0);
      free.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
      // Na návsi vyvěrá pramen, kašny a fontány patří do města.
      let [rural, urban] = [0, 0];
      for (const [i, j] of part) for (const [dx, dy] of SIDES) { const s = w.isLand(i + dx, j + dy) ? w.structureAt(i + dx, j + dy) : null; if (s?.type === 'house') { if (houseStyle(w, s).rank === 'village') rural++; else urban++; } }
      const fits = (k: string): boolean => items[k]!.group === 'voda' && (spot !== 'square' || items[k]!.tags.includes('vesnice') === (rural > urban));
      const kind = choose(spot, 'center', land(x, y), fits);
      if (kind && free[0]) put(kind, ...free[0], CENTER + rng.int(4));
    }
  }

  for (const [x, y] of shuffled(tiles)) {
    const spot = spotOf(x, y);
    const t = w.tile(x, y);
    if (!spot || w.fields[t]) continue;
    const l = land(x, y);
    // Ke stěnám a plotům.
    for (const d of shuffled([0, 1, 2, 3])) {
      const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
      if (!w.isLand(i, j) || shut.has(t * 4 + d) || w.clutter.has(slotKey(w, x, y, d))) continue;
      const s = w.structureAt(i, j);
      const fence = w.fences.get(edgeKey(w, x, y, d));
      const back = (s !== null && !s.ruined && (s.type === 'house' || s.type === 'wall')) || (fence !== undefined && !isWicket(items[fence]!));
      if (!back || !chance(density * (spot === 'street' ? 0.35 : spot === 'garden' ? 0.4 : 0.55))) continue;
      const kind = choose(spot, 'side', l, () => true);
      if (kind) put(kind, x, y, d);
    }
    if (steps.has(t) || narrow(x, y) || !chance(density * { quay: 0, square: 0.16, street: 0, yard: 0.12, garden: 0.28 }[spot])) continue;
    if ([4, 5, 6, 7].some((s) => w.clutter.has(slotKey(w, x, y, s)))) continue;
    const kind = choose(spot, 'center', l, (k) => !near(k, x, y, items[k]!.group === 'voda' ? 9 : RARE.has(k) ? 14 : k.startsWith('stanek') ? 1 : 4));
    if (kind) put(kind, x, y, CENTER + rng.int(4));
  }

  dockside();

  if (!want.has(FIELDS)) return;
  const sown: [number, string][] = [];
  const sow = (x: number, y: number, crop: string): void => { if (fieldProblem(w, x, y) === null) { w.fields[w.tile(x, y)] = w.cropIds.indexOf(crop) + 1; w.worn.delete(w.tile(x, y)); w.ashes.delete(w.tile(x, y)); sown.push([w.tile(x, y), crop]); } };
  const cropsOf = (l: Land): string[] => w.cropIds.filter((id) => crops[id]!.lands.includes(l));
  // Zelinářský záhon v zahradě.
  for (const garden of gardens.values()) for (const [x, y] of garden) {
    if (steps.has(w.tile(x, y)) || hasClutter(w, w.tile(x, y)) || !chance(density * 0.16)) continue;
    const list = cropsOf(land(x, y)).filter((id) => !['grain', 'stalk'].includes(crops[id]!.look) && !onTerraces(w, id));
    if (list.length > 0) sow(x, y, list[rng.int(list.length)]!);
  }
  // Pole: obdélníky ve volném terénu, mezi nimi zůstává mez.
  const flat = (x: number, y: number): boolean => { const k = w.corners(x, y); return Math.max(...k) - Math.min(...k) < 0.4; };
  /** Ve svahu si pole udělá terasy, polovina z nich patří vinicím, chmelnicím a citrusům. */
  const free = (x: number, y: number, hill: boolean): boolean => inside(x, y) && fieldProblem(w, x, y) === null && !owner.has(w.tile(x, y)) && !yards[w.tile(x, y)] && (hill || flat(x, y));
  for (const [x, y] of shuffled(tiles)) {
    const hill = !flat(x, y);
    if (!free(x, y, hill) || !chance(density * 0.75)) continue;
    const [a, b] = [FURROW[0] + rng.int(FURROW[1] - FURROW[0] + 1), FURROW[0] - 1 + rng.int(3)];
    const [sx, sy] = chance(0.5) ? [a, b] : [b, a];
    let ok = true;
    for (let j = -1; j <= sy && ok; j++) for (let i = -1; i <= sx && ok; i++) {
      const edge = i < 0 || j < 0 || i === sx || j === sy;
      ok = edge ? !w.isLand(x + i, y + j) || w.fields[w.tile(x + i, y + j)] === 0 : free(x + i, y + j, hill);
    }
    if (!ok) continue;
    const all = cropsOf(land(x, y));
    const terraces = hill && chance(0.5) ? all.filter((id) => onTerraces(w, id)) : [];
    const list = terraces.length > 0 ? terraces : all;
    if (list.length === 0) continue;
    const crop = list[rng.int(list.length)]!;
    for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) sow(x + i, y + j, crop);
  }
  dressFields(w.rules, w.climate.season, sown, w.clutter);
}
