import { DIRS, LEVEL_H } from './constants';
import { hash } from './hash';
import { cleanDetails, type DetailWish } from './details';
import { type HouseMaterialRule, type HouseStyleRule, type Roofing, ROOFINGS, type Rules } from './rules';
import { arm, crest, crestMiddle, hasWalk, isGateSide, isPassage, links, riseOf } from './walls';
import { bridgeAt, endToward } from './bridges';
import { roadAims, roadAt, roadTouch, SQUARE, townGround } from './roads';
import { deckEdge, deckOf, isMiddle } from './viaducts';
import { craftOf, readRace, type Shore, SHORE_KINDS, type WaterStyle } from './crafts';
import type { Structure, World } from './world';

/**
 * Domy: které čtverce tvoří jeden dům, co na co smí a kam sahají zdi.
 * Čtverec si pamatuje jen zástavbu, materiál každého podlaží a ke kterému domu patří; okna, dveře i střechu odvodí kreslení.
 */
export interface HouseTile {
  /** Zástavba ze souboru houses.json. */
  style: string;
  /** Materiály podlaží odspodu. */
  floors: string[];
  /** Stupeň zkázy, když je dům v troskách (ruins.ts); bez něj jsou to staré trosky u země. */
  ruin?: 1 | 2 | 3;
  /** Zmrazený dům se nedá upravovat, jen zbourat, poškodit a obnovit. */
  frozen?: true;
  /** Odkud má dům náhodu a vzhled, když je z knihovny nebo zmrazený (templates.ts). */
  proto?: Proto;
  /** Jak moc ho pobořily obléhací stroje, od 0 do 1. */
  dent?: number;
  /** Sousední čtverce se stejným číslem jsou jeden dům. */
  unit: number;
  /** Velká budova: v řadové zástavbě se spojí do bloku, ne jen do řady. */
  big?: boolean;
  /** Barva omítky z houses.json, nebo NO_PLASTER; když chybí, vybere si ji dům sám podle čísla. */
  plaster?: string;
  /** Nárožní kameny a vysoká okna přes dvě patra; když chybí, rozhodne dům sám. */
  quoins?: boolean;
  tall?: boolean;
  /** Věžička na velkém vesnickém domě, u města věž ze sloupce, který převyšuje sousedy; když chybí, rozhodne dům sám. */
  tower?: boolean;
  /** Má věž střechu, nebo nahoře volnou plošinu? Když chybí, rozhodne dům sám. */
  roofed?: boolean;
  /** Převislá střecha vyššího zděného domu a co ji nese; když chybí, rozhodne dům sám. */
  eaves?: Eaves;
  /** Krytina šikmé střechy; když chybí, vybere si ji dům podle zástavby a materiálu, viz roofingOf. */
  roofing?: Roofing;
  /** Ozdoby vlastní zástavbě a materiálu (details.ts); když chybí, vybere si je dům sám. */
  details?: DetailWish;
  /** Řemeslo z houses.json, nebo NO_CRAFT; když chybí, pozná se podle stavby a okolí (crafts.ts). */
  craft?: string;
  /** Zdi u vody s mlýnským kolem, molem nebo lávkou; doplňuje je simulace. */
  shore?: Shore[];
  /** Co hráč od domu uklidil, viz TRIMS; bit druh × 4 + strana. */
  gone?: number;
  /** Ručně umístěné dveře tohoto čtverce. */
  doors?: HouseDoor[];
  /** Popínavky u paty zdí, na každé straně nejvýš jedna. */
  vines?: Vine[];
  /** Vyříznutá podlaží: místo zdí otevřená lodžie, dům nad ní drží podpěry. Materiál si podlaží pamatuje, jsou z něj ty podpěry. */
  cuts?: HouseCut[];
}
/** Co si dům jinak vybírá podle okolí, zapsané natrvalo. */
export interface Fixed { doors: { d: number; back?: true; main?: true }[]; /** Strana s podloubím. */ porch?: number; craft: string | null; /** Strany, kde dům v řadě pokračoval cizím domem: zeď tam nemá nároží. */ row?: number[]; shed: boolean; tower: boolean; /** Čtverec vyčníval nad své okolí jako věž, viz isHouseTower. */ spire?: true; water: WaterStyle | null }
/** Číslo a čtverec, ze kterých se losuje vzhled, a o kolik čtvrtin je dům proti předloze otočený. */
export interface Proto { unit: number; x: number; y: number; turn: number; fixed?: Fixed }
/** Číslo, ze kterého si dům losuje vzhled. */
export const seedOf = (h: HouseTile): number => h.proto?.unit ?? h.unit;
/** Čtverec a strana pro náhodu na zdech; dům z knihovny má všude tytéž. */
export function spotSeed(w: World, x: number, y: number, d = 0): [number, number, number] {
  const p = w.structureAt(x, y)?.house?.proto;
  return p ? [p.x, p.y, (d - p.turn + 4) % 4] : [x, y, d];
}
const WATERS: readonly (WaterStyle | null)[] = ['benatky', 'arab', 'sever', 'prosty', null];
function cleanProto(p: Proto | undefined, rules: Rules): Proto | undefined {
  if (!p || ![p.unit, p.x, p.y, p.turn].every(Number.isInteger)) return undefined;
  const { fixed: f } = p;
  const base = { unit: p.unit, x: p.x, y: p.y, turn: ((p.turn % 4) + 4) % 4 };
  if (!f || !Array.isArray(f.doors)) return base;
  return { ...base, fixed: {
    doors: f.doors.filter((e) => SIDES[e?.d]).map((e) => ({ d: e.d, ...(e.back ? { back: true as const } : {}), ...(e.main ? { main: true as const } : {}) })), ...(SIDES[f.porch as number] ? { porch: f.porch! } : {}), ...(Array.isArray(f.row) && f.row.some((d) => SIDES[d]) ? { row: [...new Set(f.row.filter((d) => SIDES[d]))].sort() } : {}),
    craft: typeof f.craft === 'string' && rules.houses.crafts[f.craft] ? f.craft : null, shed: f.shed === true, tower: f.tower === true, ...(f.spire === true ? { spire: true as const } : {}), water: WATERS.includes(f.water) ? f.water : null,
  } };
}
/** Dům otočený o q čtvrtin; strany jdou v pořadí SIDES, tedy po směru hodin. */
export function turnHouse(h: HouseTile, q: number): HouseTile {
  const r = ((q % 4) + 4) % 4;
  if (r === 0) return h;
  const side = (d: number): number => (d + r) % 4;
  const p = h.proto;
  return {
    ...h, ...(h.vines ? { vines: h.vines.map((v) => ({ ...v, d: side(v.d) })).sort((a, b) => a.d - b.d) } : {}), ...(h.gone ? { gone: turnGone(h.gone, r) } : {}),
    ...(h.doors ? { doors: h.doors.map((e) => ({ ...e, d: side(e.d) })).sort((a, b) => a.k - b.k || a.d - b.d) } : {}), ...(h.shore ? { shore: h.shore.map((e) => ({ ...e, d: side(e.d) })) } : {}),
    ...(p ? { proto: { ...p, turn: side(p.turn), ...(p.fixed ? { fixed: { ...p.fixed, doors: p.fixed.doors.map((e) => ({ ...e, d: side(e.d) })).sort((a, b) => a.d - b.d), ...(p.fixed.porch === undefined ? {} : { porch: side(p.fixed.porch) }), ...(p.fixed.row ? { row: p.fixed.row.map(side).sort() } : {}) } } : {}) } } : {}),
  };
}
/** Popínavé rostliny, které se pnou po zdi domu. */
export const VINES = { brectan: 'Břečťan', ruze: 'Popínavá růže', vistarie: 'Vistárie' } as const;
export type VineKind = keyof typeof VINES;
export interface Vine { d: number; kind: VineKind }
/** Platný seznam popínavek z uložených dat, na každé straně nejvýš jedna. */
export const cleanVines = (list: unknown): Vine[] => (Array.isArray(list) ? list as Vine[] : []).filter((v, i, all) => SIDES[v?.d] && Object.hasOwn(VINES, v.kind) && all.findIndex((o) => o?.d === v.d) === i).map(({ d, kind }): Vine => ({ d, kind }));
/** Popínavky na domě, hradbě, věži nebo bráně. */
export const vinesAt = (w: World, x: number, y: number): readonly Vine[] => { const s = w.structureAt(x, y); return s?.house?.vines ?? s?.vines ?? []; };
/** Loubí uprostřed čtverce: místo mezi věcmi, nebo −1. Popínavka po něm je součást druhu věci (loubi_ruze). */
export function arborSlot(w: World, x: number, y: number): number {
  if (w.clutter.size === 0 || !w.isLand(x, y)) return -1;
  for (let k = 4; k < 8; k++) if (w.rules.clutter.items[w.clutter.get(w.tile(x, y) * 8 + k) ?? '']?.arbor) return w.tile(x, y) * 8 + k;
  return -1;
}
export const ARBOR = 'loubi_';
export const BARE_ARBOR = `${ARBOR}prouti`;
/** Co po loubí roste. */
export const arborVine = (kind: string): VineKind | null => { const v = kind.slice(ARBOR.length); return Object.hasOwn(VINES, v) ? v as VineKind : null; };
/** Proč se ke zdi na straně d popínavka zasadit nedá, nebo null. */
export function vineProblem(w: World, x: number, y: number, d: number): string | null {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (!s || s.type === 'bridge') return 'Popínavka se sází k patě domu nebo hradby, nebo na proutěné loubí.';
  if (s.ruined) return 'Na troskách se popínavka neudrží.';
  if (w.viaductAt(x, y)) return 'Na mostě není zem, kde by popínavka zakořenila.';
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  if (!w.isLand(i, j) || w.structureAt(i, j)) return 'Tahle zeď není volná, popínavka potřebuje zem a světlo.';
  if (wayThrough(w, x, y, d)) return 'Tudy vede průjezd.';
  return w.depthAt(x + 0.5 + SIDES[d]![0] * 0.56, y + 0.5 + SIDES[d]![1] * 0.56) > 0.05 ? 'Ve vodě popínavka nezakoření.' : null;
}
/** Tvary otvorů lodžie; tramy jsou jen ze dřeva, mříž a sloupky ze všeho, oblouky ze zdiva. */
export const CUT_LOOKS = { oblouky: 'Kulaté oblouky', lomene: 'Lomené oblouky s kružbou', sloupky: 'Štíhlé sloupky s překladem', tramy: 'Trámy se vzpěrami', podkovy: 'Podkovy s pruhy', osli: 'Oslí hřbety', mriz: 'Řezbovaná mříž' } as const;
export type CutLook = keyof typeof CUT_LOOKS;
export const CUT_EXTRAS = { balkon: 'Vystupuje jako balkon', zavesy: 'Závěsy', kvetiny: 'Truhlíky s květinami', lucerna: 'Lucerna', posezeni: 'Posezení' } as const;
export type CutExtra = keyof typeof CUT_EXTRAS;
export interface HouseCut { /** Podlaží, 0 = přízemí. */ k: number; /** Když chybí, vybere tvar i doplňky dům sám podle zástavby. */ look?: CutLook; extras?: CutExtra[] }
/** Hodí se tvar k materiálu podpěr? */
export const lookFits = (look: CutLook, masonry: boolean): boolean => (masonry ? look !== 'tramy' : ['tramy', 'sloupky', 'mriz'].includes(look));
/** Dveře umístěné ručně: prosté, zadní dvířka, vrata, nebo zákaz dveří na té zdi. */
/** „zadne“ zakáže jen dveře, „slepa“ zazdí i okna. */
/** „okno“ dá na zeď okna zvoleného tvaru a dveře na ní zakáže. */
export const DOOR_KINDS = ['dvere', 'dvirka', 'vrata', 'zadne', 'slepa', 'okno'] as const;
export type DoorKind = (typeof DOOR_KINDS)[number];
/** Je na zdi zákaz dveří? */
export const noDoor = (kind: DoorKind | null | undefined): boolean => kind === 'zadne' || kind === 'slepa' || kind === 'okno';
export const DOOR_SHAPES = { rovne: 'Rovný překlad', oblouk: 'Kulatý oblouk', lomeny: 'Lomený oblouk', podkova: 'Podkova', osli: 'Oslí hřbet' } as const;
export const WINDOW_SHAPES = {
  okenice: 'S okenicemi', kridla: 'Dvoukřídlé', vysoke_bile: 'Vysoké bílé', male: 'Malé', oblouk: 'Obloukové', kriz: 'S kamenným křížem', sdruzene: 'Sdružené', gotika: 'Gotické', velke: 'Velké s kružbou', bifora: 'Bifora',
  podkova: 'Podkova', ajimez: 'Dvojitá podkova', mriz: 'Dřevěná mříž', masrabija: 'Mašrabíja', kovana: 'Kovaná mříž', hruba: 'Hrubá mříž', strilna: 'Štěrbina', strilna_kriz: 'Křížová střílna', strilna_klic: 'Klíčová střílna',
} as const;
export type DoorShape = keyof typeof DOOR_SHAPES;
export type WindowShape = keyof typeof WINDOW_SHAPES;
/** Tvary, které se dají dát dveřím nebo oknu; zákazy žádný nemají. */
export const shapesOf = (kind: DoorKind | null): Record<string, string> => (kind === 'okno' ? WINDOW_SHAPES : kind === null || noDoor(kind) ? {} : DOOR_SHAPES);
export interface HouseDoor { /** Strana v pořadí SIDES. */ d: number; /** Podlaží, 0 = přízemí. */ k: number; kind: DoorKind; /** Tvar ze shapesOf; když chybí, vybere ho dům sám. */ shape?: string }
export interface Opening { kind: DoorKind; shape?: string }
/** Co na zdi vznikne klikem: jiný otvor se vloží, u stejného se vystřídá tvar a po posledním zase podle domu. Zákaz se druhým klikem zruší. */
export function nextOpening(old: Opening | null, kind: DoorKind | null, shape: string | null): Opening | null {
  if (kind === null) return null;
  const made = (id: string | null | undefined): Opening => ({ kind, ...(id ? { shape: id } : {}) });
  const list = Object.keys(shapesOf(kind));
  if (old?.kind !== kind) return made(shape);
  if (list.length === 0) return null;
  // Tvar vybraný v menu se napřed použije, střídá se až ten, který už na zdi je.
  if (shape !== null && shape !== old.shape) return made(shape);
  return made(list[old.shape === undefined ? 0 : list.indexOf(old.shape) + 1]);
}
/** Šířka náhledu otvoru na zdi. */
export const openingWide = (kind: DoorKind | null): number => (kind === 'vrata' ? 0.42 : kind === 'dvirka' ? 0.16 : kind === 'slepa' || kind === 'okno' ? 0.6 : 0.24);
export const NO_PLASTER = 'zadna';

/** Východ, jih, západ, sever. */
export const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export const isMasonry = (m: HouseMaterialRule): boolean => m.style === 'stone' || m.style === 'brick' || m.style === 'mud';

const firstKey = (o: object): string => Object.keys(o)[0]!;

export const EAVES = { krakorce: 'kamenné krakorce', tramy: 'dřevěné trámy', ne: 'bez převisu' } as const;
export type Eaves = keyof typeof EAVES;
/** Zdobení, které hráč zapíná a vypíná celému domu. */
/** Drobnosti, které si dům přidává sám: doplněk u zdi přízemí, loď a molo před zdí, prádlo nad ulicí, pramice a molo na rybníku. */
export const TRIMS = ['doplnek', 'lod', 'molo', 'pradlo', 'pramice', 'rybnik'] as const;
/** Popínavka se maže stejně jako ostatní drobnosti, ale pamatuje si ji dům v seznamu vines. */
export type TrimKind = (typeof TRIMS)[number] | 'popinavka';
/** Bit drobnosti; ty na rybníku na straně nezávisejí, proto zaberou všechny čtyři. */
export const trimBit = (what: (typeof TRIMS)[number], d: number): number => (TRIMS.indexOf(what) > 3 ? 15 : 1 << d) << (TRIMS.indexOf(what) * 4);
export const isGone = (h: { gone?: number } | null | undefined, what: (typeof TRIMS)[number], d = 0): boolean => ((h?.gone ?? 0) & trimBit(what, d)) !== 0;
/** Uklizené drobnosti domu otočeného o q čtvrtin. */
export const turnGone = (gone: number, q: number): number => { let out = 0; for (let i = 0; i < TRIMS.length; i++) { const n = (gone >> (i * 4)) & 15; const r = ((q % 4) + 4) % 4; out |= (((n << r) | (n >> (4 - r))) & 15) << (i * 4); } return out; };

export const HOUSE_FLAGS = ['quoins', 'tall', 'tower', 'roofed'] as const;

/** Doplní, co v mapě chybí; domy ze starších map jsou vesnické, hrázděné a přízemní. */
export function houseTile(h: Partial<HouseTile> | undefined, rules: Rules): HouseTile {
  const { styles, materials } = rules.houses;
  const style = h?.style !== undefined && styles[h.style] ? h.style : firstKey(styles);
  const rule = styles[style]!;
  const known = (h?.floors ?? []).filter((m) => materials[m]).slice(0, rule.maxFloors);
  const floors = known.length > 0 ? known : [materials.hrazdeni ? 'hrazdeni' : firstKey(materials)];
  while (floors.length < rule.minFloors) floors.push(floors[floors.length - 1]!);
  const doors = (Array.isArray(h?.doors) ? h.doors : []).filter((e, i, all) => SIDES[e?.d] && Number.isInteger(e.k) && e.k >= 0 && e.k < floors.length && DOOR_KINDS.includes(e.kind) && all.findIndex((o) => o?.d === e.d && o.k === e.k) === i).map(({ d, k, kind, shape }): HouseDoor => ({ d, k, kind, ...(shape !== undefined && Object.hasOwn(shapesOf(kind), shape) ? { shape } : {}) }));
  // Horní podlaží vyříznout nejde, nebylo by co podpírat.
  const cuts = (Array.isArray(h?.cuts) ? h.cuts : []).filter((e, i, all) => Number.isInteger(e?.k) && e.k >= 0 && e.k < floors.length - 1 && all.findIndex((o) => o?.k === e.k) === i)
    .map(({ k, look, extras }): HouseCut => ({ k, ...(look !== undefined && look in CUT_LOOKS ? { look } : {}), ...(Array.isArray(extras) ? { extras: extras.filter((e) => e in CUT_EXTRAS) } : {}) }));
  const flags = Object.fromEntries(HOUSE_FLAGS.filter((f) => typeof h?.[f] === 'boolean').map((f) => [f, h![f]]));
  const shore = (Array.isArray(h?.shore) ? h.shore : []).filter((e) => SIDES[e?.d] && SHORE_KINDS.includes(e.kind) && (e.kind !== 'rybnik' || (Array.isArray(e.at) && e.at.length === 2 && e.at.every(Number.isInteger))))
    .map(({ d, kind, at, race }): Shore => ({ d, kind, ...(kind === 'rybnik' ? { at: [at![0], at![1]] } : {}), ...(kind === 'kolo' ? readRace(race) : {}) }));
  const vines = cleanVines(h?.vines);
  const gone = Number.isInteger(h?.gone) ? h!.gone! & ((1 << (TRIMS.length * 4)) - 1) : 0;
  const craft = h?.craft !== undefined && (h.craft === 'zadne' || rules.houses.crafts[h.craft]?.rank === rule.rank) ? { craft: h.craft } : {};
  const eaves = h?.eaves !== undefined && Object.hasOwn(EAVES, h.eaves) ? { eaves: h.eaves } : {};
  const roofing = h?.roofing !== undefined && (ROOFINGS as readonly string[]).includes(h.roofing) ? { roofing: h.roofing } : {};
  const details = cleanDetails(h?.details);
  const dent = typeof h?.dent === 'number' && h.dent > 0 ? { dent: Math.min(1, h.dent) } : {};
  const proto = cleanProto(h?.proto, rules);
  const ruin = h?.ruin === 1 || h?.ruin === 2 || h?.ruin === 3 ? { ruin: h.ruin } : {};
  return { style, floors, unit: h?.unit ?? 0, ...ruin, ...(h?.frozen === true ? { frozen: true as const } : {}), ...(proto ? { proto } : {}), ...dent, ...flags, ...eaves, ...roofing, ...(details === undefined ? {} : { details }), ...craft, ...(gone ? { gone } : {}), ...(vines.length > 0 ? { vines } : {}), ...(shore.length > 0 ? { shore } : {}), ...(doors.length > 0 ? { doors } : {}), ...(cuts.length > 0 ? { cuts } : {}), ...(h?.big && rule.block > 0 ? { big: true } : {}), ...(rule.plaster && h?.plaster && (h.plaster === NO_PLASTER || rules.houses.plasters[h.plaster]) ? { plaster: h.plaster } : {}) };
}

/** Krytina šikmé střechy domu. Chudší materiály a vesnice mají šindel a došky, viz roof.covers v houses.json. */
export function roofingOf(rules: Rules, h: HouseTile): Roofing {
  if (h.roofing) return h.roofing;
  const list = Object.entries(rules.houses.styles[h.style]!.roof.covers?.[rules.houses.materials[h.floors[h.floors.length - 1]!]!.style] ?? {}) as [Roofing, number][];
  let r = hash(seedOf(h), 171) * list.reduce((n, [, v]) => n + v, 0);
  for (const [id, v] of list) { if (r < v) return id; r -= v; }
  return 'taska';
}

export const houseStyle = (w: World, s: Structure): HouseStyleRule => w.rules.houses.styles[s.house!.style]!;

/** Všechny čtverce domu, do kterého čtverec patří, seřazené od severozápadu. */
export function unitTiles(w: World, x: number, y: number): [number, number][] {
  const s = w.structureAt(x, y);
  if (s?.type !== 'house' || !s.house) return [];
  const out: [number, number][] = [[x, y]];
  const seen = new Set([w.tile(x, y)]);
  for (let i = 0; i < out.length; i++) {
    for (const [dx, dy] of SIDES) {
      const [px, py] = [out[i]![0] + dx, out[i]![1] + dy];
      if (!w.isLand(px, py) || seen.has(w.tile(px, py)) || !sameUnit(s, w.structureAt(px, py))) continue;
      seen.add(w.tile(px, py));
      out.push([px, py]);
    }
  }
  return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

export const sameUnit = (a: Structure, b: Structure | null): boolean => b?.type === 'house' && b.house!.unit === a.house!.unit && b.house!.style === a.house!.style && b.ruined === a.ruined;

/** Na čem čtverec domu stojí: nejvyšší roh terénu, nebo na mostě mostovka. */
export const footOf = (w: World, x: number, y: number): number => { const v = w.viaductAt(x, y); return v ? deckEdge(v, x, y, true) : w.baseHeight(x, y); };
/** Kam až dolů sahá podezdívka. */
export const soleOf = (w: World, x: number, y: number): number => { const v = w.viaductAt(x, y); return v ? deckEdge(v, x, y, false) - 0.04 : Math.min(...w.corners(x, y)) - 0.15; };
/** Výška, na které se stojí před domem ze čtverce x, y. */
export const stepOf = (w: World, x: number, y: number, px: number, pz: number): number => { const v = w.viaductAt(x, y); return v ? deckOf(v, px, pz) : w.ground(px, pz); };

/** Podlaha přízemí: celý dům ji má v jedné výšce, u nejvyššího rohu terénu. */
export const unitBase = (w: World, x: number, y: number): number => Math.max(...unitTiles(w, x, y).map(([i, j]) => footOf(w, i, j)));

export const houseHeight = (w: World, s: Structure): number => s.house!.floors.length * houseStyle(w, s).floorHeight;

/** Navazuje v podlaží k zeď čtverce na čtverec o (dx, dy) vedle? Městské domy se dotýkají i s cizím domem. */
export function housesMeet(w: World, x: number, y: number, dx: number, dy: number, k: number): boolean {
  const s = w.structureAt(x, y)!;
  const o = w.isLand(x + dx, y + dy) ? w.structureAt(x + dx, y + dy) : null;
  if (o?.type !== 'house' || !o.house) return false;
  if (sameUnit(s, o)) return o.house.floors.length > k;
  if (!houseStyle(w, s).row || o.house.style !== s.house!.style || s.ruined || o.ruined || isShed(w, x, y) !== isShed(w, x + dx, y + dy)) return false;
  // Věž nad střechou cizího nižšího domu stojí volně.
  return k < o.house.floors.length || !rowTower(w, x, y) || unitBase(w, x, y) + k * houseStyle(w, s).floorHeight < unitBase(w, x + dx, y + dy) + houseHeight(w, o) - 0.02;
}

// ---------------------------------------------------------------- věže domů

/** Sloupec města celý z kamene nebo cihel, aspoň o dvou podlažích: jen z něj může být věž. */
function towerStuff(w: World, x: number, y: number): boolean {
  const s = w.structureAt(x, y);
  return s?.type === 'house' && !s.ruined && houseStyle(w, s).rank === 'town' && s.house!.floors.length >= 2 && !w.viaductAt(x, y)
    && s.house!.floors.every((m) => ['stone', 'brick'].includes(w.rules.houses.materials[m]!.style)) && !leanOf(w, unitTiles(w, x, y));
}
/** O kolik podlaží sloupec převyšuje nejvyšší dům, kterého se dotýká: 0 nemůže být věží, Infinity stojí sám. */
export function towerRise(w: World, x: number, y: number): number {
  if (!towerStuff(w, x, y)) return 0;
  const s = w.structureAt(x, y)!;
  const h = houseStyle(w, s).floorHeight;
  let rise = Infinity;
  for (const [dx, dy] of SIDES) {
    if (!housesMeet(w, x, y, dx, dy, 0)) continue;
    const o = w.structureAt(x + dx, y + dy)!;
    const top = sameUnit(s, o) ? o.house!.floors.length : Math.ceil((unitBase(w, x + dx, y + dy) + houseHeight(w, o) - unitBase(w, x, y)) / h - 0.03);
    rise = Math.min(rise, s.house!.floors.length - top);
  }
  return Math.max(0, rise);
}
/** Může být ze čtverce věž, a přeje si ji dům? Z řady cizích domů sama vyroste, jen když je převyšuje o dvě podlaží. */
export function isCityTower(w: World, x: number, y: number): boolean {
  const s = w.structureAt(x, y)!;
  if (s.house!.tower === false || s.house!.proto?.fixed?.tower === false) return false;
  const rise = towerRise(w, x, y);
  if (rise === 0) return false;
  return s.house!.tower === true || s.house!.proto?.fixed?.tower === true || rise >= 2 || SIDES.every(([dx, dy]) => !housesMeet(w, x, y, dx, dy, 0) || sameUnit(s, w.structureAt(x + dx, y + dy)));
}
const rowTowers = new WeakMap<World, { s: number; t: number; map: Map<number, boolean> }>();
/** Totéž s pamětí, ptá se na to každý kus zdi. */
function rowTower(w: World, x: number, y: number): boolean {
  let m = rowTowers.get(w);
  if (m?.s !== w.rev.structures || m.t !== w.rev.terrain) rowTowers.set(w, m = { s: w.rev.structures, t: w.rev.terrain, map: new Map() });
  const t = w.tile(x, y);
  let v = m.map.get(t);
  if (v === undefined) m.map.set(t, v = isCityTower(w, x, y));
  return v;
}

/** Nízký čtverec celý ze dřeva: podle okolí z něj bývá kůlna. */
const woodLow = (w: World, s: Structure | null, most = 1): boolean => s?.type === 'house' && !s.ruined && s.house!.floors.length <= most && s.house!.floors.every((f) => w.rules.houses.materials[f]!.style === 'wood');
const shedMaps = new WeakMap<World, { rev: number; map: Uint8Array }>();
/**
 * Kůlna: přízemní dřevěný dům ve městě, na vesnici jen když je přilepený k hradbě nebo k pořádnému domu.
 * U církevní zástavby je kůlnou i dvoupodlažní dřevo přilepené ke zděnému kostelu nebo k hradbě; samostatné je kaple.
 * Nemá okna ani komín, zato vrata; k sousední zdi se opírá pultovou střechou.
 */
export function isShed(w: World, x: number, y: number): boolean {
  let m = shedMaps.get(w);
  if (m?.rev !== w.rev.structures) {
    m = { rev: w.rev.structures, map: new Uint8Array(w.w * w.h) };
    shedMaps.set(w, m);
    const seen = new Set<number>();
    for (const [t, s] of w.structures.entries()) {
      const fixed = s?.type === 'house' ? s.house!.proto?.fixed : undefined;
      if (fixed) { if (fixed.shed) m.map[t] = 1; continue; }
      if (seen.has(t) || !woodLow(w, s, 2) || w.viaductAt(t % w.w, Math.floor(t / w.w))) continue;
      const tiles = unitTiles(w, t % w.w, Math.floor(t / w.w));
      for (const [i, j] of tiles) seen.add(w.tile(i, j));
      const { rank, look } = houseStyle(w, s!);
      const church = rank === 'church' && look !== 'desert';
      if (!tiles.every(([i, j]) => woodLow(w, w.structureAt(i, j), church ? 2 : 1))) continue;
      const beside = (): boolean => tiles.some(([i, j]) => SIDES.some(([dx, dy]) => { const o = w.isLand(i + dx, j + dy) ? w.structureAt(i + dx, j + dy) : null; return o !== null && !o.ruined && (o.type === 'wall' || o.type === 'tower' || (o.type === 'house' && (church ? o.house!.floors.every((f) => isMasonry(w.rules.houses.materials[f]!)) : !woodLow(w, o)))); }));
      if (rank === 'town' || ((rank === 'village' || church) && beside())) for (const [i, j] of tiles) m.map[w.tile(i, j)] = 1;
    }
  }
  return m.map[w.tile(x, y)] === 1;
}

/**
 * Zabírá dům v podlaží k tuhle část čtverce? Strana −1, 0, 1 znamená okraj, střed a okraj; střed patří domu vždycky,
 * okraj jen tam, kde dům pokračuje k sousedovi, a roh, když je dům na všech čtvercích kolem něj.
 */
export function houseCovers(w: World, x: number, y: number, a: number, b: number, k: number): boolean {
  if (a !== 0 && !housesMeet(w, x, y, a, 0, k)) return false;
  if (b !== 0 && !housesMeet(w, x, y, 0, b, k)) return false;
  return a === 0 || b === 0 || housesMeet(w, x, y, a, b, k);
}

// ---------------------------------------------------------------- domy a hradby

const solidHouse = (w: World, x: number, y: number): Structure | null => { const s = w.isLand(x, y) && !w.viaductAt(x, y) ? w.structureAt(x, y) : null; return s?.type === 'house' && !s.ruined ? s : null; };

/** Vede hradba čtvercem rovně napříč ke směru d? Pak se k ní dům může přilepit. */
const runsAcross = (w: World, x: number, y: number, d: number): boolean => { const on = links(w, x, y); return on[(d + 2) % 8]! && on[(d + 6) % 8]!; };

/** Dotáhne se hradba nebo brána ve směru d až ke zdi domu? */
export function wallMeetsHouse(w: World, x: number, y: number, d: number): boolean {
  if (d % 2 === 1) return false;
  const s = w.structureAt(x, y);
  const [dx, dy] = DIRS[d]!;
  if (!s || s.ruined || !solidHouse(w, x + dx, y + dy) || w.viaductAt(x, y)) return false;
  if (isPassage(s) || isGateSide(s)) return (s.dir === 0) === (dx !== 0);
  return s.type === 'wall' && !runsAcross(w, x, y, d);
}

/** Vršek hradby (ochoz) na čtverci. */
export const wallTop = (w: World, x: number, y: number): number => { const s = w.structureAt(x, y)!; return crestMiddle(w, x, y) + riseOf(w.rules.walls[s.kind]!, s.high); };

/** Výška stěny kůlny. */
export const SHED_HIGH = 0.5;
export interface Lean { /** Pořadí strany v SIDES, kde stojí hradba. */ d: number; /** Jak daleko za hranu čtverce dům sahá, až k líci hradby. */ reach: number; /** Nejnižší vršek hradby za domem. */ top: number }
/**
 * Dům přilepený k hradbě: v jedné řadě a za každým jeho čtvercem vede rovně tatáž hradba.
 * Jeho zadní zeď se posune až k ní a střecha k ní stoupá.
 */
export function leanOf(w: World, tiles: [number, number][]): Lean | null {
  const first = w.structureAt(...tiles[0]!)!;
  const shed = isShed(w, ...tiles[0]!);
  if (first.ruined || (!shed && !houseStyle(w, first).leans) || w.viaductAt(...tiles[0]!)) return null;
  let house: Lean | null = null;
  const base = Math.max(...tiles.map(([x, y]) => w.baseHeight(x, y)));
  for (const [d, [dx, dy]] of SIDES.entries()) {
    if (tiles.some(([x, y]) => (dx !== 0 ? x !== tiles[0]![0] : y !== tiles[0]![1]))) continue;
    let [reach, top] = [0.5, Infinity];
    const all = tiles.every(([x, y]) => {
      const [i, j] = [x + dx, y + dy];
      const s = w.isLand(i, j) ? w.structureAt(i, j) : null;
      if (s?.type !== 'wall' || s.ruined || w.viaductAt(i, j) || !runsAcross(w, i, j, d * 2)) return false;
      reach = Math.min(reach, 0.5 - w.rules.walls[s.kind]!.widths[s.thick]! / 2);
      top = Math.min(top, wallTop(w, i, j));
      return true;
    });
    if (all && top > base + 0.3) return { d, reach, top };
    if (!shed || house) continue;
    // Kůlna se opře i o dům, který je vyšší než ona.
    [reach, top] = [0.5, Infinity];
    const wall = tiles.every(([x, y]) => {
      const [i, j] = [x + dx, y + dy];
      const s = w.isLand(i, j) ? w.structureAt(i, j) : null;
      if (s?.type !== 'house' || s.ruined || w.viaductAt(i, j) || isShed(w, i, j)) return false;
      reach = Math.min(reach, houseStyle(w, s).inset);
      top = Math.min(top, unitBase(w, i, j) + houseHeight(w, s));
      return true;
    });
    if (wall && top > base + SHED_HIGH * first.house!.floors.length) house = { d, reach, top };
  }
  return house;
}

// ---------------------------------------------------------------- tvary, které se poznají z půdorysu

/** Největší uzavřený dvůr ve čtvercích. */
export const COURT_MAX = 36;
interface Yards { rev: number; map: Uint8Array; inner: Uint8Array; /** Uzavřené dvory a zda do nich vede brána. */ list: { tiles: number[]; gate: boolean }[] }
const courts = new WeakMap<World, Yards>();
/**
 * Nádvoří: volné čtverce ze všech stran uzavřené domy, hradbami a branami, aspoň z poloviny domy.
 * Úhlopříčně se ven nechodí, takže stačí, když se stavby dotýkají rohem.
 */
export const courtyards = (w: World): Uint8Array => yardsOf(w).map;
/** Dvory všech velikostí: nádvoří a větší prostory za domy, do kterých nevede brána. Prostor s branou jsou ulice za hradbami. */
export const innerYards = (w: World): Uint8Array => yardsOf(w).inner;
export const yardList = (w: World): Yards['list'] => yardsOf(w).list;
/** Dvory rozvinutého kusu nepravidelné sítě; počítají se na celé síti, z kusu by nebylo poznat, jestli jsou uzavřené. */
export function setYards(w: World, map: Uint8Array, inner: Uint8Array, list: Yards['list']): void { courts.set(w, { rev: w.rev.structures, map, inner, list }); }
function yardsOf(w: World): Yards {
  const known = courts.get(w);
  if (known?.rev === w.rev.structures) return known;
  const map = new Uint8Array(w.w * w.h);
  const inner = new Uint8Array(w.w * w.h);
  const regions: Yards['list'] = [];
  const seen = new Uint8Array(w.w * w.h);
  const shut = (x: number, y: number): boolean => { const s = w.structureAt(x, y); return s !== null && !s.ruined && s.type !== 'bridge'; };
  for (let t = 0; t < map.length; t++) {
    if (seen[t] || !w.isLand(t % w.w, Math.floor(t / w.w)) || shut(t % w.w, Math.floor(t / w.w))) continue;
    const list = [t];
    seen[t] = 1;
    let [open, gate, houses, edges] = [false, false, 0, 0];
    for (let i = 0; i < list.length; i++) {
      const [x, y] = [list[i]! % w.w, Math.floor(list[i]! / w.w)];
      for (const [dx, dy] of SIDES) {
        const [px, py] = [x + dx, y + dy];
        if (!w.isLand(px, py)) { open = true; continue; }
        if (shut(px, py)) { edges++; const s = w.structureAt(px, py)!; if (s.type === 'house') houses++; if (isPassage(s)) gate = true; continue; }
        const n = w.tile(px, py);
        if (!seen[n]) { seen[n] = 1; list.push(n); }
      }
    }
    if (open || houses * 2 < edges) continue;
    regions.push({ tiles: list, gate });
    if (list.length <= COURT_MAX) for (const n of list) map[n] = 1;
    if (list.length <= COURT_MAX || !gate) for (const n of list) inner[n] = 1;
  }
  const found = { rev: w.rev.structures, map, inner, list: regions };
  courts.set(w, found);
  return found;
}

/** Průjezd na nádvoří hradu: čtverce od vnější strany k vnitřní, out = strana, kterou se vyjíždí ven, base = podlaha. */
export interface Way { tiles: [number, number][]; out: number; base: number; outer: number; inner: number }
const wayMaps = new WeakMap<World, { s: number; t: number; r: number; list: Way[]; at: Map<number, Way> }>();
const WAY_LONG = 6;
/** Každé uzavřené nádvoří, do kterého nevede brána, dostane průjezd přízemím hradu, který ho obklopuje. */
export function waysOf(w: World): { list: Way[]; at: Map<number, Way> } {
  const old = wayMaps.get(w);
  const { structures: s, terrain: t, roads: r } = w.rev;
  if (old?.s === s && old.t === t && old.r === r) return old;
  const list: Way[] = [];
  const at = new Map<number, Way>();
  const { list: yards } = yardsOf(w);
  const shut = new Set(yards.flatMap((y) => (y.gate ? [] : y.tiles)));
  for (const yard of yards) {
    if (yard.gate) continue;
    const mine = new Set(yard.tiles);
    const [cx, cy] = [yard.tiles.reduce((n, k) => n + (k % w.w), 0) / mine.size, yard.tiles.reduce((n, k) => n + Math.floor(k / w.w), 0) / mine.size];
    let best: Way | null = null;
    let least = Infinity;
    for (const k of yard.tiles) for (const [d, [dx, dy]] of SIDES.entries()) {
      const [yx, yy] = [k % w.w, Math.floor(k / w.w)];
      const first = w.isLand(yx + dx, yy + dy) ? w.structureAt(yx + dx, yy + dy) : null;
      if (first?.type !== 'house' || first.ruined || houseStyle(w, first).rank !== 'castle') continue;
      const line: [number, number][] = [];
      let [x, y] = [yx + dx, yy + dy];
      while (line.length <= WAY_LONG && w.isLand(x, y) && !w.viaductAt(x, y) && (line.length === 0 || sameUnit(first, w.structureAt(x, y)))) { line.push([x, y]); x += dx; y += dy; }
      if (line.length > WAY_LONG || !w.isLand(x, y) || w.structureAt(x, y) || mine.has(w.tile(x, y))) continue;
      const [end, start] = [line[line.length - 1]!, line[0]!];
      const back = (d + 2) % 4;
      const base = unitBase(w, ...start);
      const inner = w.ground(start[0] + 0.5 - dx * 0.55, start[1] + 0.5 - dy * 0.55);
      const outer = w.ground(end[0] + 0.5 + dx * 0.55, end[1] + 0.5 + dy * 0.55);
      const drops = [Math.abs(base - inner), Math.abs(base - outer)];
      const kinds = [doorAt(w, ...end, d, 0), doorAt(w, ...start, back, 0)];
      if (Math.max(...drops) > 2 * LEVEL_H + 0.01 || kinds.some(noDoor) || line.some(([i, j]) => cutAt(w, i, j, 0))) continue;
      const cost = 2 * line.length + 3 * (drops[0]! + drops[1]!) + line.filter(([i, j]) => isHouseTower(w, i, j)).length * 3 + (shut.has(w.tile(x, y)) ? 12 : 0)
        - (roadAt(w, x, y) ? 1.5 : 0) - (roadAt(w, yx, yy) ? 0.5 : 0) - 50 * kinds.filter((e) => e === 'vrata').length + 0.05 * Math.hypot(yx - cx, yy - cy) + 0.001 * [1, 0, 2, 3][d]!;
      if (cost < least - 1e-9) { least = cost; best = { tiles: line.reverse(), out: d, base, outer, inner }; }
    }
    if (!best) continue;
    list.push(best);
    for (const [x, y] of best.tiles) at.set(w.tile(x, y), best);
  }
  const found = { s, t, r, list, at };
  wayMaps.set(w, found);
  return found;
}
/** Vede průjezd zdí na straně d? */
export const wayThrough = (w: World, x: number, y: number, d: number): Way | null => {
  const way = waysOf(w).at.get(w.tile(x, y));
  return way && way.out % 2 === d % 2 ? way : null;
};

/** Ručně umístěné dveře, nebo null. */
export const doorAt = (w: World, x: number, y: number, d: number, k: number): DoorKind | null => w.structureAt(x, y)?.house?.doors?.find((e) => e.d === d && e.k === k)?.kind ?? null;

/** Celý ručně zvolený otvor i s tvarem. */
export const openingAt = (w: World, x: number, y: number, d: number, k: number): HouseDoor | null => w.structureAt(x, y)?.house?.doors?.find((e) => e.d === d && e.k === k) ?? null;

/** Vyříznutý blok podlaží k, nebo null. */
export const cutAt = (w: World, x: number, y: number, k: number): HouseCut | null => (w.isLand(x, y) ? w.structureAt(x, y)?.house?.cuts?.find((e) => e.k === k) ?? null : null);
/** Dodatek k důvodu, proč mazání blok uvnitř domu nevyřízlo, a k prázdnému bloku. */
export const FROM_TOP = 'Celé podlaží strhneš klikem na nejvyšší patro nebo střechu.';
export const ALREADY_CUT = 'Tenhle blok už je prázdný. Zazdíš ho nástrojem Lodžie.';
/** Proč blok domu vyříznout nejde, nebo null. */
export function cutProblem(w: World, x: number, y: number, k: number): string | null {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (s?.type !== 'house') return 'Vyříznout jde jen blok domu.';
  if (s.ruined) return 'Z trosek se nic vyříznout nedá.';
  if (!(k >= 0 && k < s.house!.floors.length)) return 'Tak vysoko dům nesahá.';
  if (k === s.house!.floors.length - 1) return 'Nad tímhle blokem už žádné patro není, smaž ho celý.';
  const tiles = unitTiles(w, x, y);
  if (inBody(churchBody(w, tiles), x, y) || naveOf(w, tiles)?.some(([i, j]) => i === x && j === y)) return 'Loď kostela musí zůstat celá.';
  if (k === 0 && waysOf(w).at.has(w.tile(x, y))) return 'Tudy vede průjezd na nádvoří.';
  if (k === 0 && s.house!.shore?.length) return 'U zdi je kolo nebo molo, přízemí tu musí zůstat.';
  if (craftOf(w, x, y) === 'vetrny_mlyn') return 'Ve větrném mlýně je soukolí.';
  if (SIDES.every(([dx, dy]) => housesMeet(w, x, y, dx, dy, k) && !(sameUnit(s, w.structureAt(x + dx, y + dy)) && cutAt(w, x + dx, y + dy, k)))) return 'Tenhle blok je uvnitř domu, začni od kraje.';
  return null;
}

/** Proč do zdi dveře nejdou, nebo null. */
export function doorProblem(w: World, x: number, y: number, d: number, k: number): string | null {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (s?.type !== 'house') return 'Dveře se dávají do domu.';
  if (s.ruined) return 'Trosky dveře nemají.';
  if (!SIDES[d] || !(k >= 0 && k < s.house!.floors.length)) return 'Tak vysoko dům nesahá.';
  const [dx, dy] = SIDES[d]!;
  if (cutAt(w, x, y, k)) return 'Tady je lodžie, zeď tu není.';
  if (housesMeet(w, x, y, dx, dy, k)) return 'Tady stojí další část domu nebo soused, zeď je uvnitř.';
  const o = w.isLand(x + dx, y + dy) ? w.structureAt(x + dx, y + dy) : null;
  if (o && !o.ruined && o.type !== 'bridge' && (k === 0 || leanOf(w, unitTiles(w, x, y))?.d === d)) return 'Dveře by vedly do sousední stavby.';
  if (stepOf(w, x, y, x + 0.5 + dx * 0.55, y + 0.5 + dy * 0.55) > unitBase(w, x, y) + k * houseStyle(w, s).floorHeight + 0.3) return 'Zeď je tu pod zemí.';
  return null;
}
/** Ručně umístěné vchody v přízemí, které mají kudy vést. */
function chosenDoors(w: World, tiles: [number, number][]): Door[] {
  const out: Door[] = [];
  for (const [x, y] of tiles) for (const { d, k, kind } of w.structureAt(x, y)!.house!.doors ?? []) if (k === 0 && !noDoor(kind) && !wayThrough(w, x, y, d) && doorProblem(w, x, y, d, 0) === null) out.push({ x, y, d, kind, ...(kind === 'dvirka' ? { back: true } : {}) });
  const order = (e: Door): number => ['dvere', 'vrata', 'dvirka'].indexOf(e.kind!);
  return out.sort((a, b) => order(a) - order(b));
}

/** Vchody zapsané v domě z knihovny, před kterými je volno; když jsou všechny zastavěné, vybere si dům dveře znovu. */
function fixedDoors(w: World, tiles: [number, number][]): Door[] {
  const out: (Door & { main?: true })[] = [];
  for (const [x, y] of tiles) for (const { d, back, main } of w.structureAt(x, y)!.house!.proto?.fixed?.doors ?? []) {
    const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
    if (w.isLand(i, j) && (!w.structureAt(i, j) || bridgeAt(w, x, y, d * 2, 0)) && !wayThrough(w, x, y, d)) out.push({ x, y, d, ...(back ? { back } : {}), ...(main ? { main } : {}) });
  }
  return out.sort((a, b) => Number(b.main ?? false) - Number(a.main ?? false)).map(({ main: _, ...e }) => e);
}

/** Věž: jediný čtverec, který aspoň třemi podlažími a nad všechny sousedy vyčnívá volně do všech stran. */
export function isHouseTower(w: World, x: number, y: number): boolean {
  const h = w.structureAt(x, y)!.house!;
  if (h.proto?.fixed) return h.proto.fixed.spire ?? false;
  const n = h.floors.length;
  return n >= 3 && SIDES.every(([dx, dy]) => !housesMeet(w, x, y, dx, dy, n - 1));
}

/** Kostel (v poušti mešita): podlouhlá zděná loď se stejně vysokými zdmi a k ní aspoň o podlaží vyšší věž. Vrací čtverce lodi. */
export function naveOf(w: World, tiles: [number, number][]): [number, number][] | null {
  const { look, rank } = houseStyle(w, w.structureAt(...tiles[0]!)!);
  // Církevní zástavba má vlastní pravidla, viz churchBody.
  if ((look !== 'castle' && look !== 'desert') || rank === 'church' || rank === 'village') return null;
  const of = (x: number, y: number): string[] => w.structureAt(x, y)!.house!.floors;
  const nave = tiles.filter(([x, y]) => !isHouseTower(w, x, y));
  if (nave.length < 3 || nave.length === tiles.length || tiles.length - nave.length > 2) return null;
  const n = of(...nave[0]!).length;
  const [xs, ys] = [nave.map(([x]) => x), nave.map(([, y]) => y)];
  const [a, b] = [Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1];
  if (n < 2 || a * b !== nave.length || Math.min(a, b) > 2 || Math.max(a, b) < 3) return null;
  if (nave.some(([x, y]) => of(x, y).length !== n || !of(x, y).every((m) => isMasonry(w.rules.houses.materials[m]!)))) return null;
  return tiles.every(([x, y]) => nave.some(([i, j]) => i === x && j === y) || of(x, y).length > n) ? nave : null;
}

/** Loď kostela nebo mešity: obdélník, along 0 = podél osy x. */
export interface Body { x0: number; y0: number; x1: number; y1: number; along: 0 | 1; n: number; /** Kolik bočních lodí má po každé straně. */ aisles: 0 | 1 | 2; stuff: BodyStuff }
/** Z čeho loď je. Jen kámen a cihla nesou klenbu; ze dřeva, hrázdění a hlíny bývají kaple a sahelské mešity. */
export type BodyStuff = 'stone' | 'wood' | 'frame' | 'mud';
export const stuffOf = (m: HouseMaterialRule): BodyStuff => (m.style === 'wood' || m.style === 'frame' || m.style === 'mud' ? m.style : 'stone');
/** Od tolika podlaží je církevní stavba kostel, nižší části jsou klášterní křídla. */
export const CHURCH_FLOORS = 3;
/** Kaple má boční lodě už od dvou podlaží, vyšší dřevo samo neunese. */
const CHAPEL_AISLES = 2;
const CHURCH_WIDE = 7;
/** Největší obdélník stejně vysokých čtverců církevní stavby. Na šířku jeden nebo dva čtverce má jednu loď, od tří tři, od pěti pět.
 * Kaple ze dřeva, hrázdění a vepřovic může být libovolně malá; boční lodě má od dvou podlaží, hliněná mešita je jedna sloupová síň.
 */
export function churchBody(w: World, tiles: [number, number][]): Body | null {
  const first = w.structureAt(...tiles[0]!)!;
  if (first.ruined || houseStyle(w, first).rank !== 'church' || isShed(w, ...tiles[0]!)) return null;
  const of = (x: number, y: number): number => w.structureAt(x, y)!.house!.floors.length;
  const rest = tiles.filter(([x, y]) => !isHouseTower(w, x, y));
  const n = Math.max(0, ...rest.map(([x, y]) => of(x, y)));
  const high = rest.filter(([x, y]) => of(x, y) === n);
  if (high.length === 0) return null;
  // O druhu stavby rozhoduje materiál nejvyššího podlaží lodi, přízemí může být kamenné.
  const stuff = stuffOf(w.rules.houses.materials[w.structureAt(...high[0]!)!.house!.floors[n - 1]!]!);
  const humble = stuff === 'mud' || (stuff !== 'stone' && houseStyle(w, first).look !== 'desert');
  if (!humble && n < CHURCH_FLOORS) return null;
  const flat = humble && (n < CHAPEL_AISLES || houseStyle(w, first).look === 'desert');
  const free = new Set(high.map(([x, y]) => w.tile(x, y)));
  let best: Body | null = null;
  let most = humble ? 0 : 1;
  for (const t of free) {
    const [x0, y0] = [t % w.w, Math.floor(t / w.w)];
    let right = Infinity;
    for (let y1 = y0; free.has(w.tile(x0, y1)); y1++) {
      let x1 = x0;
      while (x1 < right && free.has(w.tile(x1 + 1, y1))) x1++;
      right = Math.min(right, x1);
      for (let x = right; x >= x0; x--) {
        const [a, b] = [x - x0 + 1, y1 - y0 + 1];
        const wide = Math.min(a, b);
        if (a * b <= most || wide > CHURCH_WIDE) continue;
        most = a * b;
        best = { x0, y0, x1: x, y1, along: a >= b ? 0 : 1, n, aisles: flat || wide < 3 ? 0 : wide < 5 ? 1 : 2, stuff: humble ? stuff : 'stone' };
      }
    }
  }
  return best;
}
export const inBody = (b: Body | null, x: number, y: number): boolean => b !== null && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
/** Jak vysoko sahají boční lodě od kraje dovnitř, jako podíl výšky hlavní lodi. */
export const AISLES: Record<0 | 1 | 2, number[]> = { 0: [], 1: [0.62], 2: [0.5, 0.74] };

/** Výška zdi domu na čtverci nad podlahou přízemí; boční lodě kostela jsou nižší. */
function eavesAt(w: World, x: number, y: number, body: Body | null): number {
  const s = w.structureAt(x, y)!;
  const full = houseHeight(w, s);
  if (!inBody(body, x, y)) return full;
  const b = body!;
  return full * (AISLES[b.aisles][b.along === 0 ? Math.min(y - b.y0, b.y1 - y) : Math.min(x - b.x0, b.x1 - x)] ?? 1);
}

/** Východ na ochoz: na které straně čtverce a v jaké výšce. beside = hradba vede podél domu a mezera mezi nimi je vyplněná plošinou. */
export interface Exit { d: number; h: number; beside: boolean }
export const DOOR_H = 0.4;
export function exitsOf(w: World, x: number, y: number, body = churchBody(w, unitTiles(w, x, y))): Exit[] {
  const s = w.structureAt(x, y);
  if (s?.type !== 'house' || s.ruined || !houseStyle(w, s).exits) return [];
  const out: Exit[] = [];
  let base: number | null = null;
  for (const [d, [dx, dy]] of SIDES.entries()) {
    const [i, j] = [x + dx, y + dy];
    const o = w.isLand(i, j) ? w.structureAt(i, j) : null;
    if (!o || o.type === 'house' || o.ruined || w.viaductAt(i, j) || !hasWalk(o)) continue;
    const back = (d * 2 + 4) % 8;
    let h: number;
    const beside = o.type === 'wall' && o.thick > 0 && runsAcross(w, i, j, d * 2);
    if (beside) h = wallTop(w, i, j);
    else if (wallMeetsHouse(w, i, j, back)) h = crest(w, i, j, back, 0.5) + arm(w, i, j, back)!.height;
    else continue;
    base ??= unitBase(w, x, y);
    if (h >= base - 0.02 && h + DOOR_H <= base + eavesAt(w, x, y, body)) out.push({ d, h, beside });
  }
  return out;
}

/** Podlaží, do kterého na straně d vede padací most, nebo −1. */
export function bridgeFloor(w: World, x: number, y: number, d: number, base: number, floorHeight: number): number {
  if (bridgeAt(w, x, y, d * 2, 0)) return 0;
  const e = endToward(w, x, y, d * 2, 1);
  return e ? Math.round((e.h - base) / floorHeight) : -1;
}

/** Hlavní vchod: na volný čtverec, kam je z podlahy nejblíž na zem; u dlouhého domu co nejblíž jeho středu, u kostela v průčelí nebo ve věži před ním. */
export function doorOf(w: World, tiles: [number, number][]): Door | null {
  const first = w.structureAt(...tiles[0]!)!;
  const [chosen] = [...chosenDoors(w, tiles), ...fixedDoors(w, tiles)];
  if (chosen) return chosen;
  const rule = houseStyle(w, first);
  const base = Math.max(...tiles.map(([x, y]) => footOf(w, x, y)));
  const span = w.viaductAt(...tiles[0]!);
  const yards = innerYards(w);
  const ground = townGround(w);
  const body = churchBody(w, tiles);
  const all = body ? tiles.filter(([x, y]) => inBody(body, x, y)) : tiles;
  const [cx, cy] = [all.reduce((n, [x]) => n + x, 0) / all.length, all.reduce((n, [, y]) => n + y, 0) / all.length];
  const front = body && frontOf(w, tiles, body, null);
  let best: { x: number; y: number; d: number } | null = null;
  let least = Infinity;
  for (const [x, y] of tiles) for (const [d, [dx, dy]] of SIDES.entries()) {
    const [i, j] = [x + dx, y + dy];
    if (!w.isLand(i, j) || cutAt(w, x, y, 0) || housesMeet(w, x, y, dx, dy, 0) || noDoor(doorAt(w, x, y, d, 0)) || wayThrough(w, x, y, d)) continue;
    const bridge = bridgeFloor(w, x, y, d, base, rule.floorHeight) === 0;
    if (w.structureAt(i, j) && !bridge) continue;
    const drop = base - stepOf(w, x, y, x + 0.5 + dx * 0.55, y + 0.5 + dy * 0.55);
    // Cesta u zdi si dveře vynutí, když se k ní dá po schodech; ve městě má přednost náměstí a dlážděná ulice.
    const paving = ground[w.tile(i, j)]!;
    const touch = roadTouch(w, i, j, d);
    let inviting = [touch > 0 ? 0.2 : 0, 0.35, 0.6][paving]!;
    if (span) inviting = w.viaductAt(i, j) === span && isMiddle(w.spanRule(span), span, i, j) ? 50 : 0;
    else if (Math.abs(drop) <= 2 * LEVEL_H + 0.01) {
      if (body) inviting = touch > 0 ? 1.5 : inviting;
      else if (paving > 0) inviting = rule.rank === 'village' ? 2.5 : paving === SQUARE ? 3.5 : 3;
      else if (touch > 0) inviting = rule.rank === 'town' ? 2 + 0.1 * touch : 1.5 + touch;
    }
    // Ke spodnímu padacímu mostu vedou dveře vždycky; do dvora až tehdy, když ven není kudy.
    let cost = (bridge ? -100 : Math.abs(drop)) + (yards[w.tile(i, j)] === 1 ? 8 : 0) - inviting + 0.02 * Math.hypot(x - cx, y - cy) + 0.001 * [1, 0, 2, 3][d]!;
    if (body) {
      if (!inBody(body, x, y)) cost += d === front!.d && inBody(body, x - dx, y - dy) ? -4 : 3;
      else if (d % 2 === body.along) cost += d === front!.d || !front!.sure ? (body.along === 0 ? 2 * y === body.y0 + body.y1 : 2 * x === body.x0 + body.x1) ? -5 : -3 : 20;
    }
    if (cost < least) { least = cost; best = { x, y, d }; }
  }
  return best;
}

/** Stojí dům samostatně, tedy nedotýká se cizího? */
export const standsAlone = (w: World, tiles: [number, number][]): boolean => tiles.every(([x, y]) => SIDES.every(([dx, dy]) => !housesMeet(w, x, y, dx, dy, 0) || sameUnit(w.structureAt(x, y)!, w.structureAt(x + dx, y + dy))));

export interface Door { x: number; y: number; d: number; /** Zadní dvířka do dvora. */ back?: boolean; /** Vybral je hráč. */ kind?: DoorKind }
/**
 * Všechny vchody ze země: hlavní a na každé další straně nejvýš jeden tam, kde u domu končí cesta.
 * Do ulice je smí mít jen samostatný dům, do dvora každý; tam jsou to zadní dvířka.
 */
export function doorsOf(w: World, tiles: [number, number][]): Door[] {
  // Kdo si dveře rozmístí sám, má jen ty svoje.
  const chosen = chosenDoors(w, tiles);
  if (chosen.length > 0) return chosen;
  const fixed = fixedDoors(w, tiles);
  if (fixed.length > 0) return fixed;
  const main = doorOf(w, tiles);
  const first = w.structureAt(...tiles[0]!)!;
  const { exits, rank } = houseStyle(w, first);
  if (!main || first.ruined || exits || rank === 'church' || w.viaductAt(...tiles[0]!)) return main ? [main, ...yardDoors(w, tiles, main)] : [];
  const base = unitBase(w, ...tiles[0]!);
  const inner = innerYards(w);
  const alone = standsAlone(w, tiles);
  const out = [main];
  const served = new Set([w.tile(main.x + SIDES[main.d]![0], main.y + SIDES[main.d]![1])]);
  SIDES.forEach(([dx, dy], d) => {
    if (d === main.d) return;
    let best: Door | null = null;
    let most = 1;
    for (const [x, y] of tiles) {
      const [i, j] = [x + dx, y + dy];
      if (!w.isLand(i, j) || cutAt(w, x, y, 0) || w.structureAt(i, j) || served.has(w.tile(i, j)) || !roadAt(w, i, j) || Math.abs(base - w.ground(x + 0.5 + dx * 0.55, y + 0.5 + dy * 0.55)) > 2 * LEVEL_H + 0.01) continue;
      const back = inner[w.tile(i, j)] === 1;
      if (!back && !alone) continue;
      const touch = roadTouch(w, i, j, d);
      // Pěšina, která ve dvoře míří na jiný dům, patří jemu.
      if (back && touch === 2 && roadAims(w, i, j)) continue;
      if (touch > most) { most = touch; best = back ? { x, y, d, back } : { x, y, d }; }
    }
    if (!best) return;
    out.push(best);
    served.add(w.tile((best as Door).x + dx, (best as Door).y + dy));
  });
  return out;
}

/** Z průjezdu vede na nádvoří ještě vchod do hradu, na zdi co nejblíž vedle něj. */
function yardDoors(w: World, tiles: [number, number][], main: Door): Door[] {
  const yards = yardsOf(w).list;
  return waysOf(w).list.flatMap((way) => {
    const last = way.tiles[way.tiles.length - 1]!;
    if (!tiles.some(([x, y]) => x === last[0] && y === last[1])) return [];
    const [ox, oy] = SIDES[(way.out + 2) % 4]!;
    const yard = new Set(yards.find((l) => l.tiles.includes(w.tile(last[0] + ox, last[1] + oy)))?.tiles);
    if (yard.has(w.tile(main.x + SIDES[main.d]![0], main.y + SIDES[main.d]![1]))) return [];
    let best: Door | null = null;
    let least = Infinity;
    for (const [x, y] of tiles) for (const [d, [dx, dy]] of SIDES.entries()) {
      if (!w.isLand(x + dx, y + dy) || !yard.has(w.tile(x + dx, y + dy)) || cutAt(w, x, y, 0) || wayThrough(w, x, y, d) || noDoor(doorAt(w, x, y, d, 0))) continue;
      if (Math.abs(way.base - w.ground(x + 0.5 + dx * 0.55, y + 0.5 + dy * 0.55)) > 2 * LEVEL_H + 0.01) continue;
      const far = Math.hypot(x - last[0], y - last[1]) + 0.001 * d;
      if (far < least) { least = far; best = { x, y, d, back: true }; }
    }
    return best ? [best] : [];
  });
}

/** Strana, kde má kostel průčelí: tam, kde stojí věž nebo vedou dveře, jinak západ či sever. sure = určila ji věž nebo přístavba. */
export function frontOf(w: World, tiles: [number, number][], b: Body, door: { x: number; y: number; d: number } | null): { d: number; sure: boolean } {
  const ends = b.along === 0 ? [2, 0] : [3, 1];
  const score = ends.map((d) => {
    const [dx, dy] = SIDES[d]!;
    const beside = tiles.filter(([x, y]) => !inBody(b, x, y) && inBody(b, x - dx, y - dy));
    if (beside.some(([x, y]) => isHouseTower(w, x, y))) return 3;
    return door && door.d === d && inBody(b, door.x, door.y) ? 2 : beside.length > 0 ? 1 : 0;
  });
  const k = score[1]! > score[0]! ? 1 : 0;
  return { d: ends[k]!, sure: score[k]! > 0 };
}

export interface Passages { /** Čtverce domů, kterými se dá projít, a výška ochozu, ke kterému vedou. */ inside: Map<number, number>; /** Východy: čtverec × 4 + strana. */ out: Set<number>; /** Strana hlavního vchodu. */ door: Map<number, number> }
const doors = new WeakMap<World, { key: string; map: Passages }>();
/** Průchody hradními a církevními domy mezi zemí a ochozem hradeb. */
export function passages(w: World): Passages {
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads}`;
  const old = doors.get(w);
  if (old?.key === key) return old.map;
  const map: Passages = { inside: new Map(), out: new Set(), door: new Map() };
  const seen = new Set<number>();
  w.structures.forEach((s, t) => {
    if (s?.type !== 'house' || s.ruined || seen.has(t) || !houseStyle(w, s).exits) return;
    const tiles = unitTiles(w, t % w.w, Math.floor(t / w.w));
    for (const [x, y] of tiles) seen.add(w.tile(x, y));
    const body = churchBody(w, tiles);
    const found = tiles.map(([x, y]) => exitsOf(w, x, y, body));
    const main = found.flat()[0];
    if (!main) return;
    tiles.forEach(([x, y], i) => {
      const p = w.tile(x, y);
      map.inside.set(p, (found[i]![0] ?? main).h);
      for (const e of found[i]!) map.out.add(p * 4 + e.d);
    });
    const door = doorOf(w, tiles);
    if (door) map.door.set(w.tile(door.x, door.y), door.d);
  });
  doors.set(w, { key, map });
  return map;
}

/** Podlaží domu, jehož podlaha je nejblíž výšce h; přízemí se nepočítá. */
export function floorNear(w: World, x: number, y: number, h: number): number {
  const s = w.structureAt(x, y)!;
  const k = Math.min(s.house!.floors.length - 1, Math.max(1, Math.round((h - unitBase(w, x, y)) / houseStyle(w, s).floorHeight)));
  return unitBase(w, x, y) + k * houseStyle(w, s).floorHeight;
}

/** Kolik podlaží celkem unese to, co už stojí, když nahoru přijde materiál m; a proč ne víc. */
export function floorProblem(rules: Rules, h: HouseTile, m: string): string | null {
  const { styles, materials } = rules.houses;
  const style = styles[h.style]!;
  const next = materials[m]!;
  const n = h.floors.length;
  if (n >= style.maxFloors) return `${style.name} zástavba má nejvýš ${floorsText(style.maxFloors)}.`;
  const top = materials[h.floors[n - 1]!]!;
  if (next.weight > top.weight) return `${next.name}: na lehčí podlaží (${top.name.toLowerCase()}) se nepostaví.`;
  for (const [i, id] of h.floors.entries()) {
    const under = materials[id]!;
    if (n + 1 - i > under.carries) return `${under.name}: unese i se sebou nejvýš ${floorsText(under.carries)}.`;
  }
  return null;
}

export const floorsText = (n: number): string => `${n} podlaží`;

export const floorCost = (rules: Rules, material: string, floors = 1): [string, number][] => Object.entries(rules.houses.materials[material]!.cost).map(([r, n]) => [r, n * floors]);

/** Kolik čtverců má největší vesnický dům, 2 × 3. */
export const HALL = 6;
/** Smí na domě být věžička? Jen na vesnickém o půdorysu 2 × 3. */
export const canTurret = (w: World, tiles: [number, number][]): boolean => tiles.length >= HALL && houseStyle(w, w.structureAt(...tiles[0]!)!).rank === 'village' && !w.viaductAt(...tiles[0]!);
/** Jak dlouhý smí být městský dům v řadě: 1 až 3 čtverce podle jeho čísla, ať ulice není jednotvárná. */
export function rowLength(rule: HouseStyleRule, unit: number): number {
  let h = Math.imul(unit ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return 1 + ((h ^ (h >>> 16)) >>> 0) % rule.tiles;
}

/**
 * Zařadí právě postavený čtverec k sousednímu domu, nebo mu dá nové číslo. Domy, které na sebe nenavážou, zůstanou, jak byly.
 */
export function joinHouse(w: World, x: number, y: number): void {
  const s = w.structureAt(x, y)!;
  const rule = houseStyle(w, s);
  s.house!.unit = 0;
  let mine: [number, number][] = [[x, y]];
  let unit = 0;
  const apart = new Set<number>();
  for (const [dx, dy] of SIDES) {
    const [px, py] = [x + dx, y + dy];
    const o = w.isLand(px, py) ? w.structureAt(px, py) : null;
    if (o?.type !== 'house' || o.house!.style !== s.house!.style || o.ruined !== s.ruined || mine.some(([i, j]) => i === px && j === py)) continue;
    if (o.house!.frozen) { apart.add(o.house!.unit); continue; }
    // Domy z mapy ještě nemají číslo, takže by se nový čtverec mohl započítat dvakrát.
    const all = [...mine, ...unitTiles(w, px, py).filter(([i, j]) => !mine.some(([a, b]) => a === i && b === j))];
    const xs = all.map(([i]) => i);
    const ys = all.map(([, j]) => j);
    const bases = all.map(([i, j]) => footOf(w, i, j));
    const straight = Math.max(...xs) === Math.min(...xs) || Math.max(...ys) === Math.min(...ys);
    const big = s.house!.big === true;
    if (w.viaductAt(x, y) !== w.viaductAt(px, py) || big !== (o.house!.big === true) || o.house!.plaster !== s.house!.plaster || woodLow(w, o) !== woodLow(w, s)) { apart.add(o.house!.unit); continue; }
    // Vesnický dům smí být i statek 2 × 3.
    const farm = rule.rank === 'village' && all.length <= HALL && Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) <= 3 && Math.max(...xs) > Math.min(...xs) && Math.max(...ys) > Math.min(...ys);
    const fits = (big ? all.length <= rule.block : farm || all.length <= (rule.row ? rowLength(rule, o.house!.unit) : rule.tiles) && (!rule.row || ((straight || rule.bends) && mine.length === 1)))
      && Math.max(...bases) - Math.min(...bases) <= rule.spread * LEVEL_H + 1e-9;
    if (!fits) { apart.add(o.house!.unit); continue; }
    unit ||= o.house!.unit;
    mine = all;
  }
  // Nové číslo dostane i dům, který by se jinak omylem spojil se sousedem stejného čísla.
  if (unit === 0 || apart.has(unit)) {
    const used = new Set(w.structures.map((o) => o?.house?.unit));
    unit = w.tile(x, y) + 1;
    while (used.has(unit)) unit += w.w * w.h;
  }
  // Vzhled si nový čtverec převezme od domu, ke kterému patří.
  const kin = mine.map(([i, j]) => w.structureAt(i, j)!).find((o) => o !== s)?.house;
  if (kin) { if (kin.craft === undefined) delete s.house!.craft; else s.house!.craft = kin.craft; }
  if (kin) { if (kin.eaves === undefined) delete s.house!.eaves; else s.house!.eaves = kin.eaves; }
  if (kin) { if (kin.roofing === undefined) delete s.house!.roofing; else s.house!.roofing = kin.roofing; }
  if (kin) { if (kin.details === undefined) delete s.house!.details; else s.house!.details = structuredClone(kin.details); }
  if (kin?.proto) s.house!.proto = { unit: kin.proto.unit, x, y, turn: 0 }; else if (kin) delete s.house!.proto;
  if (kin) for (const f of HOUSE_FLAGS) if (kin[f] === undefined) delete s.house![f]; else s.house![f] = kin[f];
  for (const [i, j] of mine) w.structureAt(i, j)!.house!.unit = unit;
}
