import { DIRS, LEVEL_H, MAX_LEVEL } from './constants';
import type { Rules, StructureType, WallRule } from './rules';
import { along, bridgeAt, endToward, spanOf } from './bridges';
import { cleanVines, type HouseTile, houseTile, unitBase, wallMeetsHouse } from './houses';
import { deckMiddle, deckOf, sliceOf, towerAt, towerBeside, towerSizeOf, type Viaduct } from './viaducts';
import { INNER_AUTO, INNER_OUT, innerSide, innerToward, laneSide } from './innerWalk';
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
  /** 0 nízká, 1 vysoká, 2 jen cimbuří u země (to umí jen hradba, ne brána), 3 nejvyšší. */
  high: number;
  /** Věž: 0 malá, 1 vysoká, 2 velká 2×2. Brána: 0 vrátka, 1 střední, 2 velká přes tři čtverce, 3 vodní, 4 vodní přes dva čtverce, 5 stejně široká uprostřed tří. */
  size: number;
  /** Brána: 0 = zeď vede od západu na východ, 1 = od severu na jih. */
  dir: number;
  /** Vodní brána: dřevěná lávka na vratech. Vede po ní ochoz, dokud jsou zavřená. */
  walkway?: boolean;
  /** Tenká hradba: dřevěný ochoz na konzolách, dá se po něm chodit. */
  gallery?: boolean;
  /** Ochoz jen za zdí a na které straně (viz innerWalk.ts); bez něj leží na koruně zdi. Palisáda jiný nemá. */
  inner?: number;
  /** Hradba se zarovnaným vrškem: výška terénu, podle které se vršek drží. Kde je terén níž, zeď doroste, kde je výš, sleduje ho. */
  level?: number;
  /** Tenká zděná hradba: cimbuří na koruně. */
  crenel?: boolean;
  /** Zděná hradba: střílny ve zdi, u dřevěného ochozu i v jeho bednění. */
  loops?: boolean;
  /** Tvar zubů cimbuří; když chybí, platí tvar druhu hradby. */
  merlon?: Merlon;
}
/** Tvary zubů: rovné kvádry, stupňovité jako na pouštních domech, dva čtvrtoblouky klesající ke středu. */
export const MERLONS = { goticke: 'gotické', islamske: 'islámské', benatske: 'benátské' } as const;
export type Merlon = keyof typeof MERLONS;
export const merlonOf = (rule: WallRule, s?: { merlon?: Merlon } | null): Merlon => s?.merlon ?? rule.merlon ?? 'goticke';
/** Má stavba vůbec nějaké zuby, jejichž tvar jde zvolit? */
export function hasMerlons(rule: WallRule, s: { type: StructureType; thick: number; high: number; size: number; crenel?: boolean | undefined }): boolean {
  if (rule.style === 'wood') return false;
  if (s.type === 'wall') return s.thick === 0 ? s.crenel === true || s.high === BATTLEMENT : rule.parapet === 'merlons';
  return rule.parapet !== 'rail' && (s.type === 'tower' || (s.type === 'gate' && (s.size === 1 || s.size === 2)));
}
/** Kde na plošině věže je poklop: posun od osy věže a jeho šířka. Uprostřed zůstane místo pro hlídku. */
export const hatchSpot = (s: { type: StructureType; size: number }): [number, number, number] => (s.type === 'tower' && s.size === 2 ? [0, 0, 0.34] : [-0.14, -0.14, 0.17]);
/** Unese hradba dřevěný ochoz? Silnější má vlastní. */
export const canGallery = (s: { thick: number; high: number }): boolean => s.thick === 0 && s.high !== BATTLEMENT;
/** Palisáda má střílny jen nad ochozem, zděná hradba kdekoliv. */
export const canLoops = (rule: WallRule, s: { thick: number; high: number; gallery?: boolean | undefined }): boolean => s.high !== BATTLEMENT && (rule.style !== 'wood' || (canGallery(s) && s.gallery === true));
/** Cimbuří na tenké zdi; pod ochozem na koruně by nebylo vidět. */
export const canCrenel = (rule: WallRule, s: { thick: number; high: number; gallery?: boolean | undefined; inner?: number | undefined }): boolean => rule.style !== 'wood' && canGallery(s) && (!s.gallery || s.inner !== undefined);
interface Extras { gallery?: boolean | undefined; inner?: number | undefined; loops?: boolean | undefined; crenel?: boolean | undefined }
/** Volby hradby, které k jejímu tvaru opravdu patří. */
export function wallExtras(rule: WallRule, s: { thick: number; high: number } & Extras): { gallery?: true; inner?: number; loops?: true; crenel?: true } {
  const gallery = s.gallery === true && canGallery(s);
  const side = s.inner ?? (rule.style === 'wood' ? INNER_AUTO : undefined);
  const inner = gallery && side !== undefined ? Math.min(7, Math.max(INNER_AUTO, Math.round(side))) : undefined;
  const now = { thick: s.thick, high: s.high, gallery, inner };
  return { ...(gallery ? { gallery } : {}), ...(inner === undefined ? {} : { inner }), ...(s.loops && canLoops(rule, now) ? { loops: true as const } : {}), ...(s.crenel && canCrenel(rule, now) ? { crenel: true as const } : {}) };
}
/** Půlka šířky dřevěného ochozu; zeď pod ním je užší. */
export const GALLERY_HALF = 0.24;
/** Půlka šířky toho, po čem se nahoře chodí. */
export const walkHalf = (rule: WallRule, s: { thick: number; gallery?: boolean }): number => (s.gallery ? GALLERY_HALF : rule.widths[s.thick]! / 2);
/** Jak daleko od osy zdi sahá ochoz na straně d (0, 2, 4, 6). */
export const walkReach = (w: World, x: number, y: number, d: number): number => {
  const s = w.structureAt(x, y)!;
  const rule = w.rules.walls[s.kind]!;
  if (s.type === 'gate') { const side = laneSide(w, x, y, (d + 6) % 8); return !s.gallery ? walkHalf(rule, s) : side === 0 ? GALLERY_HALF : side > 0 ? INNER_OUT : gateSize(rule, s).depth; }
  return s.inner === undefined ? walkHalf(rule, s) : innerToward(w, x, y, d) ? INNER_OUT : rule.widths[s.thick]! / 2;
};
export const THICKNESS = ['tenká zeď', 'ochoz pro pěší', 'ochoz pro povoz'] as const;
export const HEIGHTS = ['nízká', 'vysoká', 'jen cimbuří', 'nejvyšší'] as const;
/** Pořadí výšky „jen cimbuří“: zeď končí u terénu a nad něj kouká jen zábradlí. Starší hry znají 0 a 1, proto je až třetí. */
export const BATTLEMENT = 2;
export const TALL = 3;
/** Výšky od nejnižší, jak se nabízejí; brána cimbuří u země nemá. */
export const WALL_HEIGHTS = [BATTLEMENT, 0, 1, TALL] as const;
export const GATE_HEIGHTS = [0, 1, TALL] as const;
/** Výška v úrovních. Druhy ze starších map třetí výšku neznají, je o úroveň nad vysokou. */
export const levelsOf = (rule: WallRule, high: number): number => (high === BATTLEMENT ? 0.2 : high === TALL ? rule.heights[2] ?? rule.heights[1] + 1 : rule.heights[high]!);
/** Výška zdi nad vyšší stranou terénu. Cimbuří leží na nízkém prahu, aby se jeho dlažba nemísila s trávou. */
export const riseOf = (rule: WallRule, high: number): number => (high === BATTLEMENT ? 0.1 : levelsOf(rule, high)) * LEVEL_H;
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

/** Jak daleko od středu čtverce je stěna věže ve směru d, když se k ní jde o side vedle osy (po směru hodin). */
export function towerFaceAt(w: World, s: Structure, d: number, side: number): number {
  if (side === 0) return towerFace(w, s, d);
  const [dx, dy] = DIRS[d]!;
  const diagonal = d % 2 === 1;
  const l = diagonal ? Math.SQRT2 : 1;
  const big = s.type === 'tower' && s.size === 2;
  if (!isRound(w.rules.walls[s.kind]!, s)) return diagonal ? (big ? 0.3 : TOWER_R) * Math.SQRT2 - Math.abs(side) : towerFace(w, s, d);
  // Průsečík s kruhem; střed velké věže leží v rohu čtverce.
  const [ox, oy] = big ? [s.at[0] - 0.5, s.at[1] - 0.5] : [0, 0];
  const [along, across] = [(ox * dx + oy * dy) / l, (-ox * dy + oy * dx) / l + side];
  const r = big ? BIG_R : TOWER_R;
  return Math.sqrt(Math.max(0, r * r - across * across)) - along;
}

/** Nese brána dřevěný ochoz sousední tenké hradby? Vrátka jen v hradbě vyšší, než je jejich průchod; u široké vodní brány její krajní díly. */
export const carriesGallery = (s: { type: StructureType; thick: number; high: number; size: number }): boolean => s.type === 'gate' && s.thick === 0 && ((s.size === 0 && s.high !== 0) || s.size === CENTERED_WATER_GATE);

/** Doplní chybějící údaje; starší mapy a uložené hry znaly jen jednu kamennou hradbu. */
export function structure({ house, ...s }: Partial<Omit<Structure, 'house'>> & { house?: Partial<HouseTile> | undefined; type: StructureType }, rules: Rules): Structure {
  const kinds = Object.keys(rules.walls);
  const kind = s.kind !== undefined && rules.walls[s.kind] ? s.kind : rules.walls.kamen ? 'kamen' : kinds[0]!;
  const pick = (v: number | undefined, max: number, d: number): number => (v === undefined ? d : Math.min(max, Math.max(0, Math.round(v))));
  return {
    ...(typeof s.dent === 'number' && s.dent > 0 ? { dent: Math.min(1, s.dent) } : {}),
    type: s.type, ruined: s.ruined ?? false, wet: s.wet ?? 0, kind, thick: pick(s.thick, 2, 1), high: s.type !== 'wall' && s.high === BATTLEMENT ? 0 : pick(s.high, TALL, 1),
    size: pick(s.size, s.type === 'gate' ? 5 : 2, 0), dir: pick(s.dir, 1, 0), open: s.open ?? false, culvert: s.culvert ?? false, auto: s.auto ?? false,
    round: s.round ?? (s.size ?? 0) !== 2, door: s.door ?? DOOR_AUTO, at: s.at ?? [0, 0],
    ...(s.type === 'wall' ? wallExtras(rules.walls[kind]!, { ...s, thick: pick(s.thick, 2, 1), high: pick(s.high, TALL, 1) }) : {}),
    ...(s.type === 'wall' && typeof s.level === 'number' && Number.isFinite(s.level) ? { level: Math.min(MAX_LEVEL * LEVEL_H, Math.max(0, s.level)) } : {}),
    ...(s.gallery && s.type === 'gate' && carriesGallery({ type: 'gate', thick: pick(s.thick, 2, 1), high: pick(s.high, TALL, 1), size: s.size ?? 0 }) ? { gallery: true } : {}),
    ...(s.type === 'gate' && (s.size ?? 0) >= WATER_GATE && s.walkway ? { walkway: true } : {}),
    ...(s.roof !== undefined && canRoof(s.type, s.size ?? 0) ? { roof: s.roof } : {}),
    ...(s.merlon !== undefined && Object.hasOwn(MERLONS, s.merlon) && (s.type === 'wall' || s.type === 'tower' || s.type === 'gate') ? { merlon: s.merlon } : {}),
    ...(s.type !== 'house' && s.type !== 'bridge' && cleanVines(s.vines).length > 0 ? { vines: cleanVines(s.vines) } : {}),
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
  // Přes uzel křivé sítě, kde se nepotkávají čtyři dílky, šikmo hradba nevede.
  if (d % 2 === 1 && w.net?.seams.has((ay + (dy > 0 ? 1 : 0)) * (w.w + 1) + ax + (dx > 0 ? 1 : 0))) return false;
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
  /** Dřevěný ochoz a střílny. */
  gallery: boolean;
  loops: boolean;
  crenel: boolean;
  /** Ochoz jen na jedné straně ramene: 1 po směru hodin, −1 proti; 0 když leží na koruně. */
  side: number;
}

export function armOfStructure(w: World, s: Structure, diagonal: boolean): Arm {
  const rule = w.rules.walls[s.kind]!;
  const half = rule.widths[s.thick]! / 2;
  // Kůly šikmé palisády stojí dál od sebe, proto jsou silnější.
  return { rule, thick: s.thick, half: diagonal && rule.style === 'wood' ? Math.max(half, 0.15) : half, rows: s.thick === 2 ? 1 : 0, height: riseOf(rule, s.high), gallery: s.gallery ?? false, loops: s.loops ?? false, crenel: s.crenel ?? false, side: 0 };
}

/**
 * Most, k jehož věži se hradba z břehu ve směru d dotáhne: zboku, zepředu, nebo od konce úzkého mostu šikmo k nároží.
 * Pod kamennou věží je pevný pilíř, a tak se napojí i hradba, která končí pod mostovkou; dřevěná stojí jen na kůlech.
 */
export function bankTower(w: World, x: number, y: number, d: number): Viaduct | null {
  const [dx, dy] = DIRS[d]!;
  const v = w.isLand(x + dx, y + dy) ? w.viaductAt(x + dx, y + dy) : null;
  if (!v || !towerAt(v, x + dx, y + dy) || w.viaductAt(x, y)) return null;
  const s = w.structureAt(x, y);
  if (!isFort(s) || s.ruined || !isBody(s)) return null;
  if (s.type === 'gate' && (s.dir === 0 ? dy !== 0 : dx !== 0)) return null;
  if (d % 2 === 1) {
    const i = sliceOf(v, x, y);
    if ((i >= 0 && i < v.len) || w.spanRule(v).tiles > 1) return null;
    if (joins(w, x + dx, y) || joins(w, x, y + dy) || w.net?.seams.has((y + (dy > 0 ? 1 : 0)) * (w.w + 1) + x + (dx > 0 ? 1 : 0))) return null;
    // Vedle šikmého ramene se k věži nedostane jiný čtverec mostu, na který by hradba navázala rovně.
    if (bankTower(w, x, y, (d + 1) % 8) || bankTower(w, x, y, (d + 7) % 8)) return null;
  }
  return w.spanRule(v).material === 'stone' || aboveDeck(w, x, y, v, x + dx, y + dy) ? v : null;
}
const aboveDeck = (w: World, x: number, y: number, v: Viaduct, i: number, j: number): boolean => { const s = w.structureAt(x, y)!; return crestMiddle(w, x, y) + riseOf(w.rules.walls[s.kind]!, s.high) > deckMiddle(v, i, j) + 0.05; };
/** Vedou z ochozu ve směru d dveře do mostní věže? Jen když ochoz není pod mostovkou. */
export function bankDoor(w: World, x: number, y: number, d: number): boolean {
  const v = bankTower(w, x, y, d);
  return v !== null && hasWalk(w.structureAt(x, y)) && aboveDeck(w, x, y, v, x + DIRS[d]![0], y + DIRS[d]![1]);
}
/** Mostovka u věže, ke které kolem rohu prázdného čtverce vede šikmá hradba; kdo po ní jde, roh čtverce seřízne. Jinak null. */
export function towerCorner(w: World, x: number, y: number): number | null {
  if (w.structureAt(x, y) || w.viaductAt(x, y)) return null;
  for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) for (const k of [1, -1]) {
    // Hradba na jedné straně čtverce, věž na vedlejší.
    const [bx, by] = [ay * k, ax * k];
    const d = DIRS.findIndex(([dx, dy]) => dx === bx - ax && dy === by - ay);
    const v = w.isLand(x + ax, y + ay) ? bankTower(w, x + ax, y + ay, d) : null;
    if (v && bankDoor(w, x + ax, y + ay, d)) return deckMiddle(v, x + bx, y + by);
  }
  return null;
}
/** O kolik za hranou čtverce (v násobcích směru d) začíná zeď mostní věže; široký most má věž až za krajním dílkem. */
export function towerGap(w: World, v: Viaduct, d: number): number {
  const rule = w.spanRule(v);
  return d % 2 === 0 && along(v.dir, d) ? 0.005 : rule.tiles / 2 - towerSizeOf(rule, v, 0).half;
}
/** Dotýká se díl ve směru d domu nebo mostní věže, i když s nimi není spojený jako s hradbou? */
export const wallMeets = (w: World, x: number, y: number, d: number): boolean => towerBeside(w, x, y, d) || bankTower(w, x, y, d) !== null || wallMeetsHouse(w, x, y, d);

/** Rameno zdi od středu čtverce ve směru d, nebo null. */
export function arm(w: World, x: number, y: number, d: number, on = links(w, x, y)[d]!): Arm | null {
  const s = w.structureAt(x, y);
  if (!isFort(s)) return null;
  const [dx, dy] = DIRS[d]!;
  const lengthwise = (isPassage(s) || isGateSide(s)) && (s.dir === 0 ? dy === 0 : dx === 0);
  if (!on && !lengthwise && !wallMeets(w, x, y, d)) return null;
  const o = w.structureAt(x + dx, y + dy);
  // Mezi čtverci široké vodní brány zeď není, jen vrata.
  if (lengthwise && s.size >= WATER_GATE && footprint('gate', s.size, s.dir).some(([ox, oy]) => ox === s.at[0] + dx && oy === s.at[1] + dy)) return null;
  const own = isBody(s) || !o || !isBody(o);
  const out = armOfStructure(w, own ? s : o, d % 2 === 1);
  // Dřevěný ochoz dojde až k bráně, na kterou se z něj vchází.
  if (isPassage(s) && s.thick === 0 && s.size > 0 && !isWaterGate(s) && o?.type === 'wall' && o.gallery) out.gallery = true;
  if (out.gallery) out.side = s.type === 'wall' ? innerSide(w, x, y, d) : s.type === 'gate' && s.gallery ? laneSide(w, x, y, d) : -innerSide(w, x + dx, y + dy, (d + 4) % 8);
  return out;
}

/** Konce brány podél zdi: čtverce hned za jejími krajními díly a směr, kterým od brány leží. */
export function gateEnds(s: Structure, x: number, y: number): [number, number, number][] {
  const [mx, my] = [x - s.at[0], y - s.at[1]];
  const all = footprint('gate', s.size, s.dir);
  const k = s.dir === 0 ? 0 : 1;
  const [lo, hi] = [Math.min(...all.map((p) => p[k]!)) - 1, Math.max(...all.map((p) => p[k]!)) + 1];
  return k === 0 ? [[mx + hi, my, 0], [mx + lo, my, 4]] : [[mx, my + hi, 2], [mx, my + lo, 6]];
}
/** Pokračuje přes bránu dřevěný ochoz hradby, na kterou navazuje? Null, když vedle ní žádná hradba není. */
export function galleryAcross(w: World, x: number, y: number): boolean | null {
  const s = w.structureAt(x, y)!;
  const walls = gateEnds(s, x, y).flatMap(([i, j]) => { const o = w.structureAt(i, j); return o?.type === 'wall' ? [o] : []; });
  return walls.length === 0 ? null : carriesGallery(s) && walls.some((o) => o.gallery === true);
}
/** Podle jaké výšky terénu se drží vršek hradby. Brána v zarovnané hradbě dosáhne stejně vysoko; kde se vršek nezarovnává, −∞. */
export function levelOf(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y);
  if (s?.type === 'wall') return s.level ?? -Infinity;
  if (s?.type !== 'gate') return -Infinity;
  return Math.max(...gateEnds(s, x, y).map(([i, j]) => { const o = w.structureAt(i, j); return o?.type === 'wall' ? o.level ?? -Infinity : -Infinity; }));
}
/** Podle čeho se drží vršek nové zarovnané hradby: podle terénu na prvním dílku, a když navazuje na hotovou zarovnanou, tak podle ní. */
export function startLevel(w: World, x: number, y: number, alone = false): number {
  const own = levelOf(w, x, y);
  // Na mírném svahu se bere horní hrana dílku, aby se vršek hned vedle na rovině nezvedal.
  const middle = footMiddle(w, x, y);
  const foot = w.viaductAt(x, y) ? middle : Math.max(middle, Math.min(w.baseHeight(x, y), middle + LEVEL_H / 2));
  if (own > -Infinity) return alone ? own : Math.max(own, foot);
  const around = (i: number, j: number, more: boolean): number => Math.max(-Infinity, ...DIRS.map(([dx, dy]) => {
    const o = w.structureAt(i + dx, j + dy);
    return o?.type === 'tower' && more ? around(i + dx, j + dy, false) : levelOf(w, i + dx, j + dy);
  }));
  return Math.max(foot, around(x, y, true));
}
/** O kolik úrovní zarovnaná hradba přeroste svou obvyklou výšku. */
export const raiseOf = (w: World, x: number, y: number, level: number | undefined): number => (level === undefined ? 0 : Math.max(0, level - footMiddle(w, x, y)) / LEVEL_H);

/** Spodek koruny zdi ve vzdálenosti t (0 střed, 0,5 hrana); nad ním je ještě riseOf. Je to terén pod osou, u zarovnané hradby nejmíň její výška. */
export function crest(w: World, x: number, y: number, d: number, t: number): number {
  const s = w.structureAt(x, y);
  const level = s && isTower(s) ? levelOf(w, x + DIRS[d]![0], y + DIRS[d]![1]) : levelOf(w, x, y);
  return Math.max(level, footCrest(w, x, y, d, t));
}
/** Terén pod osou zdi ve vzdálenosti t. Kde zeď drží schod v terénu, platí vyšší strana. */
function footCrest(w: World, x: number, y: number, d: number, t: number): number {
  if (t === 0) return footMiddle(w, x, y);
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

/** Výška věže nad podezdívkou; vždy o kus převyšuje vysokou hradbu svého druhu, a když na ni navazuje nejvyšší, tak i tu. */
export function towerHeight(rule: WallRule, size: number, tall = false): number {
  return Math.max(rule.towers[size]!, levelsOf(rule, tall ? TALL : 1) + 1.2 + size * 0.8) * LEVEL_H;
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

/** Cena stavby kromě domu; ten se platí po podlažích, viz floorCost. raise je, o kolik úrovní přeroste zarovnaná hradba. */
export function costOf(rules: Rules, type: Exclude<StructureType, 'house'>, s: WallSpec, raise = 0): [string, number][] {
  if (type === 'bridge') return Object.entries(rules.buildings.bridge.cost);
  if (type === 'wall' && s.gallery) {
    const sum = new Map(costOf(rules, type, { ...s, gallery: false }, raise));
    for (const [r, n] of Object.entries(rules.buildings.gallery.cost)) sum.set(r, (sum.get(r) ?? 0) + n);
    return [...sum];
  }
  if (type === 'gate' && s.walkway) {
    const sum = new Map(costOf(rules, type, { ...s, walkway: false }));
    for (const [r, n] of walkwayCost(rules, s.size)) sum.set(r, (sum.get(r) ?? 0) + n);
    return [...sum];
  }
  const rule = rules.walls[s.kind]!;
  const wall = (s.thick + 1) * (riseOf(rule, s.high) / LEVEL_H + raise);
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

/** Věž nebo brána s věžemi: má posádku a dá se držet. Průchod v hradbě ani vodní brána ne. */
export const isStronghold = (s: Structure): boolean => s.type === 'tower' || (s.type === 'gate' && s.size > 0 && !isWaterGate(s));

/** Má čtverec horní patro, po kterém se dá právě teď chodit? Lávka na vratech mizí s jejich otevřením. */
export function hasWalk(s: Structure | null): boolean {
  if (!s || s.type === 'house' || s.ruined) return false;
  if (s.type === 'bridge') return s.size === 1 && s.open;
  return isTower(s) || ((s.type === 'wall' || isGateSide(s)) && (s.thick > 0 || s.gallery === true))
    || (isPassage(s) && (isWaterGate(s) ? s.walkway === true && !s.open : s.thick > 0 || s.size > 0 || s.gallery === true));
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

/** Spodek koruny zdi uprostřed čtverce, viz crest. */
export const crestMiddle = (w: World, x: number, y: number): number => Math.max(levelOf(w, x, y), footMiddle(w, x, y));
/** Terén pod středem zdi; když zeď drží schod, platí vyšší strana. */
export function footMiddle(w: World, x: number, y: number): number {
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
  const base = groupBase(w, x, y);
  return s.ruined ? base + w.rules.buildings.tower.ruinHeight : Math.max(base, towerLevel(w, x, y)) + towerHeight(rule, s.type === 'gate' ? 0 : s.size, besideTall(w, x, y));
}
/** Nejvyšší zarovnaná hradba, která na věž navazuje; věž ji musí převýšit. */
function towerLevel(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  if (s.type === 'gate') return levelOf(w, x, y);
  return Math.max(-Infinity, ...footprint(s.type, s.size, s.dir).flatMap(([ox, oy]) => { const [i, j] = [x - s.at[0] + ox, y - s.at[1] + oy]; return links(w, i, j).map((on, d) => (on ? levelOf(w, i + DIRS[d]![0], j + DIRS[d]![1]) : -Infinity)); }));
}
/** Navazuje na věž hradba nebo brána nejvyšší výšky? */
function besideTall(w: World, x: number, y: number): boolean {
  const s = w.structureAt(x, y)!;
  if (s.type === 'gate') return s.high === TALL;
  return footprint(s.type, s.size, s.dir).some(([ox, oy]) => { const [i, j] = [x - s.at[0] + ox, y - s.at[1] + oy]; return links(w, i, j).some((on, d) => on && w.structureAt(i + DIRS[d]![0], j + DIRS[d]![1])!.high === TALL && w.structureAt(i + DIRS[d]![0], j + DIRS[d]![1])!.type !== 'tower'); });
}

/** Podezdívka celé stavby: nejvyšší roh všech jejích čtverců. */
export function groupBase(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  if (s.type === 'house') return unitBase(w, x, y);
  if (s.type !== 'tower' || s.size !== 2) return w.baseHeight(x, y);
  return Math.max(...footprint('tower', 2, 0).map(([ox, oy]) => w.baseHeight(x - s.at[0] + ox, y - s.at[1] + oy)));
}

/** Jak dlouhé jsou schody z ochozu na vyšší bránu. */
export const GATE_STEPS = 0.24;
/** O kolik je vršek brány ve směru d výš než ochoz, který na ni vede; 0, když se schody nestaví. */
export function gateRise(w: World, x: number, y: number, d: number): number {
  const [s, o] = [w.structureAt(x, y), w.structureAt(x + DIRS[d]![0], y + DIRS[d]![1])];
  if (s?.type !== 'wall' || !o || !isPassage(o) || isWaterGate(o) || !hasWalk(s) || !hasWalk(o) || !links(w, x, y)[d]) return 0;
  const up = walkHeight(w, x + DIRS[d]![0], y + DIRS[d]![1]) - crest(w, x, y, d, 0.5) - riseOf(w.rules.walls[s.kind]!, s.high);
  return up > 0.03 && up < 0.6 ? up : 0;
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
