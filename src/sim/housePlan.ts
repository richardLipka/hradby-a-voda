import { roofClimbKind } from './roofClimbs';
import { endToward } from './bridges';
import { AISLES, seedOf, type Body, bridgeFloor, canTurret, type Eaves, isCityTower, towerRise, churchBody, type Door, doorsOf, exitsOf, inBody, courtyards, houseStyle, housesMeet, isHouseTower, isMasonry, innerYards, isShed, SHED_HIGH, type Lean, leanOf, type Way, waysOf, naveOf, SIDES, unitBase } from './houses';
import type { HouseMaterialRule, HouseStyleRule, RoofShape } from './rules';
import { type Porch, porchOf, roadAt, townGround } from './roads';
import { craftOf, waterStyle } from './crafts';
import type { World } from './world';
import { hash } from './hash';

/** Rozbor domu před kreslením: části se stejným počtem podlaží, jejich střechy, věže, kostelní loď, nádvoří a opření o hradbu. */

export interface Part { tiles: [number, number][]; n: number; shape: RoofShape; /** Dotýká se vyšší části téhož domu. */ attached: boolean; masonry: boolean; tower: boolean; nave: boolean; /** Městská věž: ve kterém podlaží se zvedne nad sousedy; −1 = není věž. */ free: number; /** Co nese převislou střechu. */ eaves: 'krakorce' | 'tramy' | null; /** Prkenný přístavek zděného kostela a zeď, o kterou se opírá. */ annex: boolean; lean?: Lean | null }
export interface HousePlan {
  /** Cihlový dům u vody v severském slohu, viz waterStyle. */
  north: boolean;
  rule: HouseStyleRule;
  unit: number;
  base: number;
  parts: Part[];
  partAt(x: number, y: number): Part | undefined;
  /** Kostel nebo mešita. */
  sacred: boolean;
  lean: Lean | null;
  porch: Porch | null;
  /** Lodě kostela nebo mešity církevní zástavby; kreslí je church.ts. */
  body: Body | null;
  /** Čtverce s velkou větrnou věží pouštního paláce. */
  winds: [number, number][];
  /** Kůlna: prkenné stěny, vrata, žádná okna ani komín. */
  shed: boolean;
  /** Průjezdy na nádvoří, které domem vedou. */
  ways: Way[];
  /** Celý dům je jediná samostatná věž. */
  palazzo: boolean;
  /** Mají mít věže střechu? Bez volby hráče rozhodne číslo domu. */
  roofed: boolean | undefined;
  /** Část vesnického domu, která nese věžičku. */
  turret: Part | null;
  /** Řemeslo domu. */
  craft: string | null;
  /** Velký jednolitý palác s okny přes dvě patra na vnější straně. */
  grand: boolean;
  /** Je za stranou d jakkoli velký uzavřený dvůr? */
  within(x: number, y: number, d: number): boolean;
  /** Hlavní vchod. */
  door: Door | null;
  /** Další vchody samostatného domu, ke kterým vede cesta. */
  more: Door[];
  /** Je za stranou d nádvoří? */
  court(x: number, y: number, d: number): boolean;
  /** Podlaží, do kterého na straně d vede padací most, nebo −1. */
  bridge(x: number, y: number, d: number): number;
}

const FLAT: RoofShape[] = ['battlement', 'terrace', 'dome', 'cupolas'];
export const isFlat = (s: RoofShape): boolean => FLAT.includes(s);

/** Od kolika čtverců je pouštní dům palác a od kolika má větrné věže dvě. */
export const PALACE = 6;
const GRAND_PALACE = 12;
/** Od kolika čtverců je hradní nebo městská budova palác. */
export const GRAND = 6;
/** Palác: hradní nebo velká městská budova, která je mimo věže všude stejně vysoká a ze stejného zdiva. Volba hráče má přednost. */
function isGrand(w: World, rule: HouseStyleRule, tiles: [number, number][]): boolean {
  if (rule.rank !== 'castle' && rule.rank !== 'town') return false;
  const h = w.structureAt(...tiles[0]!)!.house!;
  if (h.tall !== undefined) return h.tall;
  if (tiles.length < GRAND || (rule.rank === 'town' && !h.big)) return false;
  const main = tiles.filter(([x, y]) => !isHouseTower(w, x, y)).map(([x, y]) => w.structureAt(x, y)!.house!.floors.join());
  return main.length >= GRAND && main.every((f) => f === main[0]) && hash(seedOf(h), 58) < 0.75;
}

/** Kůlna je nižší než dům a střechu má ze šindele. */
const shedRule = (rule: HouseStyleRule): HouseStyleRule => ({ ...rule, floorHeight: SHED_HIGH, arcades: false, porch: false, plaster: false, roof: { ...rule.roof, shapes: [rule.look === 'desert' ? 'terrace' : 'gable'], pitch: 0.55, colors: ['#7b6a55', '#6b5a48', '#877058'], dormers: 0 } });

/** Kam přijdou velké větrné věže: na nejvyšší ploché střechy a co nejdál od sebe. */
function windTowers(rule: HouseStyleRule, tiles: [number, number][], parts: Part[], unit: number): [number, number][] {
  if (rule.look !== 'desert' || (rule.rank !== 'town' && rule.rank !== 'castle') || tiles.length < PALACE) return [];
  const spots = parts.filter((p) => !p.tower && p.n >= 2 && p.shape !== 'dome').flatMap((p) => p.tiles.map((t) => ({ t, n: p.n })));
  const top = Math.max(0, ...spots.map((s) => s.n));
  const best = spots.filter((s) => s.n === top).map((s) => s.t);
  if (best.length === 0) return [];
  const first = best[Math.floor(hash(unit, 96) * best.length)]!;
  const away = (t: [number, number]): number => Math.hypot(t[0] - first[0], t[1] - first[1]);
  const second = spots.map((s) => s.t).reduce((a, b) => (away(b) > away(a) + 1e-9 ? b : a), first);
  return tiles.length >= GRAND_PALACE && away(second) >= 3 ? [first, second] : [first];
}

/** Tvar střechy vybírá číslo domu; cimbuří, kupole a stupňovité štíty potřebují zděné horní podlaží. */
export function roofShape(rule: HouseStyleRule, unit: number, floors: number, masonry: boolean, attached: boolean): RoofShape {
  const { shapes, terraces } = rule.roof;
  const s = shapes[Math.floor(hash(unit, floors, 71) * shapes.length)]!;
  if (!masonry) return s === 'stepped' ? 'gable' : s === 'parapet' || isFlat(s) ? (rule.look === 'desert' ? 'terrace' : 'hip') : s;
  if (!attached) return s;
  // Nižší část před vyšší zdí může mít terasu, na kterou se z patra vychází. Střecha za cimbuřím ani kupole se tam nevejdou.
  if (s === 'dome' || s === 'cupolas') return 'terrace';
  if (s === 'parapet') return 'battlement';
  return !isFlat(s) && hash(unit, floors, 73) < terraces ? (rule.rank === 'castle' ? 'battlement' : 'terrace') : s;
}

/** Od kolika podlaží si zděný dům může sám vybrat převislou střechu; hráč ji smí chtít už od dvou. */
const EAVES_FROM = 3;
/** Čím je podepřená převislá střecha části domu? Hradní cimbuří krakorce už má. */
export const canEaves = (rule: HouseStyleRule, p: Part): boolean => (rule.rank === 'town' || rule.rank === 'castle') && p.masonry && !p.tower && !p.nave && p.n >= 2
  && p.shape !== 'dome' && p.shape !== 'cupolas' && !(rule.look === 'castle' && (p.shape === 'battlement' || p.shape === 'parapet'));
function eavesOf(rule: HouseStyleRule, p: Part, unit: number, wish: Eaves | undefined, walls: string[]): Part['eaves'] {
  if (!canEaves(rule, p) || wish === 'ne') return null;
  if (wish) return wish;
  if (p.n < EAVES_FROM || hash(unit, 136) >= 0.6) return null;
  // Cihlový dům a dům z vepřovic si kamenné krakorce sám nevybere.
  return walls.every((s) => s === 'stone') && hash(unit, 137) < 0.55 ? 'krakorce' : 'tramy';
}

export const materialAt = (w: World, x: number, y: number, k: number): HouseMaterialRule => w.rules.houses.materials[w.structureAt(x, y)!.house!.floors[k]!]!;

export function housePlan(w: World, tiles: [number, number][]): HousePlan {
  const [ax, ay] = tiles[0]!;
  const first = w.structureAt(ax, ay)!;
  const shed = isShed(w, ax, ay);
  const rule = shed ? shedRule(houseStyle(w, first)) : houseStyle(w, first);
  const unit = seedOf(first.house!);
  const base = unitBase(w, ax, ay);
  const floors = (x: number, y: number): number => w.structureAt(x, y)!.house!.floors.length;
  const nave = naveOf(w, tiles);
  const holy = new Set(nave?.map(([x, y]) => w.tile(x, y)));
  const body = churchBody(w, tiles);
  const all = new Set(tiles.map(([x, y]) => w.tile(x, y)));
  const left = new Set(tiles.filter(([x, y]) => !inBody(body, x, y)).map(([x, y]) => w.tile(x, y)));
  const own = (x: number, y: number): boolean => w.isLand(x, y) && all.has(w.tile(x, y));
  const north = !shed && waterStyle(w, tiles) === 'sever';
  /** Severský dům u vody a mešita mají vlastní věže, dokud si hráč neřekne jinak. */
  const city = !first.ruined && !shed && ((nave === null && !north) || first.house!.tower === true);
  const at = new Map<number, Part>();
  const parts: Part[] = [];
  // Dřevo přilepené ke zděnému kostelu nebo klášteru je prkenný přístavek, samostatné je kaple.
  const stony = rule.rank === 'church' && rule.look !== 'desert' && !first.ruined && !shed && (body ? body.stuff === 'stone' : true);
  const annexed = (part: [number, number][], n: number, tower: boolean): boolean => stony && !tower && part.every(([x, y]) => w.structureAt(x, y)!.house!.floors.every((_, k) => materialAt(w, x, y, k).style === 'wood'))
    && part.some(([x, y]) => SIDES.some(([dx, dy]) => own(x + dx, y + dy) && (floors(x + dx, y + dy) > n || inBody(body, x + dx, y + dy))));
  /** Přístavek v jedné řadě se pultovou střechou opře o vyšší zeď za sebou. */
  const annexLean = (p: Part): Lean | null => {
    for (const [d, [dx, dy]] of SIDES.entries()) {
      if (p.tiles.some(([x, y]) => (dx !== 0 ? x !== p.tiles[0]![0] : y !== p.tiles[0]![1])) || !p.tiles.every(([x, y]) => own(x + dx, y + dy) && floors(x + dx, y + dy) > p.n)) continue;
      const [x, y] = p.tiles[0]!;
      const holy = inBody(body, x + dx, y + dy);
      const top = base + floors(x + dx, y + dy) * rule.floorHeight * (holy && (body!.along === 0) === (dy !== 0) ? AISLES[body!.aisles][0] ?? 1 : 1) - 0.12;
      if (top > base + p.n * rule.floorHeight + 0.12) return { d, reach: holy ? 0 : rule.inset, top };
    }
    return null;
  };
  for (const [x, y] of tiles) {
    if (!left.delete(w.tile(x, y))) continue;
    // Souvislá část domu se stejným počtem podlaží má jednu střechu.
    const n = floors(x, y);
    const part: [number, number][] = [[x, y]];
    for (let i = 0; i < part.length; i++) for (const [dx, dy] of SIDES) {
      const [px, py] = [part[i]![0] + dx, part[i]![1] + dy];
      if (own(px, py) && floors(px, py) === n && left.delete(w.tile(px, py))) part.push([px, py]);
    }
    const masonry = part.every(([i, j]) => isMasonry(materialAt(w, i, j, n - 1)));
    const attached = part.some(([i, j]) => SIDES.some(([dx, dy]) => own(i + dx, j + dy) && floors(i + dx, j + dy) > n && housesMeet(w, i, j, dx, dy, n - 1)));
    const free = city && part.length === 1 && isCityTower(w, x, y) ? Math.max(0, n - towerRise(w, x, y)) : -1;
    const tower = free >= 0 || (part.length === 1 && isHouseTower(w, x, y));
    const isNave = holy.has(w.tile(x, y));
    let shape = roofShape(rule, unit, n, masonry, attached);
    // Severský dům u vody má místo střešních tvarů štíty v průčelí, viz northGable.
    if (north && !tower) shape = part.length === 1 ? 'stepped' : 'hip';
    if (isNave) shape = rule.look === 'castle' ? 'gable' : 'dome';
    else if (nave) shape = rule.look === 'castle' ? 'hip' : masonry ? 'battlement' : 'terrace';
    const p: Part = { tiles: part, n, shape, attached, masonry, tower, nave: isNave, free, eaves: null, annex: annexed(part, n, tower) };
    if (p.annex) p.lean = annexLean(p);
    p.eaves = tower || shed || north || nave || first.ruined ? null : eavesOf(rule, p, unit, first.house!.eaves, [...new Set(part.map(([i, j]) => materialAt(w, i, j, n - 1).style))]);
    parts.push(p);
    for (const [i, j] of part) at.set(w.tile(i, j), p);
  }
  if (body) {
    const own: [number, number][] = tiles.filter(([x, y]) => inBody(body, x, y));
    const p: Part = { tiles: own, n: body.n, shape: rule.look === 'desert' ? 'battlement' : 'gable', attached: false, masonry: true, tower: false, nave: false, free: -1, eaves: null, annex: false };
    for (const [i, j] of own) at.set(w.tile(i, j), p);
    parts.push(p);
  }
  // Přes nádvoří paláce smí kupole zůstat, jen když vedle ní zbude místo pro větrnou věž.
  if (rule.look === 'desert' && tiles.length >= PALACE && rule.rank !== 'church' && !nave) for (const p of parts) if (p.shape === 'dome' && !p.tower && parts.every((q) => q.shape === 'dome' || q.tower || q.n < 2)) { p.shape = rule.rank === 'castle' ? 'battlement' : 'terrace'; break; }
  const palazzo = tiles.length === 1 && parts[0]!.free >= 0;
  const yards = courtyards(w);
  const inner = innerYards(w);
  const craft = first.ruined ? null : craftOf(w, ax, ay);
  const crowned = !first.ruined && craft !== 'vetrny_mlyn' && canTurret(w, tiles) && (first.house!.tower ?? hash(unit, 131) < 0.7);
  const turret = crowned ? parts.reduce((a, b) => (b.n > a.n || (b.n === a.n && b.tiles.length > a.tiles.length) ? b : a)) : null;
  const doors = first.ruined ? [] : doorsOf(w, tiles);
  return {
    body, winds: windTowers(rule, tiles, parts, unit), door: doors[0] ?? null, more: doors.slice(1),
    shed, palazzo, roofed: first.house!.roofed, turret, craft, ways: waysOf(w).list.filter((v) => all.has(w.tile(...v.tiles[0]!))), grand: !shed && !nave && isGrand(w, rule, tiles),
    within: (x, y, d) => { const [dx, dy] = SIDES[d]!; return w.isLand(x + dx, y + dy) && inner[w.tile(x + dx, y + dy)] === 1; },
    porch: shed || palazzo ? null : porchOf(w, tiles, (x, y) => yards[w.tile(x, y)] === 1),
    north, rule, unit, base, parts, sacred: nave !== null || (rule.rank === 'church' && !shed), lean: leanOf(w, tiles),
    partAt: (x, y) => at.get(w.tile(x, y)),
    court: (x, y, d) => { const [dx, dy] = SIDES[d]!; return w.isLand(x + dx, y + dy) && yards[w.tile(x + dx, y + dy)] === 1; },
    bridge: (x, y, d) => bridgeFloor(w, x, y, d, base, rule.floorHeight),
  };
}

/** Otisk všeho, z čeho rozbor vychází. */
export function planKey(w: World, tiles: [number, number][]): string {
  let key = '';
  const yards = courtyards(w);
  const ground = townGround(w);
  const lean = leanOf(w, tiles);
  if (lean) key += `o${lean.d},${lean.reach},${lean.top};`;
  const first = w.structureAt(...tiles[0]!)!.house!;
  key += `${craftOf(w, ...tiles[0]!)}${first.plaster ?? ''}${first.quoins}${first.tall}${first.tower}${first.roofed}${first.eaves}${first.roofing}${JSON.stringify(first.details)}${first.ruin ?? ''}${isShed(w, ...tiles[0]!)}`;
  const all = new Set(tiles.map(([x, y]) => w.tile(x, y)));
  for (const v of waysOf(w).list) if (all.has(w.tile(...v.tiles[0]!))) key += `p${v.tiles},${v.out},${v.inner},${v.outer};`;
  const inner = innerYards(w);
  const body = churchBody(w, tiles);
  for (const e of doorsOf(w, tiles)) key += `d${e.x},${e.y},${e.d}${e.back ? 'z' : ''}${e.kind ?? ''}`;
  const span = w.viaductAt(...tiles[0]!);
  if (span) key += `most${span.ha},${span.hb},${span.x},${span.y},${span.len}`;
  for (const [x, y] of tiles) {
    // Kolik věže vyčnívá, záleží i na výšce sousedů, kteří stojí dál.
    key += `t${towerRise(w, x, y)}`;
    const { proto } = w.structureAt(x, y)!.house!;
    if (proto) key += `k${JSON.stringify(proto)}`;
    key += `u${w.structureAt(x, y)!.house!.gone ?? 0}`;
    for (const v of w.structureAt(x, y)!.house!.vines ?? []) key += `l${v.d}${v.kind}${w.climate.season}`;
    if (w.clutter.size > 0) for (let d = 0; d < 4; d++) { const kind = roofClimbKind(w, x, y, d); if (kind) key += `z${d}${kind}`; }
    for (const e of w.structureAt(x, y)!.house!.shore ?? []) key += `b${e.d}${e.kind}`;
    for (const e of w.structureAt(x, y)!.house!.doors ?? []) key += `r${e.d}${e.k}${e.kind}${e.shape ?? ''}`;
    // Arkáda na dvoře navazuje na arkády sousedních domů.
    if (SIDES.some(([dx, dy]) => w.isLand(x + dx, y + dy) && yards[w.tile(x + dx, y + dy)])) for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) { const o = w.isLand(i, j) && !all.has(w.tile(i, j)) ? w.structureAt(i, j) : null; if (o?.type === 'house') key += `s${i - x},${j - y},${o.house!.style},${o.house!.floors},${o.ruined},${unitBase(w, i, j)}`; }
    key += SIDES.map(([dx, dy]) => (w.isLand(x + dx, y + dy) ? inner[w.tile(x + dx, y + dy)] : 0)).join('');
    for (const e of exitsOf(w, x, y, body)) key += `v${e.d},${e.h},${e.beside};`;
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) {
      const s = w.structureAt(i, j);
      key += `${w.corners(i, j)}${s ? s.type + (s.ruined ? 'r' : '') : w.isLand(i, j) && yards[w.tile(i, j)] ? 'n' : ''}`;
      if (s?.house) key += `${s.house.style},${s.house.floors},${s.house.unit}${s.house.cuts ? JSON.stringify(s.house.cuts) : ''}`;
      if (s?.type === 'bridge') key += `${s.size}${s.dir}`;
      key += ';';
    }
    for (const [dx, dy] of SIDES) if (roadAt(w, x + dx, y + dy)) key += `c${dx}${dy}${ground[w.tile(x + dx, y + dy)]}`; 
    SIDES.forEach((_, d) => { const e = endToward(w, x, y, d * 2, 1); if (e) key += `m${d},${e.h};`; });
  }
  return key;
}

/** Má věž střechu? Bez ní je nahoře plošina. */
export const roofedTower = (plan: HousePlan): boolean => plan.roofed ?? hash(plan.unit, 134) < 0.65;
/** Vysoký tenký minaret stojí na věži pouštního domu, plošina kolem něj je jen pro muezzina. */
export const isMinaret = (plan: HousePlan, p: Part): boolean => plan.rule.look === 'desert' && plan.rule.rank !== 'castle' && p.tower && p.masonry && (p.n >= 4 || plan.sacred);
/** Hloubka arkády před zdí a kolik podlaží jich nejvýš je nad sebou. */
export const ARCADE_DEPTH = 0.21;
export const ARCADES = 3;
/** Hrad nemá arkády v přízemí. */
export const arcadeFrom = (rule: HouseStyleRule): number => (rule.rank === 'castle' && rule.look !== 'desert' ? 1 : 0);
/** Hloubka průchodu podloubím. */
export const PORCH_DEEP = 0.36;
/** Šířka ochozu mezi cimbuřím a střechou. */
export const GUTTER = 0.16;

/** Jak je ozdobené průčelí městského a pouštního domu. */
export type Facade = 'risalit' | 'oriel' | 'balcony' | null;
export function facadeOf(rule: HouseStyleRule, tiles: number, n: number, unit: number): Facade {
  if (n < 2 || rule.rank !== 'town') return null;
  const r = hash(unit, 81);
  if (tiles >= 2 && rule.look === 'town' && r < 0.45) return 'risalit';
  return r < 0.6 ? 'oriel' : r < 0.8 ? 'balcony' : null;
}

/** Každé dřevěné a hrázděné patro vystupuje kousek nad ulici; na hradě ne. */
export function insetsOf(w: World, tiles: [number, number][], rule: HouseStyleRule, top: number): number[] {
  const light = (k: number): boolean => tiles.every(([x, y]) => w.structureAt(x, y)!.house!.floors.length <= k || !isMasonry(materialAt(w, x, y, k)));
  let i = rule.inset;
  return Array.from({ length: top }, (_, k) => {
    if (k > 0 && rule.rank !== 'castle' && rule.rank !== 'church' && light(k)) i = Math.max(0.08, i - 0.045);
    return i;
  });
}
