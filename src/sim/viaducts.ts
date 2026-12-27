import { along } from './bridges';
import { DIRS, LEVEL_H } from './constants';
import type { Rules, SpanRule, WallRule } from './rules';
import { crestMiddle, isFort } from './walls';
import type { World } from './world';

/**
 * Mosty přes údolí. Most není stavba na čtverci, ale samostatná vrstva: pod ním zůstává terén, voda i cesta
 * a nahoře se chodí v horním patře nebo na něm stojí hradba.
 */
export interface Viaduct {
  /** Druh z bridges.json. */
  kind: string;
  /** 0 vede od západu na východ, 1 od severu na jih. */
  dir: number;
  /** První čtverec (západní či severní); most široký tři dílky pokračuje na jih či na východ. */
  x: number;
  y: number;
  len: number;
  /** Výška mostovky na začátku a na konci. */
  ha: number;
  hb: number;
  /** Kolikátý dílek je padací, -1 žádný. */
  draw: number;
  /** Padací díl je spuštěný. */
  open: boolean;
  /** Patra oblouků. Určují i to, jak široká cesta vede nahoře. */
  tiers: number;
  /** Mostní věže s bránou. */
  towers: BridgeTower[];
  /** Volný konec nad vodou: 0 = na začátku, 1 = na konci. Když chybí, stojí most na obou březích. */
  end?: { at: 0 | 1; look: EndLook };
}
/** Jak vypadá konec, který nedosáhl na druhý břeh: molo, nebo rozestavěný most. */
export const END_LOOKS = ['molo', 'stavba'] as const;
export type EndLook = (typeof END_LOOKS)[number];
export interface BridgeTower {
  /** Kolikátý dílek mostu. */
  i: number;
  /** 0 nízká, 1 vysoká. */
  high: number;
  /** Brána je otevřená. Vrata má na obou koncích a ovládají se naráz. */
  open: boolean;
  /** Střecha; když chybí, rozhoduje podoba mostu. */
  roof?: boolean;
}
export const TOWER_HEIGHTS = ['nízká', 'vysoká'] as const;

/** Je na vzdálenosti s od začátku volný konec? */
export const isLoose = (v: Viaduct, s: number): boolean => v.end !== undefined && s === (v.end.at === 1 ? v.len : 0);

/** Výška jednoho patra oblouků. */
export const TIER_H = 3 * LEVEL_H;
/** Kolik místa pod mostovkou potřebuje chodec. */
const HEADROOM = 0.7;
const EPS = 1e-6;

const at = (dir: number, x: number, y: number, s: number, o: number): [number, number] => (dir === 0 ? [x + s, y + o] : [x + o, y + s]);
/** Čtverec v pořadí i po délce a r na šířku. */
export const spanTile = (v: Viaduct, i: number, r: number): [number, number] => at(v.dir, v.x, v.y, i, r);
export const sliceOf = (v: Viaduct, x: number, y: number): number => (v.dir === 0 ? x - v.x : y - v.y);
export const deckOf = (v: Viaduct, x: number, y: number): number => v.ha + (v.hb - v.ha) * Math.min(1, Math.max(0, sliceOf(v, x, y) / v.len));
export const deckMiddle = (v: Viaduct, x: number, y: number): number => deckOf(v, x + 0.5, y + 0.5);
export function spanTiles(rule: SpanRule, v: Viaduct): [number, number][] {
  return Array.from({ length: v.len * rule.tiles }, (_, k) => spanTile(v, Math.floor(k / rule.tiles), k % rule.tiles));
}
/** Terén napříč mostem ve vzdálenosti i od začátku: pod středním dílkem a pod okraji. */
function crossHeights(w: World, rule: SpanRule, v: Viaduct, i: number): number[] {
  const h = Array.from({ length: rule.tiles + 1 }, (_, r) => { const [px, py] = spanTile(v, i, r); return w.vertexHeight(px, py); });
  const k = rule.half - 0.5;
  return rule.tiles === 1 ? h : [h[1]!, h[2]!, h[1]! + (h[0]! - h[1]!) * k, h[2]! + (h[3]! - h[2]!) * k];
}
/** Pořadí dílku na šířku a jestli je to střed, po kterém vede cesta i hradba. */
export const laneOf = (v: Viaduct, x: number, y: number): number => (v.dir === 0 ? y - v.y : x - v.x);
export const isMiddle = (rule: SpanRule, v: Viaduct, x: number, y: number): boolean => laneOf(v, x, y) === (rule.tiles - 1) / 2;

/** Šířka patra i shora (půlka). Dvoupatrový most má nahoře cestu jen pro povoz, třípatrový jen lávku. */
export function tierHalf(rule: SpanRule, v: Viaduct, i: number): number {
  const top = v.tiers === 1 ? rule.half : Math.min(rule.half, v.tiers === 2 ? 0.36 : 0.21);
  const bottom = rule.tiles === 3 || v.tiers === 1 ? rule.half : rule.half + 0.1;
  return v.tiers === 1 ? top : top + ((bottom - top) * i) / (v.tiers - 1);
}
/** Vejde se cesta i vedle středního dílku? */
const wide = (rule: SpanRule, v: Viaduct): boolean => tierHalf(rule, v, 0) > 0.8;
/** Má čtverec mostovku, na které se dá stát? */
export const isDeck = (rule: SpanRule, v: Viaduct, x: number, y: number): boolean => isMiddle(rule, v, x, y) || wide(rule, v);
/** Kde na mostovce jednotka stojí; na krajních dílcích u středu, aby nešla mimo most. */
export function deckSpot(rule: SpanRule, v: Viaduct, x: number, y: number): [number, number] {
  const o = ((rule.tiles - 1) / 2 - laneOf(v, x, y)) * 0.38;
  return v.dir === 0 ? [x + 0.5, y + 0.5 + o] : [x + 0.5 + o, y + 0.5];
}
export const towerAt = (v: Viaduct, x: number, y: number): BridgeTower | undefined => v.towers.find((t) => t.i === sliceOf(v, x, y));
/** Vede ve směru d z hradby na mostě vedlejší mostní věž? */
export function towerBeside(w: World, x: number, y: number, d: number): boolean {
  const v = w.viaductAt(x, y);
  return v !== null && d % 2 === 0 && along(v.dir, d) && w.viaductAt(x + DIRS[d]![0], y + DIRS[d]![1]) === v && towerAt(v, x + DIRS[d]![0], y + DIRS[d]![1]) !== undefined;
}
/** Rozměry věže podle cesty, na které stojí: půlka šířky, půlka průjezdu, jeho výška a výška celé věže. */
export function towerSizeOf(rule: SpanRule, v: Viaduct, high: number): { half: number; opening: number; clear: number; top: number } {
  const road = tierHalf(rule, v, 0);
  if (road > 0.8) return { half: 0.98, opening: 0.33, clear: 1, top: high ? 3.1 : 2 };
  if (road > 0.3) return { half: 0.49, opening: 0.27, clear: 0.86, top: high ? 2.6 : 1.7 };
  return { half: 0.33, opening: 0.15, clear: 0.68, top: high ? 1.95 : 1.25 };
}
/** Bez výslovné volby má kamenná věž na mostě pro povozy střechu jen vysoká, ostatní vždycky. */
export const towerRoof = (rule: SpanRule, t: BridgeTower): boolean => t.roof ?? (rule.material === 'wood' || rule.tiles === 3 || t.high > 0);
export const bridgeTowerCost = (rule: SpanRule, high: number): [string, number][] =>
  Object.entries(rule.tower).map(([r, n]) => [r, Math.ceil(n * (high ? 1.6 : 1))]);

/** Největší výška mostovky nad terénem. */
export function spanHeight(w: World, rule: SpanRule, v: Viaduct): number {
  let top = 0;
  for (let i = 0; i <= v.len; i++) top = Math.max(top, v.ha + ((v.hb - v.ha) * i) / v.len - Math.min(...crossHeights(w, rule, v, i)));
  return top;
}
/** Nejhlubší místo pod mostem v úrovních: kam až pilíře s tolika patry dosáhnou. */
export const reachOf = (rule: SpanRule, v: Viaduct): number => (rule.material === 'wood' ? rule.maxHeight : Math.min(rule.maxHeight, v.tiers * 3));
/** Kolik pater oblouků nad sebou most potřebuje; dřevěný stojí na kůlech a má vždycky jedno. */
export const tiersOf = (w: World, rule: SpanRule, v: Viaduct): number => (rule.material === 'wood' ? 1 : Math.max(1, Math.ceil(spanHeight(w, rule, v) / TIER_H - 0.01)));

export interface Pier { c: number; half: number; /** Zesílený pilíř pod mostní věží. */ tower?: boolean }
/** Půlka délky zesíleného pilíře. Mezi dvěma věžemi vedle sebe pod ním ještě zbude místo pro vodu. */
const TOWER_PIER = 0.36;
/** Úseky pevného mostu; padací díl ho rozdělí na dva. */
export const segments = (v: Viaduct): [number, number][] => ([[0, v.draw < 0 ? v.len : v.draw], [v.draw < 0 ? v.len : v.draw + 1, v.len]] as [number, number][]).filter(([a, b]) => b > a);
/** Kamenné pilíře jednoho úseku: krajní opěry a mezi nimi pilíř zhruba po třech dílcích. */
export function piersOf(v: Viaduct, [a, b]: [number, number]): Pier[] {
  const k = Math.max(1, Math.round((b - a) / 3));
  const out: Pier[] = [];
  for (let i = 0; i <= k; i++) {
    const s = a + (i * (b - a)) / k;
    const half = i > 0 && i < k ? 0.28 : isLoose(v, s) ? 0.24 : s === 0 || s === v.len ? 0.14 : 0.2;
    out.push({ c: s + (i === 0 ? half : i === k ? -half : 0), half });
  }
  // Úsek kratší než dva dílky podepřou samotné opěry, jinak by se pod ním ucpala voda.
  const towers = b - a < 2 ? [] : v.towers.filter((t) => t.i >= a && t.i < b);
  if (towers.length === 0) return out;
  const near = (p: Pier): boolean => towers.some((t) => Math.abs(p.c - t.i - 0.5) < 1);
  const all = [...out.filter((p, i) => i === 0 || i === k || !near(p)), ...towers.map((t): Pier => ({ c: t.i + 0.5, half: TOWER_PIER, tower: true }))].sort((p, q) => p.c - q.c);
  // Pilíř věže na kraji sroste s opěrou.
  const joined: Pier[] = [];
  for (const p of all) {
    const last = joined.at(-1);
    if (!last || p.c - p.half > last.c + last.half + 1e-9) { joined.push(p); continue; }
    const [from, to] = [Math.min(last.c - last.half, p.c - p.half), Math.max(last.c + last.half, p.c + p.half)];
    joined[joined.length - 1] = { c: (from + to) / 2, half: (to - from) / 2, tower: true };
  }
  return joined;
}
/** Půlka šířky pilíře v patře i; pod věží je aspoň tak široký jako věž. */
export const pierHalf = (rule: SpanRule, v: Viaduct, p: Pier, i: number): number => Math.max(tierHalf(rule, v, i), p.tower ? towerSizeOf(rule, v, 0).half : 0);
export const allPiers = (rule: SpanRule, v: Viaduct): Pier[] => (rule.material === 'stone' ? segments(v).flatMap((g) => piersOf(v, g)) : []);

/** Vejde se pod most jednotka a nestojí tam pilíř? */
export function clearBelow(w: World, rule: SpanRule, v: Viaduct, x: number, y: number): boolean {
  if (!isMiddle(rule, v, x, y)) return true; // středem krajního dílku se projde vedle mostu
  const s = sliceOf(v, x, y) + 0.5;
  return deckMiddle(v, x, y) - w.ground(x + 0.5, y + 0.5) >= HEADROOM && !allPiers(rule, v).some((p) => Math.abs(p.c - s) < p.half + 0.09);
}
/** Stojí mezi středem čtverce a jeho sousedem ve směru d pilíř? */
export function pierBetween(rule: SpanRule, v: Viaduct, x: number, y: number, d: number): boolean {
  if (rule.material === 'wood') return false;
  if (!isMiddle(rule, v, x, y) && !isMiddle(rule, v, x + DIRS[d]![0], y + DIRS[d]![1])) return false;
  if (d % 2 === 1) return true; // šikmo kolem kamenného pilíře neprojde
  if (!along(v.dir, d)) return false;
  const s = sliceOf(v, x, y) + (d < 4 ? 1 : 0);
  return allPiers(rule, v).some((p) => Math.abs(p.c - s) < 0.5);
}

/** Pořadí materiálů: kámen, cihla, dřevo. */
const RANK = { stone: 3, brick: 2, wood: 1 } as const;
/** Proč na mostě tahle hradba stát nesmí, nebo null. */
export function wallOnSpan(rule: SpanRule, v: Viaduct, x: number, y: number, wall: WallRule, thick: number): string | null {
  if (!isMiddle(rule, v, x, y)) return 'Hradba vede prostředkem mostu.';
  if (towerAt(v, x, y)) return 'Tady stojí mostní věž.';
  if (sliceOf(v, x, y) === v.draw) return 'Na padacím dílu mostu hradba stát nemůže.';
  if (RANK[wall.style] > RANK[rule.material]) return 'Tenhle most hradbu z takového materiálu neunese.';
  if (thick > Math.min(rule.maxWall, tierHalf(rule, v, 0) < 0.3 ? 1 : 2)) return 'Na tak úzkou cestu se hradba pro povoz nevejde.';
  return null;
}

/** Stojí na některém kraji tohohle dílku dům? */
export const housesOnSlice = (w: World, v: Viaduct, x: number, y: number): boolean => [0, 1, 2].some((r) => { const [i, j] = spanTile(v, sliceOf(v, x, y), r); return w.spanRule(v).tiles === 3 && w.structureAt(i, j)?.type === 'house'; });
/** Výška mostovky u vyššího a nižšího konce dílku. */
export const deckEdge = (v: Viaduct, x: number, y: number, high: boolean): number => { const h = [0, 1].map((k) => v.ha + ((v.hb - v.ha) * (sliceOf(v, x, y) + k)) / v.len); return high ? Math.max(...h) : Math.min(...h); };
/** Proč na mostě dům o tolika podlažích stát nesmí, nebo null. */
export function houseOnSpan(w: World, v: Viaduct, x: number, y: number, style: string, material: string, floors: number): string | null {
  const rule = w.spanRule(v);
  const { styles, materials } = w.rules.houses;
  if (!rule.houses) return 'Domy unese jen velký kamenný most přes tři dílky.';
  if (tierHalf(rule, v, 0) <= 0.8) return 'Tenhle most je nahoře úzký, domy se na něj nevejdou.';
  if (isMiddle(rule, v, x, y)) return 'Prostředkem mostu vede cesta, domy patří na jeho kraje.';
  if (!rule.houses.styles.includes(style)) return `Na most patří jen ${rule.houses.styles.map((k) => styles[k]!.name.toLowerCase()).join(' nebo ')} zástavba.`;
  if (!rule.houses.materials.includes(material)) return `Na most je to moc těžké, unese jen: ${rule.houses.materials.map((k) => materials[k]!.name.toLowerCase()).join(', ')}.`;
  if (floors > rule.houses.floors) return `Na mostě má dům nejvýš ${rule.houses.floors} podlaží.`;
  if (towerAt(v, x, y)) return 'Tady stojí mostní věž.';
  if (sliceOf(v, x, y) === v.draw) return 'Na padacím dílu mostu dům stát nemůže.';
  if (w.structureAt(...spanTile(v, sliceOf(v, x, y), 1))) return 'Prostředkem mostu tu vede hradba, k domu by se nedalo dojít.';
  if (w.baseHeight(x, y) > deckEdge(v, x, y, false) + LEVEL_H + EPS) return 'Dům by se zabořil do svahu.';
  return null;
}

export interface SpanPlan { span: Viaduct | null; tiles: [number, number][]; cost: [string, number][]; problem: string | null }

export function spanCost(rule: SpanRule, len: number, tiers: number): [string, number][] {
  return Object.entries(rule.cost).map(([r, n]) => [r, Math.ceil(n * len * tiers)]);
}

/**
 * Most mezi dvěma místy. Rovné břehy se samy odříznou, takže stačí táhnout zhruba z jedné strany na druhou.
 * S look vede most ze břehu, kde tažení začalo, a končí nad vodou nebo údolím tam, kde skončilo.
 */
export function planSpan(w: World, rules: Rules, kind: string, x0: number, y0: number, x1: number, y1: number, look: EndLook | null = null): SpanPlan {
  const rule = rules.spans[kind];
  if (!rule) return { span: null, tiles: [], cost: [], problem: 'Takový most neexistuje.' };
  const dir = Math.abs(x1 - x0) >= Math.abs(y1 - y0) ? 0 : 1;
  const n = (dir === 0 ? Math.abs(x1 - x0) : Math.abs(y1 - y0)) + 1;
  // Táhne se středem mostu.
  const mid = (rule.tiles - 1) / 2;
  const v: Viaduct = { kind, dir, x: dir === 0 ? Math.min(x0, x1) : x0 - mid, y: dir === 0 ? y0 - mid : Math.min(y0, y1), len: n, ha: 0, hb: 0, draw: -1, open: true, tiers: 1, towers: [] };
  const whole = spanTiles(rule, v).filter(([x, y]) => w.isLand(x, y));
  const fail = (problem: string, tiles = whole): SpanPlan => ({ span: null, tiles, cost: [], problem });
  const rows = Array.from({ length: rule.tiles }, (_, r) => r);

  /** Výška konce: co je za hranou dílku i na straně -1 nebo 1. */
  const end = (i: number, side: -1 | 1): number | null => {
    if (rows.some((r) => { const [x, y] = spanTile(v, i + side, r); return !w.isLand(x, y) || w.viaductAt(x, y) !== null; })) return null;
    // Rozhoduje střední dílek, tam vede cesta a může stát brána.
    const [x, y] = spanTile(v, i + side, mid);
    const s = w.structureAt(x, y);
    if (s && !isFort(s)) return null;
    if (isFort(s)) return crestMiddle(w, x, y);
    const edge = [0, 1].map((k) => { const [px, py] = spanTile(v, side < 0 ? i : i + 1, mid + k); return w.vertexHeight(px, py); });
    return Math.max(...edge) - Math.min(...edge) > LEVEL_H + EPS ? null : Math.max(...edge);
  };
  const spare = (i: number, side: -1 | 1): boolean => {
    if (rows.some((r) => { const [x, y] = spanTile(v, i, r); return !w.isLand(x, y) || w.structureAt(x, y) !== null; })) return true;
    const c = w.corners(...spanTile(v, i, mid));
    const h = end(i, side);
    return Math.max(...c) - Math.min(...c) < EPS && (h === null || h <= c[0]! + EPS);
  };
  let a = 0;
  let b = n - 1;
  // Volný konec zůstane tam, kam ho hráč dotáhl, jen neleze do moře.
  const loose = look === null ? null : (dir === 0 ? x1 >= x0 : y1 >= y0) ? 1 : 0;
  const sea = (i: number): boolean => rows.some((r) => !w.isLand(...spanTile(v, i, r)));
  while (a <= b && (loose === 0 ? sea(a) : spare(a, -1))) a++;
  while (b >= a && (loose === 1 ? sea(b) : spare(b, 1))) b--;
  if (a > b) return fail(look === null ? 'Tady není co přemostit. Táhni z jednoho břehu na druhý.' : 'Začni táhnout na břehu a pokračuj nad vodu.');
  const bank = [loose === 0 ? null : end(a, -1), loose === 1 ? null : end(b, 1)];
  const [ha, hb] = [bank[0] ?? (loose === 0 ? bank[1]! : null), bank[1] ?? (loose === 1 ? bank[0]! : null)];
  if (ha === null || hb === null) return fail(loose === null ? 'Konec mostu nemá pevný a rovný břeh. Když má skončit ve vodě, vyber molo nebo nedokončený most.' : 'Začni táhnout na pevném a rovném břehu.');
  [v.x, v.y] = spanTile(v, a, 0);
  Object.assign(v, { len: b - a + 1, ha, hb, ...(loose === null ? {} : { end: { at: loose, look } }) });
  const tiles = spanTiles(rule, v);
  const levels = (h: number): string => (Math.round((h / LEVEL_H) * 10) / 10).toLocaleString('cs-CZ');
  if (Math.abs(ha - hb) > LEVEL_H + EPS) return fail(`Konce mostu se výškou liší o ${levels(Math.abs(ha - hb))}, smí nejvýš o 1 úroveň.`, tiles);
  for (const [x, y] of tiles) {
    if (w.viaductAt(x, y)) return fail('Sem už jeden most zasahuje.', tiles);
    if (w.structureAt(x, y) || w.rocks[w.tile(x, y)]! > 0) return fail('V cestě mostu něco stojí.', tiles);
  }
  for (let i = 1; i < v.len; i++) if (Math.max(...crossHeights(w, rule, v, i)) > ha + ((hb - ha) * i) / v.len + 0.01) return fail('Most by vedl skrz kopec.', tiles);
  if (loose !== null && Math.max(...crossHeights(w, rule, v, loose === 1 ? v.len : 0)) > ha - 0.1) return fail('Volný konec musí být nad vodou nebo nad údolím, tady už je břeh.', tiles);
  const high = spanHeight(w, rule, v);
  if (high < 0.1) return fail('Tady není co přemostit. Táhni z jednoho břehu na druhý.', tiles);
  if (high > rule.maxHeight * LEVEL_H + EPS) return fail(`Pilíře by měly výšku ${levels(high)}, ${rule.name.toLowerCase()} unese nejvýš ${rule.maxHeight}.`, tiles);
  v.tiers = tiersOf(w, rule, v);
  return { span: v, tiles, cost: spanCost(rule, v.len, v.tiers), problem: null };
}

/** Navazuje konec mostu na to, co je na sousedním čtverci ve směru d? */
export function landing(w: World, v: Viaduct, x: number, y: number, d: number): boolean {
  if (d % 2 === 1 || !along(v.dir, d) || isLoose(v, d < 4 ? v.len : 0) || !isDeck(w.spanRule(v), v, x, y)) return false;
  const [dx, dy] = DIRS[d]!;
  if (w.viaductAt(x + dx, y + dy)) return false;
  const h = isFort(w.structureAt(x + dx, y + dy)) ? crestMiddle(w, x + dx, y + dy) : w.ground(x + 0.5 + dx * 0.51, y + 0.5 + dy * 0.51);
  return Math.abs(h - (d < 4 ? v.hb : v.ha)) <= LEVEL_H + EPS;
}
