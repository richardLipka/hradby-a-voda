import { DIRS, LEVEL_H } from './constants';
import type { Rules, StructureType, WallRule } from './rules';
import { along, bridgeAt, endToward, spanOf } from './bridges';
import { type HouseTile, houseTile, unitBase, wallMeetsHouse } from './houses';
import { deckMiddle, deckOf, towerBeside } from './viaducts';
import type { Structure, World } from './world';

/**
 * Hradby, věže a brány: co zabírají, jak na sebe navazují a jak jsou velké.
 * Ze stejných funkcí vychází voda, chůze i vykreslení, takže vidět je vždycky to, co ve hře platí.
 */

/** Volby, podle kterých se staví. */
export interface WallSpec {
  /** Druh ze souboru walls.json. */
  kind: string;
  /** 0 tenká zeď, 1 ochoz pro pěší, 2 ochoz pro povoz. */
  thick: number;
  /** 0 nízká, 1 vysoká, 2 jen cimbuří u země (to umí jen hradba, ne brána). */
  high: number;
  /** Věž: 0 malá, 1 vysoká, 2 velká 2×2. Brána: 0 vrátka, 1 střední, 2 velká přes tři čtverce, 3 vodní, 4 vodní přes dva čtverce, 5 stejně široká uprostřed tří. */
  size: number;
  /** Brána: 0 = zeď vede od západu na východ, 1 = od severu na jih. */
  dir: number;
  /** Vodní brána: dřevěná lávka na vratech. Vede po ní ochoz, dokud jsou zavřená. */
  walkway?: boolean;
}
export const THICKNESS = ['tenká zeď', 'ochoz pro pěší', 'ochoz pro povoz'] as const;
export const HEIGHTS = ['nízká', 'vysoká', 'jen cimbuří'] as const;
/** Pořadí výšky „jen cimbuří“: zeď končí u terénu a nad něj kouká jen zábradlí. Starší hry znají 0 a 1, proto je až třetí. */
export const BATTLEMENT = 2;
/** Výška zdi nad vyšší stranou terénu. Cimbuří leží na nízkém prahu, aby se jeho dlažba nemísila s trávou. */
export const riseOf = (rule: WallRule, high: number): number => (high === BATTLEMENT ? 0.1 : rule.heights[high]!) * LEVEL_H;
export const TOWERS = ['malá', 'vysoká', 'velká 2 × 2'] as const;
export const GATES = ['vrátka', 'střední', 'velká s věžemi', 'vodní, 1 dílek', 'vodní, 2 dílky', 'vodní, 3 dílky (vrata uprostřed)'] as const;

/** Vchod u paty věže: 0 až 3 = východ, jih, západ, sever; o 4 víc = druhá půlka strany velké věže. */
export const DOOR_AUTO = -1;
export const DOOR_NONE = -2;

/** Hradba, věž nebo brána; dům a most k sobě nic nepřipojují. */
export const isFort = (s: Structure | null): s is Structure => s !== null && s.type !== 'house' && s.type !== 'bridge';

/** Dřevěné věže jsou vždycky hranaté, věže velké brány z ostatních materiálů kulaté. */
/** Věže a brány s vlastním vrškem, který může být zastřešený. */
export const canRoof = (type: StructureType, size: number): boolean => type === 'tower' || (type === 'gate' && (size === 1 || size === 2));
/** Bez výslovné volby rozhoduje druh hradby. */
export const hasRoof = (rule: WallRule, s: Structure): boolean => s.roof ?? rule.top === 'roof';
export const isRound = (rule: WallRule, s: Structure): boolean => rule.style !== 'wood' && (s.type === 'gate' || s.round);

/** Vzdálenost stěny věže od středu malé věže a půlka strany (poloměr) velké. */
export const TOWER_R = 0.35;
export const BIG_R = 0.8;

/** Vzdálenost stěny věže od středu jejího čtverce ve směru d. */
export function towerFace(w: World, s: Structure, d: number): number {
  const [dx, dy] = DIRS[d]!;
  const diagonal = d % 2 === 1;
  const round = isRound(w.rules.walls[s.kind]!, s);
  if (s.type !== 'tower' || s.size !== 2) return diagonal && !round ? TOWER_R * Math.SQRT2 - 0.07 : TOWER_R;
  if (!round) return diagonal ? 0.3 * Math.SQRT2 - 0.07 : 0.3;
  const l = diagonal ? Math.SQRT2 : 1;
  const out = ((s.at[0] - 0.5) * dx + (s.at[1] - 0.5) * dy) / l;
  return Math.sqrt(out * out - 0.5 + BIG_R * BIG_R) - out;
}

/** Doplní chybějící údaje; starší mapy a uložené hry znaly jen jednu kamennou hradbu. */
export function structure({ house, ...s }: Partial<Omit<Structure, 'house'>> & { house?: Partial<HouseTile> | undefined; type: StructureType }, rules: Rules): Structure {
  const kinds = Object.keys(rules.walls);
  const kind = s.kind !== undefined && rules.walls[s.kind] ? s.kind : rules.walls.kamen ? 'kamen' : kinds[0]!;
  const pick = (v: number | undefined, max: number, d: number): number => (v === undefined ? d : Math.min(max, Math.max(0, Math.round(v))));
  return {
    type: s.type, ruined: s.ruined ?? false, wet: s.wet ?? 0, kind, thick: pick(s.thick, 2, 1), high: s.type !== 'wall' && s.high === BATTLEMENT ? 0 : pick(s.high, s.type === 'wall' ? 2 : 1, 1),
    size: pick(s.size, s.type === 'gate' ? 5 : 2, 0), dir: pick(s.dir, 1, 0), open: s.open ?? false, culvert: s.culvert ?? false, auto: s.auto ?? false,
    round: s.round ?? (s.size ?? 0) !== 2, door: s.door ?? DOOR_AUTO, at: s.at ?? [0, 0],
    ...(s.type === 'gate' && (s.size ?? 0) >= WATER_GATE && s.walkway ? { walkway: true } : {}),
    ...(s.roof !== undefined && canRoof(s.type, s.size ?? 0) ? { roof: s.roof } : {}),
    ...(s.type === 'house' ? { house: houseTile(house, rules) } : {}),
  };
}

/** Čtverce, které stavba zabere, jako posuny od hlavního čtverce. */
export function footprint(type: StructureType, size: number, dir: number): [number, number][] {
  if (type === 'tower' && size === 2) return [[0, 0], [1, 0], [0, 1], [1, 1]];
  if (type === 'gate' && (size === 2 || size === CENTERED_WATER_GATE)) return dir === 0 ? [[-1, 0], [0, 0], [1, 0]] : [[0, -1], [0, 0], [0, 1]];
  if (type === 'gate' && size === WIDE_WATER_GATE) return dir === 0 ? [[0, 0], [1, 0]] : [[0, 0], [0, 1]];
  return [[0, 0]];
}

/** Čtverec s vlastním průjezdem; krajní čtverce velké brány jsou věže, u vodní brány přes tři čtverce kus hradby s pilířem. */
export const isPassage = (s: Structure): boolean => s.type === 'gate' && (s.size === WIDE_WATER_GATE || (s.at[0] === 0 && s.at[1] === 0));
/** Vodní brána nemá nic nad vraty, ochoz se u ní přeruší. */
export const WATER_GATE = 3;
export const WIDE_WATER_GATE = 4;
/** Vrata stejná jako u dvou čtverců, ale jejich střed leží uprostřed čtverce. */
export const CENTERED_WATER_GATE = 5;
export const isWaterGate = (s: Structure): boolean => s.type === 'gate' && s.size >= WATER_GATE;
/** Krajní čtverec vodní brány přes tři čtverce: chová se jako hradba, která končí pilířem. */
export const isGateSide = (s: Structure): boolean => s.type === 'gate' && s.size === CENTERED_WATER_GATE && !isPassage(s);
/** Vršek vrat a pilířů vodní brány, u široké společný pro oba čtverce. */
export function waterGateTop(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  return Math.max(...footprint('gate', s.size, s.dir).map(([ox, oy]) => crestMiddle(w, x - s.at[0] + ox, y - s.at[1] + oy))) + gateSize(w.rules.walls[s.kind]!, s).top;
}
/** Zeď, která má vlastní tloušťku a výšku. Věž je přebírá od toho, co na ni navazuje. */
const isBody = (s: Structure): boolean => s.type === 'wall' || isPassage(s) || isGateSide(s);

/** Mohou na sebe dva sousední čtverce navázat ve směru d? */
function connects(w: World, a: Structure, b: Structure, ax: number, ay: number, d: number): boolean {
  if (!isFort(a) || !isFort(b)) return false;
  // Hradba na mostě pokračuje po něm a na jeho koncích na břeh; s tím, co stojí vedle dole, se nespojí.
  const [va, vb] = [w.viaductAt(ax, ay), w.viaductAt(ax + DIRS[d]![0], ay + DIRS[d]![1])];
  if (va !== vb && ((va && vb) || d % 2 === 1 || !along((va ?? vb)!.dir, d))) return false;
  const [dx, dy] = DIRS[d]!;
  const same = a.type === b.type && a.size === 2 && b.size === 2 && ax - a.at[0] === ax + dx - b.at[0] && ay - a.at[1] === ay + dy - b.at[1];
  if (same && a.type === 'tower') return false;
  // Průjezd navazuje jen po délce zdi, ze stran se do něj vchází.
  for (const s of [a, b]) if (isPassage(s) && (s.dir === 0 ? dy !== 0 : dx !== 0)) return false;
  return true;
}

const joins = (w: World, x: number, y: number): boolean => isFort(w.structureAt(x, y));

/**
 * Na které z osmi sousedů stavba navazuje. Šikmo jen tehdy, když nejde spojit do pravého úhlu,
 * jinak by se v každém rohu objevil zbytečný trojúhelník.
 */
export function links(w: World, x: number, y: number): boolean[] {
  const s = w.structureAt(x, y);
  return DIRS.map(([dx, dy], d) => {
    const o = w.structureAt(x + dx, y + dy);
    if (!s || !o || !connects(w, s, o, x, y, d)) return false;
    return dx === 0 || dy === 0 || (!joins(w, x + dx, y) && !joins(w, x, y + dy));
  });
}

export interface Arm {
  rule: WallRule;
  thick: number;
  /** Půlka šířky. */
  half: number;
  /** Kolik řad buněk vody zabírá po každé straně osy. */
  rows: number;
  /** Výška nad vyšší stranou terénu. */
  height: number;
}

export function armOfStructure(w: World, s: Structure, diagonal: boolean): Arm {
  const rule = w.rules.walls[s.kind]!;
  const half = rule.widths[s.thick]! / 2;
  // Šikmá řada buněk vody má roh 0,141 od osy; užší zeď by nechala mezeru.
  return { rule, thick: s.thick, half: diagonal ? Math.max(half, 0.15) : half, rows: s.thick === 2 ? 1 : 0, height: riseOf(rule, s.high) };
}

/** Rameno zdi od středu čtverce ve směru d, nebo null. */
export function arm(w: World, x: number, y: number, d: number, on = links(w, x, y)[d]!): Arm | null {
  const s = w.structureAt(x, y);
  if (!isFort(s)) return null;
  const [dx, dy] = DIRS[d]!;
  const lengthwise = (isPassage(s) || isGateSide(s)) && (s.dir === 0 ? dy === 0 : dx === 0);
  if (!on && !lengthwise && !towerBeside(w, x, y, d) && !wallMeetsHouse(w, x, y, d)) return null;
  const o = w.structureAt(x + dx, y + dy);
  // Mezi čtverci široké vodní brány zeď není, jen vrata.
  if (lengthwise && s.size >= WATER_GATE && footprint('gate', s.size, s.dir).some(([ox, oy]) => ox === s.at[0] + dx && oy === s.at[1] + dy)) return null;
  return armOfStructure(w, !isBody(s) && o && isBody(o) ? o : s, d % 2 === 1);
}

/** Terén pod osou zdi ve vzdálenosti t (0 střed, 0,5 hrana). Kde zeď drží schod v terénu, platí vyšší strana. */
export function crest(w: World, x: number, y: number, d: number, t: number): number {
  if (t === 0) return crestMiddle(w, x, y);
  const [dx, dy] = DIRS[d]!;
  const px = x + 0.5 + dx * t;
  const py = y + 0.5 + dy * t;
  const v = w.viaductAt(x, y);
  if (v) return deckOf(v, px, py);
  if (d % 2 === 1) {
    if (!w.isSlanted(x, y)) return w.ground(px, py);
    const [fx, fy] = [px - x, py - y];
    return Math.max(...[-0.01, 0.01].map((o) => w.groundBeside(x, y, fx, fy, fx - dy * o, fy + dx * o)));
  }
  return Math.max(w.ground(px - dy * 0.01, py - dx * 0.01), w.ground(px + dy * 0.01, py + dx * 0.01));
}

/** Výška věže nad podezdívkou; vždy o kus převyšuje nejvyšší hradbu svého druhu. */
export function towerHeight(rule: WallRule, size: number): number {
  return Math.max(rule.towers[size]!, rule.heights[1] + 1.2 + size * 0.8) * LEVEL_H;
}

/** Rozměry průjezdu brány nad její podlahou. */
export function gateSize(rule: WallRule, s: Structure): { opening: number; clear: number; top: number; depth: number } {
  const wall = riseOf(rule, s.high);
  const half = rule.widths[s.thick]! / 2;
  if (s.size === 0) return { opening: 0.16, clear: 0.62, top: Math.max(wall, 0.74), depth: half + 0.03 };
  if (s.size === 1) return { opening: 0.3, clear: 0.76, top: Math.max(wall + 0.25, 1.05), depth: 0.42 };
  if (s.size >= WATER_GATE) return { opening: s.size === WATER_GATE ? 0.3 : 0.8, clear: wall, top: wall, depth: Math.max(half + 0.04, 0.24) };
  return { opening: 0.33, clear: 0.95, top: Math.max(wall + 0.35, 1.35), depth: 0.47 };
}

export function strengthOf(rule: WallRule, type: StructureType, s: WallSpec): number {
  const k = type === 'tower' ? [4, 5, 9][s.size]! : type === 'gate' ? [0.5, 1.5, 3, 0.5, 0.5, 0.5][s.size]! : s.thick + 1;
  return Math.round(rule.strength * k);
}

/** Cena stavby kromě domu; ten se platí po podlažích, viz floorCost. */
export function costOf(rules: Rules, type: Exclude<StructureType, 'house'>, s: WallSpec): [string, number][] {
  if (type === 'bridge') return Object.entries(rules.buildings.bridge.cost);
  if (type === 'gate' && s.walkway) {
    const sum = new Map(costOf(rules, type, { ...s, walkway: false }));
    for (const [r, n] of walkwayCost(rules, s.size)) sum.set(r, (sum.get(r) ?? 0) + n);
    return [...sum];
  }
  const rule = rules.walls[s.kind]!;
  const wall = ((s.thick + 1) * riseOf(rule, s.high)) / LEVEL_H;
  const k = type === 'wall' ? wall : type === 'tower' ? [12, 16, 36][s.size]! : [wall + 2, wall + 8, wall + 28, wall + 4, 2 * wall + 8, 3 * wall + 8][s.size]!;
  return Object.entries(rule.cost).map(([r, n]) => [r, Math.ceil(n * k)]);
}

/** Cena lávky podle šířky vrat. */
export const walkwayCost = (rules: Rules, size: number): [string, number][] => Object.entries(rules.buildings.walkway.cost).map(([r, n]) => [r, n * (size === WATER_GATE ? 1 : 2)]);

// ---------------------------------------------------------------- chůze po hradbách

/** Nízké cimbuří chrání jen sráz: na straně d, kde terén sahá až k ochozu a naproti je níž, zábradlí není. t je vzdálenost od středu ve směru zdi along. */
export function levelSide(w: World, x: number, y: number, d: number, along = d + 2, t = 0): boolean {
  const s = w.structureAt(x, y);
  if (s?.type !== 'wall' || s.high !== BATTLEMENT || s.ruined || w.viaductAt(x, y)) return false;
  const at = (dir: number, far: number): readonly [number, number] => { const [i, j] = DIRS[(dir + 8) % 8]!; const l = Math.hypot(i, j); return [(i / l) * far, (j / l) * far]; };
  const [ax, ay] = at(along, t);
  const ground = (dir: number): number => { const [i, j] = at(dir, 0.06); return w.ground(x + 0.5 + ax + i, y + 0.5 + ay + j); };
  const own = ground(d);
  return own > ground(d + 4) + 0.2 && own > crestMiddle(w, x, y) - 0.2;
}
/** Dá se z cimbuří u země ve směru d prostě sejít na terén a zase nahoru? */
export const stepsOnto = (w: World, x: number, y: number, d: number): boolean => d % 2 === 0 && levelSide(w, x, y, d) && hasWalk(w.structureAt(x, y)) && !links(w, x, y)[d];

/** Věž, kterou se dá vyjít nahoru; patří sem i krajní věže velké brány. */
export const isTower = (s: Structure): boolean => s.type === 'tower' || (s.type === 'gate' && !isPassage(s) && !isGateSide(s));

/** Má čtverec horní patro, po kterém se dá právě teď chodit? Lávka na vratech mizí s jejich otevřením. */
export function hasWalk(s: Structure | null): boolean {
  if (!s || s.type === 'house' || s.ruined) return false;
  if (s.type === 'bridge') return s.size === 1 && s.open;
  return isTower(s) || ((s.type === 'wall' || isGateSide(s)) && s.thick > 0)
    || (isPassage(s) && (isWaterGate(s) ? s.walkway === true && !s.open : s.thick > 0 || s.size > 0));
}

/** Výška ochozu; u věže výška dveří na hradbu, nebo vršek, když na ni nic nenavazuje. */
export function walkHeight(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y);
  if (!s) return w.ground(x + 0.5, y + 0.5);
  if (s.type === 'bridge') {
    const span = spanOf(w, x, y, s.size, s.dir);
    return span ? (span.a.h + span.b.h) / 2 : w.ground(x + 0.5, y + 0.5);
  }
  const rule = w.rules.walls[s.kind]!;
  if (isPassage(s)) return isWaterGate(s) ? waterGateTop(w, x, y) : crestMiddle(w, x, y) + gateSize(rule, s).top;
  if (s.type === 'wall' || isGateSide(s)) return crestMiddle(w, x, y) + riseOf(rule, s.high);
  let best = -Infinity;
  links(w, x, y).forEach((on, d) => {
    if (!on) return;
    const [dx, dy] = DIRS[d]!;
    const o = w.structureAt(x + dx, y + dy)!;
    if (isBody(o) && hasWalk(o)) best = Math.max(best, walkHeight(w, x + dx, y + dy));
  });
  if (best > -Infinity) return best;
  // Věž bez hradby: patro je tam, kam vede most.
  for (const d of [0, 2, 4, 6]) { const e = endToward(w, x, y, d, 1); if (e) return e.h; }
  return towerTop(w, x, y);
}

/** Terén pod středem zdi; když zeď drží schod, platí vyšší strana. */
export function crestMiddle(w: World, x: number, y: number): number {
  const v = w.viaductAt(x, y);
  if (v) return deckMiddle(v, x, y);
  if (!w.isCut(x, y)) return w.ground(x + 0.5, y + 0.5);
  if (w.isSlanted(x, y)) return Math.max(...DIRS.map((_, d) => { const a = ((d + 0.5) * Math.PI) / 4; return w.groundBeside(x, y, 0.5, 0.5, 0.5 + Math.cos(a) * 0.1, 0.5 + Math.sin(a) * 0.1); }));
  // V rohu hradby může být vysoko jediná ze čtyř čtvrtin, proto se porovnají všechny.
  return Math.max(...[false, true].flatMap((east) => [false, true].map((south) => w.groundPart(x, y, 0.5, 0.5, east, south))));
}

export function towerTop(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  const rule = w.rules.walls[s.kind]!;
  return groupBase(w, x, y) + (s.ruined ? w.rules.buildings.tower.ruinHeight : towerHeight(rule, s.type === 'gate' ? 0 : s.size));
}

/** Podezdívka celé stavby: nejvyšší roh všech jejích čtverců. */
export function groupBase(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  if (s.type === 'house') return unitBase(w, x, y);
  if (s.type !== 'tower' || s.size !== 2) return w.baseHeight(x, y);
  return Math.max(...footprint('tower', 2, 0).map(([ox, oy]) => w.baseHeight(x - s.at[0] + ox, y - s.at[1] + oy)));
}

/** Čtverec a směr vchodu podle čísla volby. */
function doorPlace(s: Structure, ax: number, ay: number, door: number): { x: number; y: number; d: number } {
  const d = (door % 4) * 2;
  const big = s.type === 'tower' && s.size === 2;
  const half = big && door >= 4 ? 1 : 0;
  const [dx, dy] = DIRS[d]!;
  return { x: ax + (dx === 0 ? half : big && dx === 1 ? 1 : 0), y: ay + (dy === 0 ? half : big && dy === 1 ? 1 : 0), d };
}

/** Je před vchodem volno? Padací most u vchodu nevadí, když míří k němu. */
function doorFree(w: World, p: { x: number; y: number; d: number }): boolean {
  const [dx, dy] = DIRS[p.d]!;
  if (!w.isLand(p.x + dx, p.y + dy)) return false;
  const o = w.structureAt(p.x + dx, p.y + dy);
  if (w.viaductAt(p.x + dx, p.y + dy)) return w.doorToDeck(p.x, p.y, p.d) || w.passableBelow(p.x + dx, p.y + dy);
  return !o || (o.type === 'bridge' && (o.size === 1 || along(o.dir, p.d)));
}

/** Volby vchodu, které věž této velikosti má, a jestli je u nich volno. */
export function doorChoices(w: World, x: number, y: number): { door: number; free: boolean }[] {
  const s = w.structureAt(x, y);
  if (s?.type !== 'tower') return [];
  return (s.size === 2 ? [1, 5, 0, 4, 3, 7, 2, 6] : [1, 0, 3, 2]).map((door) => ({ door, free: doorFree(w, doorPlace(s, x - s.at[0], y - s.at[1], door)) }));
}

/**
 * Vchod do věže ze země: zvolená strana, jinak k padacímu mostu, jinak první volná v pořadí jih, východ, sever, západ.
 * Vrací čtverec věže se dveřmi a směr ven, nebo null, když vchod nemá nebo je zastavěný.
 */
export function groundDoor(w: World, x: number, y: number): { x: number; y: number; d: number } | null {
  const s = w.structureAt(x, y);
  if (!s || !isTower(s) || s.ruined || (s.type === 'tower' && s.door === DOOR_NONE)) return null;
  const big = s.type === 'tower' && s.size === 2;
  const [ax, ay] = big ? [x - s.at[0], y - s.at[1]] : [x, y];
  const manual = s.type === 'tower' && s.door >= 0;
  const places = (manual ? [s.door] : big ? [1, 0, 3, 2, 5, 4, 7, 6] : [1, 0, 3, 2]).map((door) => doorPlace(s, ax, ay, door)).filter((p) => doorFree(w, p));
  return places.find((p) => bridgeAt(w, p.x, p.y, p.d, 0) || w.doorToDeck(p.x, p.y, p.d)) ?? places[0] ?? null;
}
