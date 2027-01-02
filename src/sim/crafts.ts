import { centerItem } from './clutter';
import { LEVEL_H, SUB } from './constants';
import { cutAt, doorAt, isGone, noDoor, houseStyle, housesMeet, isMasonry, isShed, seedOf, SIDES, unitBase, unitTiles } from './houses';
import { roadAt } from './roads';
import type { CraftRule, CraftWhen, Rules } from './rules';
import type { World } from './world';

/**
 * Řemesla a stavby u vody. Většinou se poznají samy podle materiálu, půdorysu a okolí; hráč je smí i vybrat.
 * U vody si dům pamatuje, na které zdi má kolo, molo nebo koželužskou lávku (HouseTile.shore), aby nezmizelo, když hladina klesne.
 */
export const NO_CRAFT = 'zadne';
export interface Shore {
  /** Strana v pořadí SIDES. */
  d: number;
  /** rybnik = molo s pramicí na rybníku poblízku; stojí na břehu ve čtverci at a míří na stranu d. */
  kind: 'kolo' | 'molo' | 'lavka' | 'rybnik';
  at?: [number, number];
  /** Náhon mlýnského kola. */
  race?: Race;
}
export const SHORE_KINDS = ['kolo', 'molo', 'lavka', 'rybnik'];

/** Od kolika čtverců je vesnický dům dost velký na mlýn nebo stodolu. */
export const MILL_TILES = 3;
/** Dva stejní řemeslníci, kteří vzniknou sami, jsou od sebe aspoň takhle daleko. */
const APART = { village: 10, town: 6 };
/** Nejmenší rychlost proudu, u které vznikne vodní mlýn. */
export const MILL_FLOW = 0.1;

function pick(...n: number[]): number {
  let h = 0x9e3779b9;
  for (const v of n) { h = Math.imul(h ^ v, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); }
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

interface Crafts { key: string; /** První čtverec domu → řemeslo. */ of: Map<number, string>; units: [number, number][][]; first: Int32Array }
const known = new WeakMap<World, Crafts>();
export function craftsOf(w: World): Crafts {
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads}`;
  const old = known.get(w);
  if (old?.key === key) return old;
  const { crafts } = w.rules.houses;
  const all: Crafts = { key, of: new Map(), units: [], first: new Int32Array(w.w * w.h).fill(-1) };
  const placed: { id: string; x: number; y: number }[] = [];
  for (const [t, s] of w.structures.entries()) {
    if (s?.type !== 'house' || s.ruined || all.first[t]! >= 0) continue;
    const tiles = unitTiles(w, t % w.w, Math.floor(t / w.w));
    for (const [x, y] of tiles) all.first[w.tile(x, y)] = t;
    const { rank, signs } = houseStyle(w, s);
    if ((rank !== 'village' && rank !== 'town') || (rank === 'village' && w.viaductAt(...tiles[0]!))) continue;
    all.units.push(tiles);
    const fixed = s.house!.proto?.fixed;
    const wish = s.house!.craft ?? (fixed ? fixed.craft ?? NO_CRAFT : undefined);
    if (wish === NO_CRAFT || isShed(w, ...tiles[0]!)) continue;
    if (wish !== undefined && crafts[wish]?.rank === rank) { all.of.set(t, wish); continue; }
    const id = fits(w, tiles, rank);
    if (!id || (rank === 'town' && pick(seedOf(s.house!), 1) >= signs)) continue;
    // Mlýny a řemesla u vody si místo vybírají sama, ostatní se v okolí neopakují.
    const [x, y] = tiles[0]!;
    const near = crafts[id]!.when!.near;
    if ((near === 'cesta' || near === 'brana') && placed.some((p) => p.id === id && Math.hypot(p.x - x, p.y - y) < APART[rank as 'town' | 'village'])) continue;
    placed.push({ id, x, y });
    all.of.set(t, id);
  }
  known.set(w, all);
  return all;
}
export function craftOf(w: World, x: number, y: number): string | null {
  const c = craftsOf(w);
  return c.of.get(c.first[w.tile(x, y)]!) ?? null;
}

/** První řemeslo z houses.json, kterému dům stavbou a okolím vyhoví. */
function fits(w: World, tiles: [number, number][], rank: string): string | null {
  return Object.entries(w.rules.houses.crafts).find(([, c]) => c.rank === rank && c.when && matches(w, tiles, c.when) && place(w, tiles, c.when.near))?.[0] ?? null;
}
/** Sedí materiál, počet podlaží a velikost? Na okolí se neptá. */
export function matches(w: World, tiles: [number, number][], c: CraftWhen): boolean {
  const floors = tiles.map(([x, y]) => w.structureAt(x, y)!.house!.floors);
  const top = Math.max(...floors.map((f) => f.length));
  const within = (n: number, r?: [number, number]): boolean => !r || (n >= r[0] && n <= r[1]);
  return within(tiles.length, c.tiles) && within(top, c.floors) && floors.every((f) => (!c.ground || c.ground.includes(f[0]!)) && (!c.upper || f.slice(1).every((m) => c.upper!.includes(m))));
}
/** Jak daleko od městské brány ještě kuje kovář. */
const GATE = 4;
function place(w: World, tiles: [number, number][], near: CraftWhen['near']): boolean {
  const shore = (...kinds: Shore['kind'][]): boolean => tiles.some(([x, y]) => w.structureAt(x, y)!.house!.shore?.some((e) => kinds.includes(e.kind)));
  switch (near) {
    case 'cesta': return tiles.some(([x, y]) => SIDES.some(([dx, dy]) => roadAt(w, x + dx, y + dy) !== null));
    case 'proud': return shore('kolo');
    case 'voda': return shore('molo', 'lavka');
    case 'brana': return tiles.some(([x, y]) => { for (let j = y - GATE; j <= y + GATE; j++) for (let i = x - GATE; i <= x + GATE; i++) if (w.isLand(i, j) && w.structureAt(i, j)?.type === 'gate') return true; return false; });
    case 'volno': return windTower(w, tiles);
    default: return true;
  }
}

/** Pravidlo řemesla slovy; stejný text ukazuje hra i dokumentace. */
export function craftText(rules: Rules, c: CraftRule): string {
  const { when } = c;
  if (!when) return 'jen ruční výběr';
  const list = (ids: string[]): string => ids.map((m) => rules.houses.materials[m]!.name.toLowerCase()).join(' nebo ');
  const range = ([a, b]: [number, number], one: string, few: string, many: string): string => {
    const word = (n: number): string => (n === 1 ? one : n < 5 ? few : many);
    return a === b ? `${a} ${word(a)}` : b >= 9 ? `aspoň ${a} ${word(a)}` : `${a} až ${b} ${word(b)}`;
  };
  const near = {
    cesta: 'u cesty', voda: 'zeď u vody', proud: 'zeď u proudící vody', brana: `nejvýš ${GATE} čtverce od brány`,
    volno: 'dva čtverce kolem volné, jediný čtverec o podlaží vyšší a pod ním kamenné přízemí (v poušti jakékoli zděné)',
  };
  return [
    when.floors && (when.floors[1] === 1 ? 'přízemní' : range(when.floors, 'podlaží', 'podlaží', 'podlaží')), when.ground && `přízemí: ${list(when.ground)}`, when.upper && `patro: ${list(when.upper)}`,
    when.tiles && range(when.tiles, 'čtverec', 'čtverce', 'čtverců'), when.near && near[when.near],
  ].filter(Boolean).join(', ');
}

/** Větrný mlýn stojí sám, má jediný čtverec vyšší než zbytek domu a pod ním kamennou podezdívku (v poušti jakoukoli zděnou). */
function windTower(w: World, tiles: [number, number][]): boolean {
  if (tiles.length < MILL_TILES) return false;
  const floors = (x: number, y: number): string[] => w.structureAt(x, y)!.house!.floors;
  const high = tiles.filter(([x, y]) => floors(x, y).length > 1);
  if (high.length !== 1) return false;
  const under = w.rules.houses.materials[floors(...high[0]!)[0]!]!;
  if (houseStyle(w, w.structureAt(...tiles[0]!)!).look === 'desert' ? !isMasonry(under) : under.style !== 'stone') return false;
  const own = new Set(tiles.map(([x, y]) => w.tile(x, y)));
  for (const [x, y] of tiles) for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) if (w.isLand(i, j) && !own.has(w.tile(i, j)) && w.structureAt(i, j)) return false;
  return true;
}
/** Čtverec, nad kterým se točí větrný mlýn: nejvyšší, a když jsou stejné, první. Strana, kam míří lopatky, je volná a co nejdál od zbytku domu. */
export function windmillAt(w: World, tiles: [number, number][]): { x: number; y: number; d: number } {
  const n = (x: number, y: number): number => w.structureAt(x, y)!.house!.floors.length;
  const [x, y] = tiles.reduce((a, b) => (n(...b) > n(...a) ? b : a));
  const own = (d: number, k: number): number => (tiles.some(([i, j]) => i === x + SIDES[d]![0] * k && j === y + SIDES[d]![1] * k) ? 1 : 0);
  const score = (d: number): number => own(d, 1) * 10 - own((d + 2) % 4, 1) + [0.2, 0, 0.3, 0.4][d]!;
  return { x, y, d: [0, 1, 2, 3].reduce((a, b) => (score(b) < score(a) ? b : a)) };
}

// ---------------------------------------------------------------- břeh

/** Jak daleko za hranou čtverce smí voda začínat a jak hluboko pod podlahou smí být. */
const REACH = 0.7;
const DROP = 2 * LEVEL_H + 0.1;
export interface Bank { /** Vzdálenost vody od hrany čtverce. */ gap: number; level: number; /** Rychlost podél osy x a y. */ flow: [number, number] }
/** Voda před zdí domu na straně d, nebo null. */
export function bankAt(w: World, x: number, y: number, d: number): Bank | null {
  const [dx, dy] = SIDES[d]!;
  const { water } = w;
  for (let g = 0.1; g <= REACH; g += 1 / SUB) {
    const i = w.cellAt(x + 0.5 + dx * (0.5 + g), y + 0.5 + dy * (0.5 + g));
    if (water.sea[i] || water.depth[i]! < 0.08) continue;
    // Voda musí být podél celé zdi; na svahu vedle břehu sahá jen k jednomu jejímu kraji.
    if ([-0.3, 0.3].some((o) => w.depthAt(x + 0.5 + dx * (0.5 + g) - dy * o, y + 0.5 + dy * (0.5 + g) + dx * o) < 0.05)) continue;
    // Proud se měří na celém sousedním čtverci, u zdi samotné voda skoro stojí.
    let [u, v, n] = [0, 0, 0];
    for (let cy = 0; cy < SUB; cy++) for (let cx = 0; cx < SUB; cx++) {
      const c = ((y + dy) * SUB + cy) * water.nx + (x + dx) * SUB + cx;
      const depth = water.depth[c]!;
      if (depth < 0.03) continue;
      n++;
      u += (water.qx[c - 1]! + water.qx[c]!) / 2 / depth;
      v += (water.qy[c - water.nx]! + water.qy[c]!) / 2 / depth;
    }
    return { gap: g - 0.1, level: water.surface(i), flow: n > 0 ? [u / n, v / n] : [0, 0] };
  }
  return null;
}
/** Může na téhle zdi být kolo nebo molo? Před ní musí být volno a zem níž než podlaha. */
export function openShore(w: World, x: number, y: number, d: number, base: number): boolean {
  const [dx, dy] = SIDES[d]!;
  const [i, j] = [x + dx, y + dy];
  return w.isLand(i, j) && !cutAt(w, x, y, 0) && !w.structureAt(i, j) && !w.viaductAt(i, j) && !housesMeet(w, x, y, dx, dy, 0) && w.ground(i + 0.5, j + 0.5) < base - 0.1;
}

/** Projde domy u vody a řekne, kde má přibýt nebo zmizet kolo či molo. Voda se mění pořád, proto se volá jen občas. */
export function shoreChanges(w: World): { tile: number; shore: Shore[] }[] {
  const out: { tile: number; shore: Shore[] }[] = [];
  for (const tiles of craftsOf(w).units) {
    const h = w.structureAt(...tiles[0]!)!.house!;
    const { rank } = houseStyle(w, w.structureAt(...tiles[0]!)!);
    const bridge = w.viaductAt(...tiles[0]!) !== null;
    const base = unitBase(w, ...tiles[0]!);
    const want = new Map<number, Shore[]>();
    const add = (x: number, y: number, e: Shore): void => { const t = w.tile(x, y); want.set(t, [...(want.get(t) ?? []), e]); };
    const has = (x: number, y: number, d: number, kind: Shore['kind']): boolean => w.structureAt(x, y)!.house!.shore?.some((e) => e.d === d && e.kind === kind) ?? false;
    const wet = (x: number, y: number, d: number): Bank | null => { const b = bankAt(w, x, y, d); return b && b.level > base - DROP && b.level < base + 0.05 ? b : null; };
    if (!bridge && rank === 'village' && (h.craft === 'vodni_mlyn' || (h.craft === undefined && tiles.length >= MILL_TILES && !isShed(w, ...tiles[0]!)))) {
      let best: { x: number; y: number; d: number; v: number } | null = null;
      for (const [x, y] of tiles) for (let d = 0; d < 4; d++) {
        if (!openShore(w, x, y, d, base) || doorAt(w, x, y, d, 0) !== null) continue;
        if (has(x, y, d, 'kolo')) { best = { x, y, d, v: Infinity }; continue; }
        const b = wet(x, y, d);
        if (!b) continue;
        const v = Math.hypot(...b.flow);
        if ((h.craft === 'vodni_mlyn' || v >= MILL_FLOW) && v > (best?.v ?? -1)) best = { x, y, d, v };
      }
      if (best) add(best.x, best.y, { d: best.d, kind: 'kolo' });
    }
    // Koželuh má u vody lávku, kde máchá kůže.
    const tanner = w.rules.houses.crafts.kozeluh;
    if (!bridge && rank === 'village' && (h.craft === 'kozeluh' || (h.craft === undefined && tanner?.when && matches(w, tiles, tanner.when)))) {
      const spots = tiles.flatMap(([x, y]) => [0, 1, 2, 3].map((d) => ({ x, y, d }))).filter((e) => openShore(w, e.x, e.y, e.d, base) && !isGone(w.structureAt(e.x, e.y)!.house, 'molo', e.d) && doorAt(w, e.x, e.y, e.d, 0) === null);
      const e = spots.find((o) => has(o.x, o.y, o.d, 'lavka')) ?? spots.find((o) => wet(o.x, o.y, o.d));
      if (e) add(e.x, e.y, { d: e.d, kind: 'lavka' });
    }
    if (!bridge && rank === 'town' && !isShed(w, ...tiles[0]!)) for (let d = 0; d < 4; d++) {
      const [dx] = SIDES[d]!;
      const [along, across] = dx !== 0 ? [1, 0] : [0, 1];
      const front = tiles.filter(([x, y]) => openShore(w, x, y, d, base) && !isGone(w.structureAt(x, y)!.house, 'molo', d) && !noDoor(doorAt(w, x, y, d, 0))).sort((a, b) => a[across]! - b[across]! || a[along]! - b[along]!);
      for (let i = 0; i < front.length;) {
        let j = i + 1;
        while (j < front.length && front[j]![across] === front[i]![across] && front[j]![along] === front[j - 1]![along]! + 1) j++;
        // Dlouhé průčelí má vstup z vody zhruba na každém třetím čtverci.
        const run = front.slice(i, j);
        const parts = Math.max(1, Math.round(run.length / 3));
        for (let k = 0; k < parts; k++) {
          const piece = run.slice(Math.floor((k * run.length) / parts), Math.floor(((k + 1) * run.length) / parts));
          const kept = piece.find(([x, y]) => has(x, y, d, 'molo'));
          const mid = (piece.length - 1) / 2;
          const site = kept ?? piece.map((p, n) => ({ p, far: Math.abs(n - mid) })).sort((a, b) => a.far - b.far).find(({ p }) => wet(...p, d))?.p;
          if (site) add(...site, { d, kind: 'molo' });
        }
        i = j;
      }
    }
    for (const [x, y] of tiles) {
      const t = w.tile(x, y);
      const then = w.structures[t]!.house!.shore ?? [];
      // Molo na rybníku spravuje pondPiers a náhon settleRaces.
      const now = [...(want.get(t) ?? []).map((e) => then.find((o) => o.d === e.d && o.kind === e.kind) ?? e), ...then.filter((e) => e.kind === 'rybnik')];
      if (now.length !== then.length || now.some((e, i) => e.d !== then[i]!.d || e.kind !== then[i]!.kind)) out.push({ tile: t, shore: now });
    }
  }
  return out;
}

// ---------------------------------------------------------------- rybník

/** Jak daleko od vesnického domu smí rybník být a jak je velký. */
const POND_NEAR = 6;
const POND_SIZE = [4, 140];
/** U rybníka se stojatou vodou poblízku vsi vznikne molo s pramicí; patří nejbližšímu domu. True, když se něco změnilo. */
export function pondPiers(w: World): boolean {
  const owners: { t: number; x: number; y: number }[] = [];
  const has: Shore[] = [];
  let changed = false;
  w.structures.forEach((s, t) => {
    if (s?.type !== 'house') return;
    const [x, y] = [t % w.w, Math.floor(t / w.w)];
    const h = s.house!;
    const mine = h.shore?.find((e) => e.kind === 'rybnik');
    if (mine) {
      const [i, j] = mine.at!;
      const [a, b] = [i + SIDES[mine.d]![0], j + SIDES[mine.d]![1]];
      if (!s.ruined && h.craft !== NO_CRAFT && !isGone(h, 'rybnik') && [[i, j], [a, b]].every(([p, q]) => w.isLand(p!, q!) && !w.structureAt(p!, q!) && !w.viaductAt(p!, q!) && centerItem(w, w.tile(p!, q!)) === null) && w.ground(a + 0.5, b + 0.5) < w.ground(i + 0.5, j + 0.5)) { has.push(mine); return; }
      h.shore = h.shore!.filter((e) => e !== mine);
      if (h.shore.length === 0) delete h.shore;
      changed = true;
    }
    if (!s.ruined && h.craft !== NO_CRAFT && houseStyle(w, s).rank === 'village' && !w.viaductAt(x, y) && !isShed(w, x, y)) owners.push({ t, x, y });
  });
  if (owners.length === 0) return changed;
  const seen = new Uint8Array(w.w * w.h);
  const deep = (x: number, y: number): boolean => { const i = w.isLand(x, y) ? w.cellAt(x + 0.5, y + 0.5) : -1; return i >= 0 && !w.water.sea[i] && w.water.depth[i]! > 0.2; };
  for (let t = 0; t < seen.length; t++) {
    if (seen[t] || !deep(t % w.w, Math.floor(t / w.w))) continue;
    seen[t] = 1;
    const pond: [number, number][] = [[t % w.w, Math.floor(t / w.w)]];
    let [open, flow] = [false, 0];
    for (let k = 0; k < pond.length; k++) {
      const [x, y] = pond[k]!;
      const i = w.cellAt(x + 0.5, y + 0.5);
      flow += Math.hypot(w.water.qx[i]!, w.water.qy[i]!) / w.water.depth[i]!;
      for (const [dx, dy] of SIDES) {
        const [a, b] = [x + dx, y + dy];
        if (!w.isLand(a, b)) { open = true; continue; }
        if (w.water.sea[w.cellAt(a + 0.5, b + 0.5)]) open = true;
        if (!seen[w.tile(a, b)] && deep(a, b)) { seen[w.tile(a, b)] = 1; pond.push([a, b]); }
      }
    }
    if (open || pond.length < POND_SIZE[0]! || pond.length > POND_SIZE[1]! || flow / pond.length > 0.04) continue;
    if (has.some((e) => pond.some(([x, y]) => Math.abs(x - e.at![0]) + Math.abs(y - e.at![1]) <= 2))) continue;
    // Molo potřebuje suchý břeh, dva čtverce hloubky před sebou a volno.
    const free = (x: number, y: number): boolean => w.isLand(x, y) && !w.structureAt(x, y) && !w.viaductAt(x, y) && centerItem(w, w.tile(x, y)) === null;
    let best: { t: number; at: [number, number]; d: number; far: number } | null = null;
    for (const [x, y] of pond) for (const [d, [dx, dy]] of SIDES.entries()) {
      const at: [number, number] = [x - dx, y - dy];
      if (!free(x, y) || !free(...at) || deep(...at) || !deep(x + dx, y + dy) || !free(x + dx, y + dy) || w.trees[w.tile(...at)]!.length > 0 || w.fields[w.tile(...at)] || w.ground(at[0] + 0.5, at[1] + 0.5) > w.water.surface(w.cellAt(x + 0.5, y + 0.5)) + 0.6) continue;
      for (const o of owners) { const far = Math.hypot(o.x - at[0], o.y - at[1]); if (far <= POND_NEAR && far < (best?.far ?? Infinity) - 1e-9) best = { t: o.t, at, d, far }; }
    }
    if (!best) continue;
    const h = w.structures[best.t]!.house!;
    // Molo, které hráč uklidil, nepostaví ani soused.
    if (isGone(h, 'rybnik')) continue;
    if (h.shore?.some((e) => e.kind === 'rybnik')) continue;
    const e: Shore = { d: best.d, kind: 'rybnik', at: best.at };
    h.shore = [...(h.shore ?? []), e];
    has.push(e);
    changed = true;
  }
  return changed;
}

// ---------------------------------------------------------------- sloh u vody

/**
 * Městský dům s molem má sloh podle zdiva: kámen a hrázdění dají Benátky (evropské i islámské), samé cihly nebo cihly s kamenem
 * sever – Amsterodam a Gdaňsk. Pouštní cihlový dům má arabské nábřeží, ostatní směsi obyčejné.
 */
export type WaterStyle = 'benatky' | 'sever' | 'arab' | 'prosty';
export function waterStyle(w: World, tiles: [number, number][]): WaterStyle | null {
  const first = w.structureAt(...tiles[0]!)!;
  const rule = houseStyle(w, first);
  const fixed = first.house!.proto?.fixed;
  if (fixed && !first.ruined) return fixed.water;
  if (first.ruined || rule.rank !== 'town' || !tiles.some(([x, y]) => w.structureAt(x, y)!.house!.shore?.some((e) => e.kind === 'molo'))) return null;
  const used = new Set(tiles.flatMap(([x, y]) => w.structureAt(x, y)!.house!.floors.map((m) => w.rules.houses.materials[m]!.style)));
  const only = (...of: string[]): boolean => [...used].every((s) => of.includes(s));
  if (only('stone', 'frame')) return 'benatky';
  if (rule.look === 'desert') return 'arab';
  return only('stone', 'brick') ? 'sever' : 'prosty';
}

// ---------------------------------------------------------------- náhon

/** Poloměr evropského kola, o kolik je nad ním dno koryta a jak hluboko v korytě teče voda. */
export const WHEEL_R = 0.42;
export const RACE_LIFT = 0.05;
export const RACE_DEEP = 0.03;
/** Osa kola nad hladinou a její vzdálenost od začátku vody. */
export const axleOver = (radius: number): number => radius * 0.76;
export const WHEEL_OFF = 0.13;
/** Kam nejdál se staví náhon a o kolik koryto na čtverec nejméně klesá. */
export const RACE_REACH = 20;
const RACE_FALL = 0.012;
/** Kolik kontrol po sobě (po sekundě) musí voda i trasa vydržet, než se náhon postaví. */
export const RACE_CALM = 4;
/** O kolik kontrol déle čeká nižší kolo na náhon vyššího. */
const RACE_WAIT = 12;
/** Voda a trasa, které se mezi kontrolami liší méně, se berou jako ustálené. */
const STEADY = 0.05;

/**
 * Náhon patří ke kolu a ukládá se s ním. Postavený (calm ≥ RACE_CALM) už zůstane, i když voda opadne nebo vyschne; zmizí, až když mu
 * v cestě něco vyroste. Cesta vede od kola až ke zdroji: x, z a výška vody v korytě. Když se napojí na cizí náhon, konec mají společný.
 */
export interface Race { path: [number, number, number][]; /** Hladina pod kolem a jak daleko od zdi začíná; podle nich kolo stojí. */ level: number; gap: number; calm: number }
export const isBuilt = (r: Race | undefined): r is Race => r !== undefined && r.calm >= RACE_CALM;
/** Hladina, ze které náhon bere vodu. */
export const headOf = (r: Race): number => r.path[r.path.length - 1]![2] + 0.03;
const spotTile = (w: World, p: readonly number[]): number => w.tile(Math.floor(p[0]!), Math.floor(p[1]!));

/** Smí přes čtverec vést koryto ve výšce h? */
const raceFree = (w: World, x: number, y: number, h: number, over = 0.05): boolean => w.isLand(x, y) && !w.structureAt(x, y) && !w.viaductAt(x, y) && w.ground(x + 0.5, y + 0.5) < h - over;
/** Hladina uprostřed čtverce, nebo null, když je suchý. */
export function levelAt(w: World, x: number, y: number): number | null {
  const i = w.isLand(x, y) ? w.cellAt(x + 0.5, y + 0.5) : -1;
  return i < 0 || w.water.sea[i] || w.water.depth[i]! < 0.06 ? null : w.water.surface(i);
}
/** Teče do náhonu voda? */
export function raceWet(w: World, r: Race): boolean {
  const [x, z] = r.path[r.path.length - 1]!;
  return (levelAt(w, Math.floor(x), Math.floor(z)) ?? -Infinity) > headOf(r) - 0.12;
}

/** Co v krajině náhonům překáží nebo pomáhá: čtverec → úsek postaveného náhonu od toho místa ke zdroji; busy = kola a mola. */
export interface RaceNet { through: Map<number, [number, number, number][]>; busy: Set<number> }
const NO_NET: RaceNet = { through: new Map(), busy: new Set() };

/**
 * Trasa náhonu ke kolu před zdí d; top je výška vody, kterou kolo nahoře potřebuje. Hledá nejbližší vodu s vyšší hladinou, hlavně po
 * vodě, tedy proti proudu; přes suchý břeh a zatáčky jen, když je to výrazně kratší. Cizí náhon nikdy nekříží: když vede dost vysoko,
 * napojí se na něj, jinak ho obejde. Null, když taková voda v dosahu není.
 */
export function raceTo(w: World, x: number, y: number, d: number, top: number, off = 0.5, net: RaceNet = NO_NET): [number, number, number][] | null {
  const [nx, ny] = SIDES[d]!;
  const start: [number, number] = [x + nx, y + ny];
  if (!w.isLand(...start)) return null;
  interface Node { x: number; y: number; dir: number; cost: number; steps: number; from: Node | null }
  const open: Node[] = [{ x: start[0], y: start[1], dir: -1, cost: 0, steps: 0, from: null }];
  const done = new Set<number>();
  /** Vlastní úsek klesá rovnoměrně od výšky end k top; off je vzdálenost osy koryta od hrany čtverce. */
  const lay = (n: Node, end: number): [number, number, number][] => {
    const tiles: Node[] = [];
    for (let p: Node | null = n; p; p = p.from) tiles.unshift(p);
    const [ox, oy] = [nx * (off - 0.5), ny * (off - 0.5)];
    return tiles.map((p, i) => [p.x + 0.5 + ox, p.y + 0.5 + oy, tiles.length > 1 ? top + ((end - top) * i) / (tiles.length - 1) : top]);
  };
  while (open.length > 0) {
    let k = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.cost < open[k]!.cost) k = i;
    const [n] = open.splice(k, 1) as [Node];
    const t = w.tile(n.x, n.y);
    if (done.has(t)) continue;
    done.add(t);
    const other = net.through.get(t);
    if (other) {
      // Rovina je v pořádku, do kopce voda neteče.
      if (other[0]![2] < top - 0.005) continue;
      return n.from ? [...lay(n.from, top + ((other[0]![2] - top) * (n.steps - 1)) / n.steps), ...other] : other;
    }
    const level = levelAt(w, n.x, n.y);
    if (n.steps > 0 && level !== null && level - 0.03 >= top + n.steps * RACE_FALL) return lay(n, level - 0.03);
    if (n.steps >= RACE_REACH) continue;
    for (const [dir, [dx, dy]] of SIDES.entries()) {
      const [i, j] = [n.x + dx, n.y + dy];
      const steps = n.steps + 1;
      if (!w.isLand(i, j) || done.has(w.tile(i, j)) || (net.busy.has(w.tile(i, j)) && !net.through.has(w.tile(i, j))) || !raceFree(w, i, j, Math.max(top + steps * RACE_FALL, levelAt(w, i, j) ?? 0))) continue;
      open.push({ x: i, y: j, dir, steps, from: n, cost: n.cost + (levelAt(w, i, j) === null ? 2 : 1) + (n.dir >= 0 && n.dir !== dir ? 0.5 : 0) });
    }
  }
  return null;
}

/** Jednou za sekundu: najde náhony kolům, která je nemají, ustálené postaví a zatarasené zruší. True, když se něco postavilo nebo zmizelo. */
export function settleRaces(w: World): boolean {
  interface Wheel { x: number; y: number; e: Shore; front: number; desert: boolean; inset: number }
  const wheels: Wheel[] = [];
  const busy = new Set<number>();
  w.structures.forEach((s, t) => {
    if (s?.type !== 'house' || s.ruined || !s.house!.shore) return;
    const [x, y] = [t % w.w, Math.floor(t / w.w)];
    const rule = houseStyle(w, s);
    for (const e of s.house!.shore) {
      const [fx, fy] = e.at ?? [x + SIDES[e.d]![0], y + SIDES[e.d]![1]];
      if (!w.isLand(fx, fy)) continue;
      busy.add(w.tile(fx, fy));
      if (e.kind === 'kolo') wheels.push({ x, y, e, front: w.tile(fx, fy), desert: rule.look === 'desert', inset: rule.inset });
    }
  });
  if (wheels.length === 0) return false;
  let changed = false;
  const topOf = (level: number): number => level + axleOver(WHEEL_R) + WHEEL_R + RACE_LIFT + RACE_DEEP;
  /** Nejvyšší místo, kam by koryto u cizího kola smělo sáhnout, aby do něj nenarazilo. */
  const need = new Map<number, number>();
  for (const o of wheels) {
    const level = isBuilt(o.e.race) ? o.e.race.level : bankAt(w, o.x, o.y, o.e.d)?.level;
    if (level !== undefined) need.set(o.front, o.desert ? Infinity : topOf(level));
  }
  for (const o of wheels) {
    if (!isBuilt(o.e.race)) continue;
    const { path } = o.e.race;
    const blocked = path.some((p, i) => { const [x, y] = [Math.floor(p[0]), Math.floor(p[1])]; return !raceFree(w, x, y, p[2], 0) || (i > 0 && (need.get(w.tile(x, y)) ?? -Infinity) > p[2] + 0.02); });
    if (o.desert || blocked) { delete o.e.race; changed = true; }
  }
  const through: RaceNet['through'] = new Map();
  const add = (r: Race): void => r.path.forEach((p, i) => { const t = spotTile(w, p); if (!through.has(t)) through.set(t, r.path.slice(i)); });
  for (const o of wheels) if (isBuilt(o.e.race)) add(o.e.race);
  // Od nejvyššího kola: nižší chvíli počká, aby se mohlo napojit na náhon, který se nad ním teprve staví.
  wheels.sort((a, b) => (need.get(b.front) ?? -Infinity) - (need.get(a.front) ?? -Infinity) || a.front - b.front);
  const coming: number[] = [];
  for (const o of wheels) {
    if (o.desert || isBuilt(o.e.race)) continue;
    const bank = bankAt(w, o.x, o.y, o.e.d);
    const path = bank && raceTo(w, o.x, o.y, o.e.d, topOf(bank.level), bank.gap + WHEEL_OFF, { through, busy });
    if (!bank || !path) { delete o.e.race; continue; }
    const old = o.e.race as Race | undefined;
    const same = old !== undefined && Math.abs(old.level - bank.level) < STEADY && old.path.length === path.length && old.path.every((p, i) => p.every((v, k) => Math.abs(v - path[i]![k]!) < STEADY));
    const waits = coming.some((t) => Math.abs((t % w.w) - (o.front % w.w)) + Math.abs(Math.floor(t / w.w) - Math.floor(o.front / w.w)) <= RACE_REACH);
    const round = (v: number): number => Math.round(v * 1000) / 1000;
    // Porovnává se s první z klidných hodnot, aby se za ustálenou nevydávala i pomalu stoupající voda.
    o.e.race = same ? { ...old, calm: old.calm + 1 } : { path: path.map((p) => p.map(round) as [number, number, number]), level: round(bank.level), gap: round(bank.gap), calm: waits ? -RACE_WAIT : 0 };
    if (isBuilt(o.e.race)) { add(o.e.race); changed = true; } else coming.push(o.front);
  }
  return changed;
}

/** Přečte náhon z mapy nebo uložené hry; nesmysl zahodí. */
export function readRace(r: unknown): { race?: Race } {
  const { path, level, gap, calm } = (r ?? {}) as Partial<Race>;
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  if (!Array.isArray(path) || path.length === 0 || !path.every((p) => Array.isArray(p) && p.length === 3 && p.every(num)) || !num(level) || !num(gap) || !num(calm)) return {};
  return { race: { path: path.map((p) => [...p]), level, gap, calm } };
}
