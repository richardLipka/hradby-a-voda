import type { Army, Fighter, Order } from '../sim/army/army';
import { FLAME, has, HOLD_FIRE, LINE, STAY } from '../sim/army/field';
import { type Shape, SHAPES, SQUAD } from '../sim/army/squads';
import type { CombatRules, SideRule, UnitRule } from '../sim/rules';
import { RANGE_COLORS } from '../render/rangeRings';
import { unitPicture } from '../units/models';
import { type Zeal, MOODS, ZEAL } from '../sim/army/troops';
import { check, command, pair, range, segments } from './fields';
import { el } from './dom';
import { tip } from './menu';
import { flagPicture, pics, picture } from './pictures';
import type { ToolSettings } from './tools';
import { say, statBars, versusBars, versusNote } from './unitStats';
import { mates } from './unitClick';

/** Kolik postav: 1 postava, 3 postavy, 7 postav. */
export const people = (n: number): string => `${n} ${n === 1 ? 'postava' : n < 5 ? 'postavy' : 'postav'}`;

export interface UnitPanel<U extends Fighter> {
  units: Record<string, UnitRule>;
  s: ToolSettings;
  army: Army<U>;
  /** Všichni na mapě; where říká, kde v domě kdo je. */
  all: { u: U; home: boolean; where: string | null }[];
  sides: readonly SideRule[];
  combat: CombatRules;
  /** Otevře editor vlastností. */
  edit(kind: string, rank: number, side: number): void;
  /** Jména surovin do ceny výstroje. */
  goods: Record<string, { name: string }>;
  order(ids: number[], o: Order): void;
  /** Převede postavy k jiné straně. */
  turn(ids: number[], side: number): void;
  chosen: ReadonlySet<number>;
  pick(ids: number[]): void;
  /** Kdo stojí na stejném čtverci. */
  beside(id: number): number[];
  leave(ids: number[]): void;
  dismiss(ids: number[]): void;
  again(): void;
}
/** Které skládačky panelu má hráč otevřené. */
const opened = new Set<string>();
const fold = (name: string, ...parts: HTMLElement[]): HTMLElement => { const e = el('details', { open: opened.has(name) }, el('summary', {}, name), ...parts); e.ontoggle = () => { if (e.open) opened.add(name); else opened.delete(name); }; return e; };

/** Kolik je koho: „lučištník 9×, dělník 1×“. */
const tally = (kinds: [string, UnitRule][], us: readonly Fighter[]): string => kinds.flatMap(([id, u]) => { const n = us.filter((a) => a.kind === id).length; return n > 0 ? [`${u.name.toLowerCase()} ${n}×`] : []; }).join(', ');

/** Ukazatele druhu na dané úrovni a cesta do editoru. */
const figures = <U extends Fighter>(o: UnitPanel<U>, kind: string, rank: number, next: boolean): HTMLElement[] => [
  statBars(o.units, o.combat, kind, rank, next),
  ...(o.units[kind]!.engine || o.units[kind]!.ship ? [] : [fold('Útok proti typům', versusBars(o.units, o.combat, kind, rank), versusNote())]),
];
/** Značky nad postavami a editor; stejné v obou režimech panelu. */
const settings = <U extends Fighter>(o: UnitPanel<U>, kind: string, rank: number, side: number): HTMLElement[] => [
  check('Úrovně a životy vidět u všech', o.s.unitMarks, (on) => { o.s.unitMarks = on; o.again(); }),
  command('Upravit vlastnosti jednotek…', () => o.edit(kind, rank, side), 'Rychlost, životy, útok proti typům a co přidají úrovně'),
];

/** Panel postav; stejný na rovné mapě i na křivé síti. */
export function unitPanel<U extends Fighter>(o: UnitPanel<U>): HTMLElement[] {
  const { s, all, units, army } = o;
  const kinds = Object.entries(units);
  if (!units[s.unitKind]) s.unitKind = kinds[0]![0];
  const mode = segments('Co udělá klik', s.unitMode, pics<ToolSettings['unitMode']>('postavy', [['lead', 'Vést'], ['place', 'Rozmístit']]), (v) => { s.unitMode = v; o.again(); });
  const flags = o.sides.map((a, i): [number, string, string] => [i, a.name, flagPicture(a)]);
  if (!o.sides[s.unitSide]) s.unitSide = 0;
  if (s.unitMode === 'place') {
    const { ranks, about } = units[s.unitKind]!;
    s.unitRank = Math.min(Math.max(1, s.unitRank), ranks?.length ?? 1);
    const rank = ranks?.[s.unitRank - 1];
    return [mode,
      segments('Strana', s.unitSide, flags, (v) => { s.unitSide = v; o.again(); }),
      segments('Koho', s.unitKind, kinds.map(([id, u]) => [id, u.name, unitPicture(id)] as const), (v) => { s.unitKind = v; o.again(); }, 3),
      el('p', {}, about),
      ...(ranks && rank ? [segments('Úroveň', s.unitRank, ranks.map((_, i) => [i + 1, String(i + 1)] as const), (v) => { s.unitRank = v; o.again(); }), el('p', {}, `${rank.name}: ${rank.gear}.`)] : []),
      ...figures(o, s.unitKind, s.unitRank, false),
      ...(ranks ? [check(`Postavit celý oddíl (${SQUAD})`, s.unitSquad, (on) => { s.unitSquad = on; o.again(); })] : []),
      ...(units[s.unitKind]!.engine ? [check(`Postavit i s obsluhou (${units[s.unitKind]!.engine!.crew[1]} šermířů)`, s.unitSquad, (on) => { s.unitSquad = on; o.again(); })] : []),
      ...settings(o, s.unitKind, s.unitRank, s.unitSide),
      ...(all.length > 0 ? [el('p', {}, `Na mapě: ${tally(kinds, all.map((a) => a.u))}.`)] : []),
      ...(units[s.unitKind]!.ship ? [tip('Klikni na dost hlubokou a širokou vodu. U mola nebo u břehu se loď sama uváže.')] : units[s.unitKind]!.engine ? [tip('Klikni na volnou zem. Stroj zabere celý čtverec a bez obsluhy se nehne; kdo stojí poblíž, přijde k němu sám, jakmile dostane rozkaz.')] : units[s.unitKind]!.mounted ? [tip('Klikni na zem nebo na most. Jezdci se na čtverec vejdou čtyři; na hradby, na střechy a do domů nesmějí.')] : [
      tip('Klikni na zem, na plochou střechu, na ochoz nebo na věž. Na čtverec se jich vejde až devět, na úzký ochoz tři.'),
      tip('Klikni na balkon, lodžii, arkádu nebo podloubí a postava tam zůstane stát.')])];
  }
  const mine = all.filter((a) => o.chosen.has(a.u.id));
  if (mine.length === 0) return [mode, el('p', {}, 'Na mapě zatím nikdo není. Přepni na Rozmístit a postav první postavu.')];
  const [first] = mine;
  const ids = mine.map((a) => a.u.id);
  const men = mine.map((a) => a.u);
  const side = army.side(first!.u);
  // Předchozí a Další přeskakují po oddílech, ne po lidech.
  const heads = all.filter((a) => army.mates(a.u.id)[0] === a.u.id);
  const own = mates(army, first!.u.id);
  const at = heads.findIndex((a) => own.includes(a.u.id));
  const go = (n: number): void => o.pick(mates(army, heads[(at + n + heads.length) % heads.length]!.u.id));
  const near = o.beside(first!.u.id).filter((id) => army.side(all.find((a) => a.u.id === id)!.u) === side);
  const squad = army.squadOf(first!.u.id);
  const whole = squad !== undefined && squad.members.length === ids.length && ids.every((id) => squad.members.includes(id));
  const troop = army.wholeTroop(ids);
  const single = mine.length === 1;
  const present = flags.filter(([i]) => all.some((a) => army.side(a.u) === i));
  const give = (what: Order): void => { o.order(ids, what); o.again(); };
  const kind = units[first!.u.kind]!;
  return [mode,
    ...(present.length > 1 ? [segments('Vedu stranu', side, present, (v) => { if (v !== side) o.pick(mates(army, all.find((a) => army.side(a.u) === v)!.u.id)); })] : []),
    el('strong', {}, single ? `Poslouchá ${kind.name.toLowerCase()} ${all.indexOf(first!) + 1} z ${all.length}` : `Poslouchá ${troop ? `${troop.id}. pluk` : whole ? 'oddíl' : people(mine.length)}: ${tally(kinds, men)}`),
    el('p', {}, `Životy: ${Math.ceil(men.reduce((n, u) => n + army.hp(u), 0))} z ${men.reduce((n, u) => n + army.maxHp(u), 0)}`),
    ...careText(army, men),
    ...(single && first!.home ? [el('p', {}, `Je v domě${first!.where ? ` ${first!.where}` : ''}.`)] : []),
    ...(heads.length > 1 ? [pair(command('Předchozí', () => go(-1)), command('Další', () => go(1)))] : []),
    ...(single && squad ? [command(`Vybrat celý oddíl (${squad.members.length})`, () => o.pick([...squad.members]))] : near.length > mine.length ? [command(`Vybrat celou skupinu (${near.length})`, () => o.pick(near))] : []),
    ...(troop ? [
      ...(troop.shape === 'rada' ? [segments('Kolik řad má obrana', troop.depth, [[1, '1'], [2, '2'], [3, '3'], [4, '4']], (depth) => give({ do: 'depth', depth }))] : []),
      ...zealFields(troop.zeal, men.some((u) => army.shoots(u)), give),
      command('Rozpustit pluk', () => give({ do: 'dismantle' }), 'Oddíly uvnitř zůstanou'),
      tip('Formace a povely jsou v liště dole. Střelci se staví vždycky za kopiníky a pěchotu, jízda v řadě na křídla.'),
    ] : []),
    ...engineFields(o, men, give),
    ...shipFields(o, men, give),
    ...choreFields(o, men),
    ...squadFields(o, men, ids, whole, troop !== null, give),
    ...rangeFields(o, men),
    ...(men.every((u) => army.ship(u)) ? [] : [check('Opatrně: šetřit pole a držet se cest', men.every((u) => army.careful(u)), (on) => give({ do: 'careful', on }))]),
    ...(men.some((u) => army.fights(u)) || men.every((u) => army.engine(u) || army.ship(u)) ? [] : [command('Úprk', () => give({ do: 'flee' }), 'Utečou od nepřítele, jak nejrychleji dovedou')]),
    ...rankFields(o, men, give),
    // U smíšené skupiny by jedny ukazatele platily jen pro někoho.
    ...(men.every((u) => u.kind === first!.u.kind && army.rank(u) === army.rank(first!.u)) ? [...figures(o, first!.u.kind, army.rank(first!.u), true), ...(kind.ranks?.[army.rank(first!.u)] ? [el('p', {}, `Zelené přidá úroveň ${army.rank(first!.u) + 1}: ${kind.ranks[army.rank(first!.u)]!.gear}.`)] : [])] : []),
    ...settings(o, first!.u.kind, army.rank(first!.u), side),
    ...(mine.some((a) => a.home) ? [command('Vyjít z domu', () => o.leave(ids))] : []),
    fold('Převést k jiné straně', segments('', men.every((u) => army.side(u) === side) ? side : -1, flags, (v) => o.turn(ids, v))),
    command(single ? 'Propustit' : 'Propustit všechny vybrané', () => o.dismiss(ids)),
    tip(men.every((u) => army.ship(u)) ? SHIP_TIP : men.every((u) => army.aboard(u)) ? 'Klikni na břeh nebo na molo a vystoupí, klik na vodu pošle celou loď.' : men.some((u) => army.engine(u)) ? ENGINE_TIP : men.some((u) => army.fights(u)) ? `Klikni, kam mají jít. Tažením myši určíš, kam se postaví čelem. Klik na soupeře znamená útok${men.every((u) => army.mounted(u)) ? '; čím delší rozjezd, tím silnější náraz.' : ', klik na dům pošle oddíl dovnitř.'}` : 'Klikni na místo, na strom, na skálu nebo na dům. Na plochou střechu a na ochoz vyjdou po schodech, na balkoně nebo v arkádě zůstanou stát.'),
    tip('Klik na postavu vybere celý její pluk nebo oddíl, další klik menší část. Dvojklik vybere všechny na čtverci, trojklik všechny stejné na obrazovce. Shift a klik přidá další, Shift a tažení vybere všechny v obdélníku.')];
}

const SHIP_TIP = 'Klikni na vodu, kam má loď plout, nebo na molo či břeh, kde má přirazit. Nízký most a zavřená vodní brána ji nepustí.';
const ENGINE_TIP = 'Klikni, kam mají stroj odtlačit. Klik na hradbu, věž, bránu nebo dům: beranidlo přijede a buší, trebuchet je rozstřílí, obléhací věž se k hradbě přistaví a vojáci po ní vyběhnou nahoru.';
/** Míra agrese pluku: hotové nálady a pod nimi přesné vzdálenosti. */
function zealFields(z: Zeal, archers: boolean, give: (o: Order) => void): HTMLElement[] {
  type Mood = keyof typeof MOODS;
  const moods = Object.entries(MOODS) as [Mood, (typeof MOODS)[Mood]][];
  const now = moods.find(([, [, , m]]) => m.reach === z.reach && m.stray === z.stray);
  const tiles = (v: number): string => `${String(v).replace('.', ',')} ${v === 1 ? 'čtverec' : v % 1 !== 0 ? 'čtverce' : v > 1 && v < 5 ? 'čtverce' : 'čtverců'}`;
  const slider = (name: string, key: keyof Zeal, text: (v: number) => string): HTMLElement => {
    let v = z[key];
    const e = range((n) => `${name}: ${text(n)}`, v, 0, ZEAL[key], 0.5, (n) => { v = n; });
    e.querySelector('input')!.addEventListener('change', (i) => { (i.target as HTMLElement).blur(); give({ do: 'zeal', [key]: v }); });
    return e;
  };
  return [
    segments('Míra agrese', now?.[0] ?? null, moods.map(([id, [name]]) => [id as Mood | null, name, picture(`nalada.${id}`)!] as const), (id) => give({ do: 'zeal', ...MOODS[id!][2] }), 2),
    el('p', {}, now ? now[1][1] : 'Vlastní nastavení.'),
    slider('Útočí do vzdálenosti', 'reach', (v) => (v === 0 ? 'jen na dosah' : tiles(v))),
    slider('Od svého místa nejvýš', 'stray', (v) => (v >= ZEAL.stray ? 'bez omezení' : v === 0 ? 'ani krok' : tiles(v))),
    ...(archers ? [slider('Střelci střílejí na', 'fire', (v) => (v === 0 ? 'celý dostřel' : tiles(v)))] : []),
  ];
}
/** Co mají vybraní na práci. */
function choreFields<U extends Fighter>(o: UnitPanel<U>, men: U[]): HTMLElement[] {
  const on = men.flatMap((u) => o.army.soldier(u).chore ?? []);
  const [douse, full] = [on.filter((c) => c.do === 'douse').length, on.filter((c) => c.full).length];
  return [
    ...(douse > 0 ? [el('p', {}, el('strong', {}, 'Hasí požár. '), `S plným kbelíkem ${full} z ${douse}. Jeden kbelík uhasí čtverec asi napůl jistě, slámu a rákos hůř než zdi.`)] : []),
    ...(on.length > douse ? [el('p', {}, el('strong', {}, 'Drancují pole, '), 'dokud na něm něco zbývá.')] : []),
    ...(o.s.unitPlunder ? [el('p', {}, 'Klikni na pole s úrodou, které mají vydrancovat.')] : []),
  ];
}
/** Přepínač obrysů dostřelu a co která barva znamená. */
function rangeFields<U extends Fighter>(o: UnitPanel<U>, men: U[]): HTMLElement[] {
  const guns = men.flatMap((u) => o.army.reach(u) ?? []);
  if (guns.length === 0) return [];
  const span = (of: (g: (typeof guns)[number]) => number): string => { const l = guns.map(of); const [a, b] = [Math.min(...l), Math.max(...l)]; return say(a) === say(b) ? say(a) : `${say(a)} až ${say(b)}`; };
  const row = (zone: keyof typeof RANGE_COLORS, text: string): HTMLElement => { const dot = el('b', {}, '● '); dot.style.color = RANGE_COLORS[zone]; return el('div', {}, dot, text); };
  return [
    check('Ukázat dostřel na mapě', o.s.unitRange, (on) => { o.s.unitRange = on; o.again(); }),
    ...(o.s.unitRange || o.s.unitSpot ? [el('div', {}, row('least', `blíž než ${span((g) => g.least ?? 0)} nestřílí`), row('aimed', `do ${span((g) => g.range)} se dobře míří`), row('far', `do ${span((g) => g.far ?? g.range)} doletí, ale často mine`)), el('p', {}, 'Ve čtvercích na rovině. Z výšky se dostřelí dál, do kopce blíž.')] : []),
  ];
}
/** Obsluha stroje, co právě dělá a povely. */
/** Kdo z vybraných se léčí, kdo teprve odpočívá a koho pálí oheň. */
function careText<U extends Fighter>(army: Army<U>, men: readonly U[]): HTMLElement[] {
  const rests = men.flatMap((u) => army.care.state(u) ?? []);
  const burning = men.filter((u) => army.care.burns(u)).length;
  const healing = rests.filter((r) => r.left === 0);
  const where = { home: 'v domě', tent: 've stanu', healer: 'u léčitele' };
  const [one] = rests;
  return [
    ...(burning > 0 ? [el('p', {}, el('strong', {}, 'Hoří kolem nich! '), men.length === 1 ? 'Ztrácí životy.' : `Životy ztrácí ${burning}.`)] : []),
    ...(rests.length === 0 ? [] : [el('p', {}, men.length > 1 ? `Léčí se ${healing.length}, odpočívá ${rests.length - healing.length}.`
      : one!.left === 0 ? `Léčí se ${where[one!.where]}.` : `Odpočívá ${where[one!.where]}, za ${Math.ceil(one!.left)} s se začne léčit.`)]),
  ];
}
function engineFields<U extends Fighter>(o: UnitPanel<U>, men: U[], give: (o: Order) => void): HTMLElement[] {
  const { army, s } = o;
  const engines = men.filter((u) => army.engine(u));
  if (engines.length === 0) return [];
  const all = engines.map((u) => army.siege.state(u)!);
  const sum = (key: 'crew' | 'ready' | 'need' | 'full'): number => all.reduce((n, e) => n + e[key], 0);
  const [one] = all;
  const short = all.some((e) => e.ready < e.need);
  const fires = engines.filter((u) => o.units[u.kind]!.engine!.loads);
  const loads = fires.length === engines.length && fires.every((u) => u.kind === fires[0]!.kind) ? o.units[fires[0]!.kind]!.engine!.loads! : null;
  const load = all.every((e) => e.load === one!.load) ? one!.load : null;
  const guns = all.filter((e) => e.loaded !== null);
  const ready = guns.filter((e) => e.loaded === 1).length;
  return [
    el('p', {}, `Obsluha u stroje: ${sum('ready')} z ${sum('full')}${sum('crew') > sum('ready') ? `, ${sum('crew') - sum('ready')} na cestě` : ''}.${short ? ` Nejméně ${all.length > 1 ? 'celkem ' : ''}${sum('need')}, jinak se nehne.` : ''}`),
    ...(all.some((e) => e.fire > 0) ? [el('p', {}, el('strong', {}, 'Hoří! '), all.some((e) => e.fire > 0 && e.ready === 0) ? 'U stroje nikdo není, zavolej obsluhu, ať ho uhasí.' : 'Obsluha hasí, zatím nenabíjí ani netlačí.')] : []),
    ...(guns.length === 0 ? [] : [el('p', {}, guns.length > 1 ? `Nabito: ${ready} z ${guns.length}.` : one!.loaded === 1 ? 'Nabito, vystřelí i jediný člověk.' : `Nabíjí se: ${Math.round(one!.loaded! * 100)} %.${one!.ready < one!.full ? ` Čeká na plnou obsluhu, chybí ${one!.full - one!.ready}.` : ''}`)]),
    ...(loads ? [segments('Čím střílí', load, Object.entries(loads).map(([id, l]) => [id as string | null, l.name, picture(`naboj.${id}`)!] as const), (id) => give({ do: 'load', load: id! }), 3), ...(load ? [el('p', {}, `${loads[load]!.about} Výměna střely znamená nabít znovu.`)] : [])] : []),
    ...(all.length === 1 && one!.aim ? [el('p', {}, `Cíl: ${one!.aim}${one!.left === null ? '' : `, zbývá ${Math.ceil(one!.left * 100)} %`}.`)] : []),
    ...(all.length === 1 && one!.docked ? [el('p', {}, 'Přistavená u hradby, nahoru po ní vyjdou jen vlastní vojáci.')] : []),
    pair(command('Zavolat obsluhu', () => give({ do: 'crew', on: true }), 'Přijdou nejbližší volní pěší vojáci', sum('crew') >= sum('full')), command('Propustit obsluhu', () => give({ do: 'crew', on: false }), 'Vojáci zůstanou stát vedle stroje', sum('crew') === 0)),
    ...(s.unitSpot ? [el('p', {}, AIM_TIP)] : []),
  ];
}
/** Náklad lodi, co právě dělá, nalodění a vylodění. */
function shipFields<U extends Fighter>(o: UnitPanel<U>, men: U[], give: (o: Order) => void): HTMLElement[] {
  const { army } = o;
  const ships = men.filter((u) => army.ship(u));
  const deck = men.filter((u) => army.aboard(u));
  const coming = men.filter((u) => army.soldier(u).boards !== undefined);
  if (ships.length === 0) return [
    ...(deck.length > 0 ? [el('p', {}, `Na palubě: ${deck.length} z ${men.length}. Střelci z ní mohou střílet.`), pair(command('Vylodit', () => give({ do: 'unload' }), 'Vystoupí na nejbližší molo nebo břeh, když u něj loď stojí'), command('Vybrat loď', () => o.pick([...new Set(deck.map((u) => army.soldier(u).aboard!))])))] : []),
    ...(coming.length > 0 ? [el('p', {}, `Jde se nalodit: ${coming.length}.`)] : []),
    ...(deck.length === 0 && coming.length === 0 && o.all.some((a) => army.ship(a.u) && army.side(a.u) === army.side(men[0]!)) && men.every((u) => !army.engine(u)) ? [tip('Klik na vlastní loď je pošle na palubu. Loď musí stát u mola nebo u břehu, jinak si k nim dojede.')] : []),
  ];
  const all = ships.map((u) => army.fleet.state(u)!);
  const sum = (key: 'aboard' | 'coming' | 'cargo' | 'full'): number => all.reduce((n, e) => n + e[key], 0);
  const [one] = all;
  const doing = { pluje: 'Pluje.', kotvi: 'Stojí na vodě.', uvazana: one!.pier ? 'Je uvázaná u mola.' : 'Je uvázaná u břehu.', uvazla: 'Uvázla na mělčině, počkej na vyšší vodu.' };
  return [
    el('p', {}, `Na palubě: ${sum('aboard')}${sum('coming') > 0 ? ` a ${sum('coming')} na cestě` : ''}. Zabráno ${sum('cargo')} z ${sum('full')} míst.${ships.length === 1 ? ` ${doing[one!.doing]}` : ''}`),
    ...(all.some((e) => e.fire > 0) ? [el('p', {}, el('strong', {}, 'Hoří! '), all.some((e) => e.fire > 0 && e.aboard === 0) ? 'Na palubě není nikdo, kdo by hasil. Námořníci sami oheň nezvládnou.' : 'Vojáci na palubě hasí.')] : []),
    pair(command('Vylodit všechny', () => give({ do: 'unload' }), 'Loď dojede k nejbližšímu molu nebo břehu a vojáci vystoupí', sum('aboard') === 0), command('Vybrat posádku', () => o.pick(ships.flatMap((u) => army.fleet.riders(u.id))), 'Vybere vojáky na palubě i ty, kdo se naloďují', sum('aboard') + sum('coming') === 0)),
  ];
}
const AIM_TIP = 'Klikni na čtverec, na který mají střílet.';

/** Sestavení oddílu, tvar a rozkazy. */
function squadFields<U extends Fighter>(o: UnitPanel<U>, men: U[], ids: number[], whole: boolean, troop: boolean, give: (o: Order) => void): HTMLElement[] {
  const { army, s } = o;
  const soldiers = men.filter((u) => army.fights(u));
  if (soldiers.length === 0) return [];
  const rule = (u: U): UnitRule => o.units[u.kind]!;
  const spears = soldiers.filter((u) => rule(u).brace);
  const bows = soldiers.filter((u) => army.torches(u));
  const why = whole ? null : army.whyNot(ids);
  const squad = army.squadOf(ids[0]!);
  const every = (bit: number, us = soldiers): boolean => us.every((u) => has(army.soldier(u), bit));
  return [
    ...(troop ? [] : whole ? [
      segments('Tvar oddílu', squad!.shape, pics<Shape>('tvar', Object.entries(SHAPES) as [Shape, string][]), (shape) => give({ do: 'shape', shape })),
      pair(command('Rozdělit oddíl', () => { give({ do: 'split' }); o.pick([...(army.squadOf(ids[0]!)?.members ?? [ids[0]!])]); }, 'Půlka se oddělí do nového oddílu', ids.length < 4), command('Rozpustit oddíl', () => give({ do: 'disband' }))),
    ] : men.length > SQUAD ? [el('p', {}, `Oddíl má nejvýš ${SQUAD} lidí. Víc jich spojí pluk, tlačítko je v liště dole.`)] : men.length > 1 ? [command(`Sestavit oddíl (${men.length})`, () => give({ do: 'form' }), why ?? 'Oddíl chodí a bojuje společně', why !== null), ...(why ? [el('p', {}, why)] : [])] : []),
    ...(spears.length > 0 ? [check('Postavit řadu kopí', every(LINE, spears), (on) => give({ do: 'line', on })), ...(every(LINE, spears) ? [el('p', {}, army.wholeTroop(ids)?.shape === 'kruh' ? 'V kruhu míří kopí na všechny strany; za pochodu je zvednou.' : 'Řada chrání jen zepředu. Tažením myši ji otočíš proti soupeři; za pochodu kopí zvednou.')] : [])] : []),
    check(soldiers.every((u) => army.shoots(u)) ? 'Střílet samostatně' : 'Útočit samostatně', !every(HOLD_FIRE), (free) => give({ do: 'fire', free })),
    check('Držet místo', every(STAY), (on) => give({ do: 'stay', on })),
    ...(bows.length > 0 ? [check('Zápalné šípy', every(FLAME, bows), (on) => give({ do: 'flame', on })), ...(every(FLAME, bows) ? [el('p', {}, 'Zapalují trávu, stavby i stroje. Letí o něco blíž a déle se chystají, jen hejtman to umí bez ztráty.')] : [])] : []),
    pair(...[
      ...(soldiers.some((u) => army.skilled(u, 'salva')) ? [command('Salva', () => give({ do: 'salvo' }), 'Na povel vystřelí celý oddíl naráz')] : [])]),
    ...(s.unitSpot && !men.some((u) => army.engine(u)) ? [el('p', {}, AIM_TIP)] : soldiers.some((u) => army.soldier(u).retreat) ? [el('p', {}, 'Stahují se od nepřítele. Klikni na mapu, když jim chceš určit kam.')] : s.unitCharge ? [el('p', {}, 'Klikni na soupeře nebo na místo, kam mají jezdci najet.')] : []),
  ];
}
/** Úroveň, zkušenosti, schopnosti a povýšení. */
function rankFields<U extends Fighter>(o: UnitPanel<U>, men: U[], give: (o: Order) => void): HTMLElement[] {
  const { army, s, units, goods } = o;
  const ranked = men.filter((u) => army.rankRule(u));
  const [u] = ranked;
  if (!u) return [];
  const out: HTMLElement[] = [];
  const levels = ranked.map((m) => army.rank(m));
  const ready = ranked.filter((m) => army.ready(m));
  if (ranked.length === 1) {
    const rule = army.rankRule(u)!;
    const next = units[u.kind]!.ranks![army.rank(u)];
    out.push(el('p', {}, `${rule.name}, úroveň ${army.rank(u)} z ${units[u.kind]!.ranks!.length}: ${rule.gear}.`),
      el('p', {}, next ? `Zkušenosti: ${Math.floor(army.soldier(u).xp)} z ${next.xp}` : `Zkušenosti: ${Math.floor(army.soldier(u).xp)}`));
  } else out.push(el('p', {}, `Úroveň ${Math.min(...levels) === Math.max(...levels) ? levels[0] : `${Math.min(...levels)} až ${Math.max(...levels)}`}${ready.length > 0 ? `, povýšit může ${ready.length}` : ''}.`));
  const skills = [...new Map(ranked.flatMap((m) => units[m.kind]!.ranks!.slice(0, army.rank(m)).flatMap((r) => (r.skill ? [units[m.kind]!.skills![r.skill]!] : []))).map((k) => [k[0], k])).values()];
  if (skills.length > 0) out.push(fold(`Schopnosti (${skills.length + (levels.some((l) => l >= 5) ? 1 : 0)})`, ...skills.map((k) => el('p', {}, el('strong', {}, k[0]), ` ${k[1]}`)), ...(levels.some((l) => l >= 5) ? [el('p', {}, el('strong', {}, 'Velení'), ' Oddíl kolem hejtmana střílí přesněji a bije se tvrději.')] : [])));
  if (ready.length > 0) {
    // Cena se ukáže za všechny, kdo povýšit smějí.
    const able = ready.filter((m) => army.whyNoRank(m, s.free) === null);
    const cost: Record<string, number> = {};
    if (!s.free) for (const m of able.length > 0 ? able : ready) for (const [k, n] of Object.entries(army.rankCost(m))) cost[k] = (cost[k] ?? 0) + n;
    const price = Object.entries(cost).map(([k, n]) => `${goods[k]?.name.toLowerCase() ?? k} ${n}`).join(', ');
    const why = able.length > 0 ? null : army.whyNoRank(ready[0]!, s.free);
    out.push(command(`Povýšit${ready.length > 1 ? ` (${able.length || ready.length})` : ''}${price ? `: ${price}` : ''}`, () => give({ do: 'promote', free: s.free }), why ?? '', why !== null), ...(why ? [el('p', {}, why)] : []));
  }
  return out;
}
