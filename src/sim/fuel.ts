import { type Fuel, type FireWeather, ROOF } from './fire';
import { roofingOf } from './houses';
import type { FireFuel, Rules, Season } from './rules';
import { DIRS } from './constants';
import { gateSize, hasRoof, riseOf, towerHeight } from './walls';
import type { Climate, Structure, Tree } from './world';

/** Co na mapě hoří a co z toho zbude. Společné pro klasickou mapu i křivou síť: obě svou buňku jen popíšou jako CellView. */
export interface CellView {
  soil: string;
  road: string | null;
  crop: string | null;
  /** Pole je vydrancované, hořet na něm nemá co. */
  bare?: boolean;
  /** Drobnosti a ploty na hranách. */
  items: string[];
  fences: string[];
  trees: Tree[];
  rock: boolean;
  structure: Structure | null;
  /** Most přes údolí: druh a výška mostovky nad zemí. */
  span: { kind: string; deck: number } | null;
}

const make = (f: FireFuel, y: number, tall: number, reach: number, once = false): Fuel => ({ ...f, y, tall, reach, ...(once ? { once } : {}) });
/** Víc věcí vedle sebe hoří jako ta nejhořlavější z nich a dává o něco víc žáru. */
function together(list: FireFuel[]): FireFuel | null {
  if (list.length === 0) return null;
  const top = (k: 'burn' | 'ignite' | 'heat' | 'embers'): number => Math.max(...list.map((f) => f[k]));
  return { burn: top('burn'), ignite: top('ignite'), embers: top('embers'), heat: Math.min(3, top('heat') + 0.15 * (list.length - 1)) };
}

/** Hoří drobnost nebo plot? */
export const itemBurns = (rules: Rules, kind: string): boolean => { const r = rules.clutter.items[kind]; return !!r && !r.stone && !r.burnt && r.group !== 'voda' && r.group !== 'lode' && !rules.fire.noFuel.includes(kind); };
/** Co zbude ze shořelé věci: ohořelé trosky na stejném místě. Co stálo na vodě, na molu nebo na hradbě, zmizí celé. */
export function itemRemains(rules: Rules, kind: string): string | null {
  const r = rules.clutter.items[kind];
  if (!r || r.water || r.pier || r.rampart || r.joins || r.cut || r.edge !== undefined) return null;
  return remains(rules, r.place);
}
/** Ohořelé trosky na hranu, ke stěně nebo doprostřed. */
export const remains = (rules: Rules, place: 'side' | 'center' | 'edge'): string | null => Object.entries(rules.clutter.items).find(([, r]) => r.burnt && r.place === place)?.[0] ?? null;
const itemFuel = (rules: Rules, kind: string): FireFuel => rules.fire.clutterKinds[kind] ?? rules.fire.clutter;

function groundFuel(rules: Rules, c: CellView, season: Season): Fuel | null {
  const { fire } = rules;
  if (c.rock || (c.structure && c.structure.type !== 'bridge')) return null;
  const list = [...c.items.filter((k) => itemBurns(rules, k)).map((k) => itemFuel(rules, k)), ...c.fences.filter((k) => itemBurns(rules, k)).map(() => fire.fence)];
  const crop = c.crop && (c.bare ? 'bare' : rules.clutter.crops[c.crop]?.seasons[season].state);
  // Vlhkost platí jen pro to, co tu roste; seno, plot nebo prkna v trávě schnou samy.
  let moist: number | undefined = list.length > 0 ? undefined : 0;
  if (crop) { if (crop !== 'bare') { list.push(fire.crops[crop]); if (moist !== undefined) moist = fire.moisture.crops[crop]; } } else {
    const road = c.road ? rules.roads[c.road] : undefined;
    const wood = road && (road.look === 'planks' || road.look === 'deck');
    if (wood) { list.push(fire.timber.road); moist = undefined; }
    // Úzká pěšina oheň skoro nezdrží, vozová cesta už ano a dlážděné náměstí nehoří vůbec.
    const free = road ? (road.half === null || wood ? 0 : Math.max(0, 1 - 2.4 * road.half)) : 1;
    const much = (fire.grass.soils[c.soil] ?? 0) * free;
    const g = fire.grass.fuel;
    if (much > 0) { list.push({ burn: g.burn, ignite: g.ignite * much, heat: g.heat * much, embers: g.embers }); if (moist !== undefined) moist = fire.moisture.grass[season]; }
  }
  const f = together(list);
  return f && { ...make(f, 0, c.items.length > 0 ? 0.35 : crop ? 0.3 : 0.18, 0.05), ...(moist === undefined ? {} : { moist }) };
}

function treeFuel(rules: Rules, trees: Tree[], season: Season): Fuel | null {
  const { plants, deadPlant: d } = rules.fire;
  let tall = 0;
  const list = trees.flatMap((t): FireFuel[] => {
    const rule = rules.trees[t.species];
    // Pařez a zuhelnatělý kmen už nechytnou.
    if (!rule || t.state === 'stump' || t.burnt) return [];
    const f = plants[rule.kind];
    const big = 0.7 + 0.15 * t.size;
    tall = Math.max(tall, rule.crown.height * (0.5 + 0.17 * t.size));
    if (t.state === 'dead') return [{ burn: f.burn * d.burn * big, ignite: Math.max(d.ignite, f.ignite), heat: f.heat * d.heat * big, embers: f.embers * d.embers }];
    // Opadané listí a suchá stébla chytnou líp než jarní zeleň.
    const s = rule.kind === 'reed' ? (season === 'summer' ? 1 : season === 'spring' ? 0.7 : 1.5) : rule.kind === 'broadleaf' || rule.kind === 'shrub' ? (season === 'autumn' ? 1.4 : season === 'spring' ? 0.8 : 1) : 1;
    return [{ burn: f.burn * big, ignite: f.ignite * s, heat: f.heat * big, embers: f.embers }];
  });
  const f = together(list);
  return f && make(f, 0, Math.max(0.25, tall), trees.some((t) => rules.trees[t.species]?.kind === 'reed') ? 0.6 : 0.3);
}

/** Vnitřek a střecha domu. */
function houseFuel(rules: Rules, s: Structure): [Fuel, Fuel | null] {
  const { fire } = rules;
  if (s.ruined) return [make(fire.ruin, 0, 0.35, 0.2, true), null];
  const h = s.house!;
  const height = h.floors.length * rules.houses.styles[h.style]!.floorHeight;
  const roof = fire.roofs[fire.styles[h.style] ?? rules.houses.roofings[roofingOf(rules, h)].fuel];
  const floors = h.floors.map((m) => fire.materials[m]!);
  const sum = (k: keyof FireFuel): number => floors.reduce((n, f) => n + f[k], 0) / floors.length;
  // Stropy, schody a nábytek hoří v každém domě; zdi z hořlavého materiálu k tomu přidají své.
  const { interior } = fire;
  const inside = make({
    burn: interior.burn + sum('burn') * (0.7 + 0.3 * floors.length), ignite: sum('ignite'), heat: interior.heat + sum('heat'), embers: interior.embers + sum('embers'),
  }, 0, height, Math.max(0.35, height * 0.6));
  return [{ ...inside, inner: Math.max(interior.ignite, inside.ignite) }, make(roof, height, 0.45, height)];
}

/** Střecha kamenné věže nebo brány. Dřevěná hoří i se stavbou. */
function fortRoof(rules: Rules, s: Structure): Fuel | null {
  const wall = rules.walls[s.kind]!;
  if (s.ruined || wall.style === 'wood' || !hasRoof(wall, s) || !(s.type === 'tower' || (s.type === 'gate' && (s.size === 1 || s.size === 2)))) return null;
  const top = s.type === 'tower' ? towerHeight(wall, s.size) : gateSize(wall, s).top;
  return make(rules.fire.timber.roof, top, 0.6, top);
}
function fortFuel(rules: Rules, s: Structure): Fuel | null {
  const { timber } = rules.fire;
  if (s.ruined) return null;
  if (s.type === 'bridge') return make(timber.bridge, 0.1, 0.4, 1.2);
  const wall = rules.walls[s.kind]!;
  const rise = riseOf(wall, s.high);
  if (s.type === 'wall') {
    if (wall.style === 'wood') return make(timber.wall, 0, rise, Math.max(0.3, rise * 0.6));
    // Kamenná zeď nehoří, dřevěný ochoz na ní nebo za ní ano.
    return s.gallery || s.inner !== undefined ? make(timber.walkway, rise * 0.8, 0.3, rise * 0.9) : null;
  }
  const top = s.type === 'tower' ? towerHeight(wall, s.size) : gateSize(wall, s).top;
  if (wall.style === 'wood') return make(s.type === 'tower' ? timber.tower : timber.gate, 0, top, Math.max(0.35, top * 0.6));
  return s.type === 'gate' && (!s.open || s.walkway) ? make(timber.door, 0, 0.6, 0.4) : null;
}

/** Palivo v buňce: zem, stromy, stavba, střecha. */
export function fuelOf(rules: Rules, c: CellView, season: Season): (Fuel | null)[] {
  const s = c.structure;
  const span = c.span && rules.spans[c.span.kind]?.material === 'wood' ? make(rules.fire.timber.bridge, c.span.deck, 0.3, Math.max(0.3, c.span.deck)) : null;
  const [body, roof] = !s ? [span, null] : s.type === 'house' ? houseFuel(rules, s) : [fortFuel(rules, s) ?? span, fortRoof(rules, s)];
  return [groundFuel(rules, c, season), treeFuel(rules, c.trees, season), body, roof];
}

/** Co po ohni zbude ze stromů: zuhelnatělé kmeny, z rákosu jen spálené strniště. */
export const burnTrees = (rules: Rules, trees: Tree[]): Tree[] => trees.map((t) => (t.state === 'stump' || t.burnt ? t : { ...t, state: rules.trees[t.species]?.kind === 'reed' ? 'stump' : 'dead', burnt: true }));

/** Co zbude ze stavby, když v ní dohoří daná vrstva; null = jen ohořelé trosky na zemi. U domu platí pro celý dům, u věže a brány pro všechny její čtverce. */
export function burnStructure(rules: Rules, s: Structure, layer: number): Structure | null {
  if (s.type === 'house') return { ...s, ruined: true };
  const wood = rules.walls[s.kind]!.style === 'wood';
  if (s.type === 'bridge' || (wood && s.type !== 'tower')) return null;
  if (wood) return { ...s, ruined: true };
  if (layer === ROOF) return { ...s, roof: false };
  if (s.type === 'wall') { const { gallery: _, inner: __, walkway: ___, ...bare } = s; return bare; }
  // Kamenná brána přijde o vrata.
  const { walkway: _, ...bare } = s;
  return s.type === 'gate' ? { ...bare, open: true } : s;
}

/** Počasí pro oheň. */
export const fireWeather = (c: Pick<Climate, 'rain' | 'temperature' | 'season' | 'wind' | 'windDir'>): FireWeather => {
  const [x, y] = DIRS[c.windDir]!;
  const d = x !== 0 && y !== 0 ? Math.SQRT1_2 : 1;
  const winter = c.season === 'winter';
  return { rain: c.rain, temperature: c.temperature, winter, snowing: c.rain > 0 && winter && c.temperature <= 0, wind: c.wind, to: [x * d, y * d] };
};
