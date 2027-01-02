import { pics } from './pictures';
import { cubic, METERS, survey } from '../render/survey';
import type { Thing } from '../render/things';
import { CENTER, clutterProblem, isWicket, SLOTS } from '../sim/clutter';
import { LEVEL_H, MAX_LEVEL } from '../sim/constants';
import { buildingAt } from '../sim/army/places';
import { holdText, soldierText } from '../sim/army/holders';
import { NO_CRAFT } from '../sim/crafts';
import { canEaves, housePlan } from '../sim/housePlan';
import { canTurret, type Eaves, EAVES, isCityTower, towerRise, NO_PLASTER, SIDES, unitTiles } from '../sim/houses';
import { canQuay, isQuay, NO_QUAY } from '../sim/quays';
import { type DetailWish, detailsOf, pickDetails } from '../sim/details';
import { hasForestShape, type Roofing, ROOFINGS } from '../sim/rules';
import { homeAt, peopleIn, SPOTS, spotOf } from '../sim/homes';
import { INNER_AUTO } from '../sim/innerWalk';
import { CROWNS, WALKS } from './tools';
import { type Merlon, MERLONS, startLevel, hasMerlons, merlonOf, canCrenel, canGallery, canLoops, HEIGHTS, THICKNESS, WALL_HEIGHTS, costOf } from '../sim/walls';
import type { Command, World } from '../sim/world';
import { repairCost, type RuinLevel, ruinLevels, ruinOf, RUINS, tallest } from '../sim/ruins';
import { el } from './dom';
import { keepPanel } from './library';
import { check, chips, range, segments, select, command } from './fields';
import { StructureMenu } from './structureMenu';

/** Panel vybrané věci: co to je a co na ní jde změnit. */
export interface SelectionOptions {
  world: World;
  thing: Thing;
  yaw: number;
  /** Platí změna pro celý úsek hradby nebo celé nábřeží? */
  whole: boolean;
  setWhole: (v: boolean) => void;
  icons: (resource: string) => string;
  free: () => boolean;
  /** Provede změnu a panel nechá být; hodí se k posuvníkům. */
  command: (c: Command) => void;
  /** Překreslí panel, případně vybere jinou věc. */
  again: (next?: Thing) => void;
  toggleGate: (tile: number) => void;
  send: (x: number, y: number) => void;
  /** Od téhle chvíle poslouchá příkazy tahle postava. */
  pickUnit: (id: number) => void;
  /** Vlastní část o lidech v domě a držiteli budovy (null = držet se nedá); bez nich se spočítají ze světa. */
  people?: HTMLElement[];
  hold?: string | null;
  toast: (text: string) => void;
}

const num = (v: number, n = 1): string => v.toLocaleString('cs-CZ', { maximumFractionDigits: n });
const rows = (list: [string, string][]): HTMLElement => el('dl', {}, ...list.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
const button = (name: string, run: () => void, title = ''): HTMLElement => command(name, run, title);

/** Souvislé čtverce od t dál, které splní podmínku. */
function flood(w: World, t: number, same: (n: number) => boolean): number[] {
  const seen = new Set([t]);
  for (const n of seen) for (const [dx, dy] of SIDES) {
    const [x, y] = [(n % w.w) + dx, Math.floor(n / w.w) + dy];
    if (w.isLand(x, y) && same(w.tile(x, y))) seen.add(w.tile(x, y));
  }
  return [...seen];
}

/** Příkaz, kterým vybraná věc zmizí; null, když mazat není co. */
export function removal(w: World, t: Thing): Command | null {
  switch (t.type) {
    case 'structure': return { type: 'erase', tiles: [w.tile(t.x, t.y)], whole: true };
    case 'span': return { type: 'erase', tiles: [w.tile(t.x, t.y)] };
    case 'rock': return { type: 'rock', tile: w.tile(t.x, t.y), amount: 0 };
    case 'field': return { type: 'field', tiles: [w.tile(t.x, t.y)], crop: null };
    case 'clutter': return { type: 'clutter', tile: Math.floor(t.key / SLOTS), slot: t.key % SLOTS, kind: null };
    case 'fence': return { type: 'fence', edges: [t.edge], kind: null };
    case 'source': return { type: 'dry', tile: w.tile(t.x, t.y) };
    case 'tree': return { type: 'treeSet', tile: t.tile, index: t.index, remove: true };
    case 'ground': return w.roads[w.tile(t.x, t.y)]! > 0 ? { type: 'road', tiles: [w.tile(t.x, t.y)], road: null } : null;
    case 'unit': return null;
  }
}

export function selectionPanel(o: SelectionOptions): HTMLElement[] {
  const { world: w, thing: t } = o;
  const run = (c: Command, next?: Thing): void => { o.command(c); o.again(next); };
  const remove = removal(w, t);
  const gone = (name: string): HTMLElement[] => (remove ? [button(name, () => run(remove), 'Klávesa Delete')] : []);
  switch (t.type) {
    case 'source': {
      const s = w.sources.find((q) => q.x === t.x && q.y === t.y)!;
      const tile = w.tile(t.x, t.y);
      return [el('h3', {}, 'Pramen'),
        range((v) => `Vydatnost: ${num(v)} za sekundu`, s.rate, 0.1, 5, 0.1, (rate) => o.command({ type: 'source', tile, rate })),
        el('p', {}, 'Voda se změní hned. Slabší pramen může vyschnout, když se všechna vsákne.'), ...gone('Zasypat pramen')];
    }
    case 'tree': {
      const tree = w.trees[t.tile]![t.index]!;
      const rule = w.rules.trees[tree.species]!;
      const set = (c: { size?: number; state?: 'alive' | 'dead' | 'stump'; burnt?: boolean; forest?: boolean }): void => run({ type: 'treeSet', tile: t.tile, index: t.index, ...c });
      return [el('h3', {}, rule.name),
        segments('Velikost', tree.size, pics('strom', [[0, 'nejmenší'], [1, 'menší'], [2, 'větší'], [3, 'největší']]), (size) => set({ size })),
        segments<'alive' | 'dead' | 'stump' | 'burnt'>('Stav', tree.burnt && tree.state === 'dead' ? 'burnt' : tree.state, pics('stav', [['alive', 'živá'], ['dead', 'suchá'], ['burnt', 'zuhelnatělá'], ['stump', 'pařez']]), (state) => set(state === 'burnt' ? { burnt: true } : { state })),
        ...(hasForestShape(rule) ? [check('Lesní tvar: holý kmen, malá koruna', tree.forest ?? false, (forest) => set({ forest }))] : []),
        ...gone('Odstranit rostlinu')];
    }
    case 'rock': {
      const tile = w.tile(t.x, t.y);
      return [el('h3', {}, 'Skála'), range((v) => `Zbývá kamene: ${Math.round(v)}`, w.rocks[tile]!, 10, 300, 10, (amount) => o.command({ type: 'rock', tile, amount })), ...gone('Odstranit skálu')];
    }
    case 'unit': {
      const u = w.units.find((v) => v.id === t.id);
      const spot = u?.home ? spotOf(w, u.home) : null;
      return [el('h3', {}, w.rules.units[u?.kind ?? '']?.name ?? 'Postava'), ...(u ? [el('p', {}, soldierText(w.army.side(u), w.army.hp(u), w.army.maxHp(u), w.rules.combat))] : []), ...(u?.home ? [el('p', {}, `Je v domě${spot ? ` ${SPOTS[spot.kind]}` : ''}.`), button('Vyjít z domu', () => run({ type: 'leave', unit: u.id }))] : []),
        button('Dávat příkazy', () => o.pickUnit(t.id)), el('p', {}, 'Klikni pak na místo, na strom, na skálu nebo na dům, kam má jít.')];
    }
    case 'clutter': return clutterPanel(o, t, gone);
    case 'fence': {
      const wicket = isWicket(w.rules.clutter.items[t.kind]!);
      const kinds = Object.entries(w.rules.clutter.items).filter(([, r]) => r.place === 'edge' && isWicket(r) === wicket).map(([id, r]) => [id, r.name] as const);
      return [el('h3', {}, wicket ? 'Branka' : 'Díl plotu'), select('Druh', t.kind, kinds, (kind) => run({ type: 'fence', edges: [t.edge], kind }, { ...t, kind })), ...gone('Odstranit')];
    }
    case 'field': {
      const tile = w.tile(t.x, t.y);
      const crop = w.fields[tile]!;
      const tiles = o.whole ? flood(w, tile, (n) => w.fields[n] === crop) : [tile];
      return [el('h3', {}, 'Pole'), scope(o, 'celé pole', 'tento čtverec'),
        select('Plodina', w.cropIds[crop - 1]!, Object.entries(w.rules.clutter.crops).map(([id, r]) => [id, r.name] as const), (id) => run({ type: 'field', tiles, crop: id, dress: true })),
        button('Zrušit pole', () => run({ type: 'field', tiles, crop: null }))];
    }
    case 'ground': return groundPanel(o, t);
    default: return buildingPanel(o, t, gone);
  }
}

const scope = (o: SelectionOptions, all: string, one: string): HTMLElement => segments('Měnit', o.whole, [[true, all], [false, one]], (v) => { o.setWhole(v); o.again(); });

function clutterPanel(o: SelectionOptions, t: Extract<Thing, { type: 'clutter' }>, gone: (name: string) => HTMLElement[]): HTMLElement[] {
  const { world: w } = o;
  const rule = w.rules.clutter.items[t.kind]!;
  const [tile, slot] = [Math.floor(t.key / SLOTS), t.key % SLOTS];
  const [x, y] = [tile % w.w, Math.floor(tile / w.w)];
  const first = slot >= CENTER ? CENTER : 0;
  // Věc ke straně se přestaví jen tam, kde je pro ni volno.
  const free = rule.joins ? undefined : [1, 2, 3].map((k) => first + ((slot - first + k) % 4)).find((s) => slot >= CENTER || (!w.clutter.has(tile * SLOTS + s) && clutterProblem(w, t.kind, x, y, s) === null));
  const same = Object.entries(w.rules.clutter.items).filter(([, r]) => r.group === rule.group && r.place === rule.place && r.water === rule.water && !r.joins === !rule.joins && !r.rampart === !rule.rampart && !r.climb === !rule.climb && !r.roof === !rule.roof).filter(([id]) => id === t.kind || clutterProblem(w, id, x, y, slot) === null);
  const put = (kind: string, to: number): void => {
    o.command({ type: 'clutter', tile, slot, kind: null });
    o.command({ type: 'clutter', tile, slot: to, kind });
    o.again({ type: 'clutter', key: tile * SLOTS + to, kind });
  };
  return [el('h3', {}, rule.name), rows([['Skupina', w.rules.clutter.groups[rule.group]!]]),
    ...(rule.tent ? [...(rule.tent === 'any' ? [] : [button('Otočit', () => { o.command({ type: 'camp', do: 'turn', tiles: [tile] }); o.again({ type: 'clutter', key: tile * SLOTS + CENTER + ((slot - CENTER + 1) % 4), kind: t.kind }); })]), button('Odstranit i s vybavením kolem', () => { o.command({ type: 'camp', do: 'strike', tiles: [tile] }); o.again(); })] : []),
    ...(same.length > 1 && !rule.tent ? [select('Vyměnit za', t.kind, same.map(([id, r]) => [id, r.name] as const), (kind) => put(kind, slot))] : []),
    ...(rule.joins ? [] : [Object.assign(button(slot >= CENTER ? 'Otočit' : 'Přestavit k další straně', () => put(t.kind, free!)), { disabled: free === undefined })]),
    ...gone('Odstranit')];
}

function groundPanel(o: SelectionOptions, t: { x: number; y: number }): HTMLElement[] {
  const { world: w } = o;
  const tile = w.tile(t.x, t.y);
  const run = (c: Command): void => { o.command(c); o.again(); };
  const k = w.corners(t.x, t.y).map((v) => v / LEVEL_H);
  const [low, high] = [Math.min(...k), Math.max(...k)];
  const deep = w.depthAt(t.x + 0.5, t.y + 0.5);
  const road = w.roads[tile]!;
  const id = road > 0 ? w.roadIds[road - 1]! : null;
  const quay = isQuay(w, t.x, t.y);
  const out: HTMLElement[] = [el('h3', {}, quay ? 'Nábřeží' : id ? w.rules.roads[id]!.name : deep > 0.02 ? 'Voda' : 'Zem'),
    rows([['Úroveň', low === high ? num(low) : `${num(low)} až ${num(high)}`], ...(deep > 0.02 ? [['Hloubka vody', `${num(deep / LEVEL_H)} úr.`] as [string, string]] : []), ...(quay ? [['Povrch', w.rules.roads[id!]!.name] as [string, string]] : [])])];
  if (id === null) return [...out, chips('Povrch', w.soilIds[w.soils[tile]!]!, Object.entries(w.rules.soils).map(([s, r]) => [s, r.name, r.color ?? '#86a251'] as const), (soil) => run({ type: 'soil', tiles: [tile], soil }))];
  const level = w.quays[tile]!;
  const tiles = !o.whole ? [tile] : flood(w, tile, (n) => (quay ? w.quays[n] === level : w.roads[n] === road && w.quays[n] === NO_QUAY));
  out.push(scope(o, quay ? 'celé nábřeží' : 'celou cestu', 'tento čtverec'));
  if (canQuay(w, tile)) {
    out.push(check('Nábřeží, k vodě kolmo', quay, (on) => run({ type: 'quay', tiles, level: on ? Math.max(...tiles.flatMap((n) => w.rawLevels(n))) : null })));
    if (quay) {
      const lowest = Math.max(...tiles.flatMap((n) => w.rawLevels(n)));
      out.push(range((v) => `Výška nábřeží: úroveň ${v}`, Math.max(level, lowest), lowest, Math.min(MAX_LEVEL, lowest + 8), 1, (v) => o.command({ type: 'quay', tiles, level: v })));
    }
  }
  out.push(button(o.whole ? 'Odstranit celou dlažbu' : 'Odstranit dlažbu', () => run({ type: 'road', tiles, road: null })));
  return out;
}

function buildingPanel(o: SelectionOptions, t: { type: string; x: number; y: number }, gone: (name: string) => HTMLElement[]): HTMLElement[] {
  const { world: w } = o;
  const tile = w.tile(t.x, t.y);
  const info = survey(w, t.x, t.y);
  if (!info) return [];
  const s = w.structures[tile];
  const run = (c: Command): void => { o.command(c); o.again(); };
  const out: HTMLElement[] = [el('h3', {}, info.title)];
  if (s?.type === 'house' || s?.type === 'tower') out.push(...statePanel(o, tile));
  if (s?.type === 'house' && !s.ruined) out.push(...keepPanel(w, t.x, t.y, templateName(w, tile), o.toast), ...(s.house!.frozen ? [el('p', {}, 'Zmrazená budova se nedá upravovat. Zbourat, poškodit a obnovit ji jde.')] : housePanel(o, tile)), ...(o.people ?? peoplePanel(o, t.x, t.y)));
  else if (s?.type === 'wall' && !s.ruined) {
    const tiles = o.whole ? info.tiles : [tile];
    const build = (spec: { kind?: string; thick?: number }): void => run({ type: 'build', structure: 'wall', tiles, free: o.free(), spec: { kind: s.kind, thick: s.thick, high: s.high, gallery: s.gallery ?? false, ...(s.inner === undefined ? {} : { inner: INNER_AUTO }), loops: s.loops ?? false, crenel: s.crenel ?? false, ...(s.merlon ? { merlon: s.merlon } : {}), ...(s.level === undefined ? {} : { level: s.level }), ...spec } });
    out.push(scope(o, 'celý úsek', 'tento díl'),
      chips('Materiál', s.kind, Object.entries(w.rules.walls).map(([id, r]) => [id, r.name, r.color] as const), (kind) => build({ kind })),
      segments('Tloušťka', s.thick, pics('tloustka', THICKNESS.map((n, i) => [i, n] as const)), (thick) => build({ thick })),
      segments('Výška', s.high, pics('vyska', WALL_HEIGHTS.map((i) => [i as number, HEIGHTS[i]] as const)), (high) => run({ type: 'wallHigh', tiles, high })),
      segments('Vršek', s.level !== undefined, pics('vrsek', CROWNS), (align) => run({ type: 'wallExtras', tiles, level: align ? startLevel(w, t.x, t.y) : null, free: o.free() })),
      ...(s.level === undefined ? [] : [el('small', {}, 'Vršek se drží výšky dílu, na který jsi kliknul, když se zarovnával. Kde je terén výš, zeď ho sleduje.')]),
      ...(canGallery(s) ? [
        segments('Dřevěný ochoz', !s.gallery ? 'none' : s.inner === undefined ? 'both' : 'inner', pics('ochoz', WALKS.filter(([id]) => id !== 'both' || w.rules.walls[s.kind]!.style !== 'wood')), (walk) => run({ type: 'wallExtras', tiles, gallery: walk !== 'none', inner: walk === 'inner', free: o.free() })),
        ...(s.inner === undefined ? [] : [button('Prohodit stranu ochozu', () => run({ type: 'wallExtras', tiles, flip: true, free: o.free() }))]),
      ] : []),
      ...(canCrenel(w.rules.walls[s.kind]!, s) ? [check('Cimbuří', s.crenel ?? false, (crenel) => run({ type: 'wallExtras', tiles, crenel, free: o.free() }))] : []),
      ...(hasMerlons(w.rules.walls[s.kind]!, s) ? [select<Merlon | null>('Tvar cimbuří', s.merlon ?? null, [[null, `podle druhu (${MERLONS[merlonOf(w.rules.walls[s.kind]!)]})`], ...(Object.entries(MERLONS) as [Merlon, string][])], (merlon) => run({ type: 'merlon', tiles, merlon }))] : []),
      ...(canLoops(w.rules.walls[s.kind]!, s) ? [check('Střílny', s.loops ?? false, (loops) => run({ type: 'wallExtras', tiles, loops, free: o.free() }))] : []),
      check('Propustek v tomto dílu', s.culvert, (on) => run({ type: 'culvert', tile, on })));
  } else if (s?.type === 'bridge') out.push(button(s.open ? 'Zvednout most' : 'Spustit most', () => { o.toggleGate(tile); o.again(); }));
  else if (s?.type === 'tower' || s?.type === 'gate' || t.type === 'span') {
    const box = el('div', { className: 'menu' });
    new StructureMenu(box).show({ world: w, tile, yaw: o.yaw, icons: o.icons, free: o.free, command: run, toggleGate: () => { o.toggleGate(tile); o.again(); }, send: () => o.send(t.x, t.y) });
    out.push(box);
  }
  const hold = o.hold === undefined ? holdOf(o, t.x, t.y) : o.hold;
  if (hold !== null) out.push(rows([['Drží', hold]]));
  const v = info.volume;
  if (v) out.push(el('div', { className: 'volume' }, el('span', {}, 'Objem'), el('strong', {}, cubic(v.total))));
  if (v && v.roof + v.open > 1) out.push(rows([['Podlaží', cubic(v.floors)], ...(v.roof > 1 ? [['Pod střechou', cubic(v.roof)] as [string, string]] : []), ...(v.open > 1 ? [['Z toho otevřené', cubic(v.open)] as [string, string]] : [])]));
  out.push(rows(info.size), el('h3', {}, 'Sloh'), rows(info.style));
  if (info.features.length > 0) out.push(el('h3', {}, 'Zvláštnosti'), el('ul', {}, ...info.features.map((f) => el('li', {}, f))));
  out.push(el('p', {}, `Míry jsou orientační, hrana čtverce se počítá jako ${METERS} metry.`), ...gone(s?.type === 'house' ? 'Zbourat celý dům' : s?.type === 'wall' ? 'Zbourat tento díl' : 'Zbourat'));
  return out;
}

/** Která strana budovu drží; null, když se držet nedá. */
function holdOf({ world: w }: SelectionOptions, x: number, y: number): string | null {
  const place = buildingAt(w, x, y);
  return place && holdText(w.army.holders().get(place.key), w.rules.combat);
}

/** Kdo v domě je a kolik se jich ještě vejde. */
function peoplePanel(o: SelectionOptions, x: number, y: number): HTMLElement[] {
  const { world: w } = o;
  const home = homeAt(w, x, y);
  if (!home) return [];
  const all = peopleIn(w, home);
  const kinds = [...new Set(home.spots.map((s) => SPOTS[s.kind]))];
  return [el('h3', {}, 'Lidé'), rows([['V domě', `${all.length} z ${home.capacity}`], ...(kinds.length > 0 ? [['Můžou být i', kinds.join(', ')] as [string, string]] : [])]),
    el('div', { className: 'pair' }, Object.assign(button('Poslat sem vybrané', () => o.send(x, y)), { disabled: w.units.length === 0 || all.length >= home.capacity }),
      Object.assign(button('Všichni ven', () => { for (const u of all) o.command({ type: 'leave', unit: u.id }); o.again(); }), { disabled: all.length === 0 }))];
}

/** Omítka, řemeslo a zdobení domu. */
const templateName = (w: World, tile: number): string => { const h = w.structures[tile]!.house!; return `${w.rules.houses.styles[h.style]!.name}, ${w.rules.houses.materials[h.floors[0]!]!.name.toLowerCase()}`; };
/** Celá budova, nebo jak velká ruina; a zmrazení proti úpravám. */
function statePanel(o: SelectionOptions, tile: number): HTMLElement[] {
  const { world: w } = o;
  const s = w.structures[tile]!;
  const run = (c: Command): void => { o.command(c); o.again(); };
  const house = s.type === 'house' ? unitTiles(w, tile % w.w, Math.floor(tile / w.w)).map(([x, y]) => w.structureAt(x, y)!.house!) : null;
  const levels = house ? ruinLevels(tallest(house)) : [3 as const];
  const now = !s.ruined ? 0 : house ? levels.includes(ruinOf(house[0])) ? ruinOf(house[0]) : 3 : 3;
  const restore = (): void => run({ type: 'ruin', tile, level: 0, free: o.free() });
  const cost = s.ruined ? (house ? repairCost(w.rules, house) : costOf(w.rules, 'tower', s)) : [];
  return [
    segments<0 | RuinLevel>('Stav budovy', now, pics<0 | RuinLevel>('ruina', [[0, 'celá'], ...levels.map((l) => [l, house ? RUINS[l] : 'trosky'] as const)]), (level) => (level === 0 ? restore() : run({ type: 'ruin', tile, level, free: o.free() })), 2),
    ...(s.ruined ? [button('Obnovit do původního stavu', restore), el('small', {}, `Vrátí se přesně to, co tu stálo. Cena opravy: ${cost.map(([r, n]) => `${n} ${o.icons(r)}`).join(' ')}`)] : []),
    ...(house ? [check('Zmrazit proti úpravám', s.house!.frozen ?? false, (on) => run({ type: 'freeze', tile, on }))] : []),
  ];
}

function housePanel(o: SelectionOptions, tile: number): HTMLElement[] {
  const { world: w } = o;
  const h = w.structures[tile]!.house!;
  const { styles, plasters, crafts } = w.rules.houses;
  const style = styles[h.style]!;
  const run = (c: Command): void => { o.command(c); o.again(); };
  const out: HTMLElement[] = [];
  if (style.plaster) out.push(select<string | null>('Omítka', h.plaster ?? null, [[null, 'podle domu'], [NO_PLASTER, 'žádná'], ...Object.entries(plasters).map(([id, p]) => [id, p.name] as const)], (plaster) => run({ type: 'plaster', tiles: [tile], plaster })));
  if (style.rank === 'town' || style.rank === 'village') out.push(select<string | null>('Řemeslo', h.craft ?? null, [[null, 'podle domu a okolí'], ...Object.entries(crafts).filter(([, r]) => r.rank === style.rank).map(([id, r]) => [id, r.name] as const), [NO_CRAFT, 'žádné']], (craft) => run({ type: 'dress', tiles: [tile], craft })));
  const yes = pics<boolean | null>('ano', [[null, 'podle domu'], [true, 'ano'], [false, 'ne']]);
  const unit = unitTiles(w, tile % w.w, Math.floor(tile / w.w));
  const crown = canTurret(w, unit) ? 'Věžička na střeše' : unit.some(([x, y]) => towerRise(w, x, y) > 0) ? (style.look === 'desert' ? 'Islámská věž' : 'Renesanční věž') : null;
  if (crown) out.push(segments(crown, h.tower ?? null, yes, (tower) => run({ type: 'dress', tiles: [tile], tower })));
  if (unit.some(([x, y]) => isCityTower(w, x, y))) out.push(segments('Střecha věže', h.roofed ?? null, yes, (roofed) => run({ type: 'dress', tiles: [tile], roofed })));
  if (housePlan(w, unit).parts.some((p) => canEaves(style, p))) out.push(select<Eaves | null>('Převislá střecha', h.eaves ?? null, [[null, 'podle domu'], ...(Object.entries(EAVES) as [Eaves, string][])], (eaves) => run({ type: 'dress', tiles: [tile], eaves })));
  if (style.look !== 'desert') out.push(segments<Roofing | null>('Krytina šikmé střechy', h.roofing ?? null, pics('krytina', [[null, 'podle domu'], ...ROOFINGS.map((id) => [id, w.rules.houses.roofings[id].name.toLowerCase()] as const)]), (roofing) => run({ type: 'dress', tiles: [tile], roofing })));
  const kinds = [...new Set(unit.flatMap(([x, y]) => w.structureAt(x, y)!.house!.floors))].map((id) => w.rules.houses.materials[id]!);
  const offer = kinds.flatMap((k) => detailsOf(h.style, k.style));
  if (offer.length > 0) {
    const has = kinds.flatMap((k) => pickDetails(h, k.style));
    const state = h.details === undefined ? null : typeof h.details === 'string' ? h.details : 'vyber';
    out.push(segments<'zadne' | 'vsechny' | 'vyber' | null>('Vlastní ozdoby', state, pics('ozdoby', [[null, 'podle domu'], ['vsechny', 'všechny'], ['zadne', 'žádné']]), (details) => run({ type: 'dress', tiles: [tile], details: details as DetailWish | null })),
      ...offer.map(([id, name]) => check(name, has.includes(id), (on) => run({ type: 'dress', tiles: [tile], details: on ? [...has, id] : has.filter((o) => o !== id) }))));
  }
  if (style.rank === 'town' || style.rank === 'castle') {
    out.push(segments('Nárožní kameny', h.quoins ?? null, yes, (quoins) => run({ type: 'dress', tiles: [tile], quoins })), segments('Okna přes dvě patra', h.tall ?? null, yes, (tall) => run({ type: 'dress', tiles: [tile], tall })));
  }
  return out;
}
