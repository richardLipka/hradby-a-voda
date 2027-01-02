import { climbKind } from '../sim/climbs';
import { roofedTower } from '../sim/housePlan';
import { hasClutter, slotKey } from '../sim/clutter';
import { waterStyle } from '../sim/crafts';
import { type CutExtra, CUT_EXTRAS, CUT_LOOKS, cutAt, houseCovers, inBody, leanOf, NO_PLASTER, roofingOf, unitTiles } from '../sim/houses';
import type { RoofShape } from '../sim/rules';
import { spanHeight, spanTiles, tierHalf, TOWER_HEIGHTS, towerSizeOf } from '../sim/viaducts';
import { noDoor } from '../sim/houses';
import { postsAt } from '../sim/posts';
import { crestMiddle, footMiddle, hasMerlons, MERLONS, merlonOf, BIG_R, footprint, GATES, gateSize, hasRoof, HEIGHTS, isPassage, isRound, isWaterGate, links, riseOf, strengthOf, THICKNESS, TOWER_R, towerHeight, towerTop, groupBase, TALL, TOWERS } from '../sim/walls';
import type { World } from '../sim/world';
import { houseModel } from './houseModel';
import { DETAIL } from '../sim/details';
import { RUINS, ruinOf } from '../sim/ruins';
import { housePlan, insetsOf, isFlat, materialAt } from '../sim/housePlan';
import { CHAPELS, chapelKind } from './chapel';
import { towerKind, TOWERS as CHURCH_TOWERS } from './church';
import { SAHEL, sahelKind } from './sahel';
import { extrasOf, lookOf } from './loggia';
import { MeshBuilder } from './meshBuilder';
import { PORCH_DEEP } from './porch';

/** Popis vybrané stavby pro nástroj Vybrat: rozměry, objem, slohy a zvláštnosti. */

/** Kolik metrů měří hrana čtverce. Vychází z očí chodce, které jsou 0,44 čtverce nad zemí. */
export const METERS = 4;

export interface Survey {
  title: string;
  /** Čtverce, které ke stavbě patří. */
  tiles: number[];
  size: [string, string][];
  style: [string, string][];
  features: string[];
  /** Objem v metrech krychlových; null, když se u stavby nepočítá. */
  volume: { total: number; floors: number; roof: number; open: number } | null;
}

const ROOFS: Record<RoofShape, string> = { gable: 'sedlová', halfhip: 'polovalbová', hip: 'valbová', stepped: 'sedlová se stupňovitým štítem', parapet: 'za atikou', battlement: 'plochá s cimbuřím', terrace: 'plochá terasa', dome: 'kupole', cupolas: 'malé kupole' };
const WINDOWS: Record<string, string> = {
  kaple: 'malá kapličková', sahel: 'malá v hliněné zdi',
  mriz: 'velká s kovanou mříží', hruba: 's hrubou vnější mříží', dvojice: 'zamřížovaná po dvou', oblouk: 'velká obloukovitá s mříží', late: 'široká s laťovou mříží', okenice: 'široká s prkennými okenicemi', masrabija: 's vysazenou mašrabíjí', podkova: 'velká podkovovitá s mříží',
  shutters: 's okenicemi', double: 'dvojitá', arch: 'obloukovitá', cross: 's kamenným křížem', paired: 'sdružená', gothic: 'gotická', small: 'malá', horseshoe: 'podkovovitá', lattice: 's mříží', vent: 'větrací otvory', ajimez: 'sdružená s podkovovitými oblouky', bifora: 'sdružená s půlkruhovými oblouky', sash: 'vysoká bílá',
  slit: 'štěrbinové střílny', crosslet: 'křížové střílny', keyhole: 'klíčové střílny', level: 'vodorovné střílny',
};
/** Co se pozná až při kreslení. U věcí s true má smysl i počet. */
const DRAWN: [string, string, boolean][] = [
  ['chrlic', 'Chrlič', true], ['fiala', 'Kamenná vížka', true], ['pristavek', 'Dřevěný přístavek', true], ['zvon', 'Zvon', true], ['svetec', 'Socha světce', true], ['krucifix', 'Krucifix', true], ['stupne_strech', 'Stupňovité střechy s dračími hlavami', false], ['zvonovy_stit', 'Zvonový štít', false], ['toron', 'Trámy v omítce (toron)', false], ['kuzel', 'Hliněné kužely', false], ['relief', 'Hliněné reliéfy', false],
  ['prizemi:nika', 'Slepý oblouk v přízemí', true], ['prizemi:pult', 'Kupecké okno s pultem', true], ['prizemi:sklep', 'Sklepní okénko', true], ['prizemi:operak', 'Opěrák v přízemí', true], ['prizemi:lavice', 'Lavice u zdi', true], ['prizemi:polena', 'Narovnané dříví', true], ['prizemi:uvaziste', 'Úvaziště pro koně', true], ['prizemi:sudy', 'Sudy u zdi', true], ['prizemi:truhlik', 'Květiny u zdi', true], ['prizemi:kolo', 'Opřené kolo', true], ['prizemi:stolek', 'Stolek s lavicí', true], ['zed:bosaz', 'Přízemí obložené bosáží', false], ['zed:sokl', 'Barevný sokl', false], ['zed:prkna', 'Sokl z prken', false],
  ['brectan', 'Břečťan na zdi', true], ['ruze', 'Popínavá růže', true], ['schody_strecha', 'Schodiště mezi střechami', true],
  ['arkyr', 'Arkýř', true], ['arkyr_vez', 'Nárožní věžička', true], ['balkon', 'Balkon', true], ['rizalit', 'Rizalit v průčelí', false], ['arkada', 'Arkády', false], ['arkada_voda', 'Arkáda nad vodou', false],
  ['sal', 'Benátský sál nad vodou', false], ['vodni_vchod', 'Vchod z vody', true], ['jerab', 'Nákladní jeřáb', true], ['kram', 'Krámek', true], ['dilna_lodzie', 'Dílna v lodžii', false], ['dilna_podloubi', 'Dílna v podloubí', false], ['vysoka', 'Vysoká okna přes dvě patra', false], ['narozi', 'Nárožní kameny', false],
  ['presah', 'Patro přečnívá přes přízemí', false], ['operak', 'Opěráky', false], ['pas', 'Zdobený pás pod cimbuřím', false], ['mozaika', 'Mozaiky na stěnách', false], ['previs', 'Převislá střecha na krakorcích nebo trámech', false], ['vezicka', 'Věžička na střeše', false], ['renesance', 'Věž v renesančním slohu', false], ['arabska_vez', 'Věž v islámském slohu', false], ['plosina', 'Věž nahoře s plošinou', false], ['badgir', 'Větrná věž', true], ['kupole', 'Kupole', true], ['jehlan', 'Zvonice nebo minaret', true], ['vikyr', 'Vikýř', true], ['komin', 'Komín', true],
];
const WATER = { benatky: 'benátský', sever: 'severský', arab: 'arabský', prosty: 'prostý' } as const;

export const number = (v: number, digits = 0): string => v.toLocaleString('cs-CZ', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const meters = (v: number): string => `${number(v * METERS, 1)} m`;
const area = (v: number): string => `${number(v * METERS ** 2)} m²`;
const tilesText = (n: number): string => `${n} ${n === 1 ? 'čtverec' : n < 5 ? 'čtverce' : 'čtverců'}`;
const list = (words: Iterable<string>): string => [...new Set(words)].join(', ');
const capital = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
const lower = (s: string): string => s[0]!.toLowerCase() + s.slice(1);
/** Orientační objem: tři platné číslice stačí, model je zjednodušený. */
export const cubic = (v: number): string => { const k = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, v))) - 2); return `${number(Math.round(v / k) * k)} m³`; };

/** Kolik vzorků střechy se bere na třetinu čtverce. */
const N = 4;
/** Plocha nad bodem: nejnižší nad úrovní low, nebo s highest nejvyšší. Trojúhelníky jsou předem roztříděné po čtvercích. */
class Tops {
  private readonly at = new Map<string, number[]>();
  constructor(private readonly p: Float32Array) {
    for (let i = 0; i < p.length; i += 9) {
      const [ax, az, bx, bz, cx, cz] = [p[i]!, p[i + 2]!, p[i + 3]!, p[i + 5]!, p[i + 6]!, p[i + 8]!];
      // Jen plochy, které míří vzhůru.
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) < 1e-9) continue;
      for (let y = Math.floor(Math.min(az, bz, cz)); y <= Math.max(az, bz, cz); y++) for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx); x++) {
        const key = `${x},${y}`;
        const all = this.at.get(key);
        if (all) all.push(i); else this.at.set(key, [i]);
      }
    }
  }
  over(x: number, z: number, low: number, highest: boolean): number {
    let best = highest ? low : Infinity;
    const { p } = this;
    for (const i of this.at.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
      const [ax, az, bx, bz, cx, cz] = [p[i]!, p[i + 2]!, p[i + 3]!, p[i + 5]!, p[i + 6]!, p[i + 8]!];
      const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / d;
      const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = p[i + 1]! + u * (p[i + 4]! - p[i + 1]!) + v * (p[i + 7]! - p[i + 1]!);
      if (y >= low - 1e-3) best = highest ? Math.max(best, y) : Math.min(best, y);
    }
    return best === Infinity ? low : Math.max(low, best);
  }
}

function surveyHouse(w: World, x0: number, y0: number): Survey {
  const tiles = unitTiles(w, x0, y0);
  const plan = housePlan(w, tiles);
  const { rule, base, body } = plan;
  const { materials, plasters, crafts } = w.rules.houses;
  const main = w.structureAt(...tiles[0]!)!;
  const base0: Survey = { title: main.ruined ? `Ruina: ${RUINS[ruinOf(main.house)]}, ${lower(rule.name)}` : rule.name, tiles: tiles.map(([x, y]) => w.tile(x, y)), size: [['Půdorys', tilesText(tiles.length)]], style: [['Zástavba', rule.name]], features: [], volume: null };
  if (main.ruined) return base0;

  const m = new MeshBuilder();
  houseModel(m, w, tiles);
  const tops = new Tops(m.part().position);
  const h = rule.floorHeight;
  const top = Math.max(...plan.parts.map((p) => p.n));
  const insets = insetsOf(w, tiles, rule, top);
  const lean = leanOf(w, tiles);
  const [walls, roof, open] = [[0], [0], [0]] as [[number], [number], [number]];
  const byMaterial = new Map<string, number>();
  let ground = 0;
  let peak = base + top * h;
  for (const [x, y] of tiles) {
    const part = plan.partAt(x, y)!;
    const s = w.structureAt(x, y)!;
    // Loď kostela a věž větrného mlýna mají vlastní těleso, u těch platí obrys celého modelu.
    const whole = inBody(body, x, y) || (plan.craft === 'vetrny_mlyn' && part.tiles.length === 1 && part.n === top);
    /** Obdélníky, které dům v podlaží k na čtverci zabírá. */
    const cells = (k: number): [number, number, number, number][] => {
      const i = insets[k]!;
      const cut = (axis: 0 | 1): [number, number][] => {
        const lo = lean !== null && lean.d === (axis === 0 ? 2 : 3) ? -lean.reach : 0;
        const hi = lean !== null && lean.d === (axis === 0 ? 0 : 1) ? 1 + lean.reach : 1;
        return [[lo, i], [i, 1 - i], [1 - i, hi]];
      };
      const [cx, cy] = [cut(0), cut(1)];
      const near = (d: number): boolean => lean?.d === d;
      return [-1, 0, 1].flatMap((b) => [-1, 0, 1].flatMap((a): [number, number, number, number][] => {
        // K hradbě dům sahá, i když tam žádný jeho čtverec není.
        const [ea, eb] = [(a === 1 && near(0)) || (a === -1 && near(2)) ? 0 : a, (b === 1 && near(1)) || (b === -1 && near(3)) ? 0 : b];
        return houseCovers(w, x, y, ea, eb, k) ? [[...cx[a + 1]!, ...cy[b + 1]!] as [number, number, number, number]] : [];
      }));
    };
    const size = (k: number): number => cells(k).reduce((n, [a, b, c, d]) => n + (b - a) * (d - c), 0);
    ground += size(0);
    const eave = whole ? base : base + part.n * h;
    let above = 0;
    for (const [a, b, c, d] of cells(part.n - 1)) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const t = tops.over(x + a + ((b - a) * (i + 0.5)) / N, y + c + ((d - c) * (j + 0.5)) / N, eave, whole || part.free >= 0 || part.shape === 'dome' || part.shape === 'cupolas');
      above += (((b - a) * (d - c)) / N ** 2) * (t - eave);
      peak = Math.max(peak, t);
    }
    if (whole) walls[0] += above; else roof[0] += above;
    for (let k = 0; k < part.n; k++) {
      const v = whole ? above / part.n : size(k) * h;
      if (!whole) walls[0] += v;
      if (!whole && cutAt(w, x, y, k)) open[0] += v;
      const id = s.house!.floors[k]!;
      byMaterial.set(id, (byMaterial.get(id) ?? 0) + v);
    }
    if (plan.porch?.tiles.has(w.tile(x, y))) open[0] += PORCH_DEEP * h;
  }
  const cube = METERS ** 3;
  const total = walls[0] + roof[0];
  const floors = tiles.map(([x, y]) => w.structureAt(x, y)!.house!.floors.length);
  const [least, most] = [Math.min(...floors), Math.max(...floors)];

  const { features } = base0;
  const craft = plan.craft ? crafts[plan.craft] : undefined;
  if (body) base0.title = rule.look === 'desert' ? (body.stuff === 'mud' ? 'Hliněná mešita' : 'Mešita') : body.stuff === 'stone' ? 'Kostel' : 'Kaple';
  else if (plan.shed) base0.title = 'Kůlna';
  else if (plan.palazzo) base0.title = `${rule.look === 'desert' ? 'Islámská' : 'Renesanční'} věž${craft ? `, ${lower(craft.name)}` : ''}`;
  else if (craft) base0.title = craft.name;
  else if (plan.grand) base0.title = `Palác, ${lower(rule.name)}`;
  base0.size.push(['Zastavěná plocha', area(ground)], ['Podlaží', least === most ? `${most}` : `${least} až ${most}`], ['Výška hřebene', meters(peak - base)]);
  base0.volume = { total: total * cube, floors: walls[0] * cube, roof: roof[0] * cube, open: open[0] * cube };

  // Slohy a materiály.
  const share = [...byMaterial].sort((a, b) => b[1] - a[1]);
  base0.style.push(['Materiál', share.map(([id, v]) => `${lower(materials[id]!.name)} ${Math.round((v / walls[0]) * 100)} %`).join(', ')]);
  const paint = main.house!.plaster;
  if (rule.plaster && !plan.shed) base0.style.push(['Omítka', paint === undefined ? 'vybral si dům' : paint === NO_PLASTER ? 'žádná' : lower(plasters[paint]?.name ?? 'vybral si dům')]);
  base0.style.push(['Střecha', lean ? 'pultová, stoupá ke zdi' : list(plan.parts.filter((p) => !(plan.craft === 'vetrny_mlyn' && p.n === top)).map((p) => (p.free >= 0 ? (roofedTower(plan) ? 'věžní, s římsou' : 'věžní plošina') : rule.rank === 'church' && p.tower ? 'věžní' : ROOFS[p.shape])))]);
  const covers = list(plan.parts.filter((p) => !p.tower && !p.annex && !isFlat(p.shape)).map((p) => w.rules.houses.roofings[plan.shed ? 'sindel' : roofingOf(w.rules, w.structureAt(...p.tiles[0]!)!.house!)].name.toLowerCase()));
  if (covers && rule.look !== 'desert' && plan.craft !== 'vetrny_mlyn') base0.style.push(['Krytina', covers]);
  const panes = [...m.marks.keys()].filter((k) => k.startsWith('okno:')).map((k) => WINDOWS[k.slice(5)] ?? k.slice(5));
  if (panes.length > 0) base0.style.push(['Okna', list(panes)]);
  const water = waterStyle(w, tiles);
  if (water) base0.style.push(['Sloh u vody', WATER[water]]);

  // Zvláštnosti, od těch, které dům určují.
  if (craft) features.push(`Řemeslo: ${lower(craft.name)} (${craft.look})`);
  if (body?.stuff === 'mud' && rule.look === 'desert') features.push(`Sahelský sloh: ${SAHEL[sahelKind(plan.unit)]}`);
  else if (body && body.stuff !== 'stone') features.push(capital(CHAPELS[body.stuff][chapelKind(plan.unit)]), ...(body.aisles > 0 ? [['', 'Trojlodní', 'Pětilodní'][body.aisles]!] : []));
  else if (body) features.push(['Jednolodní', 'Trojlodní', 'Pětilodní'][body.aisles]!);
  if (plan.shed) features.push('Prkenné stěny, vrata a žádná okna');
  if (lean) features.push('Opírá se o hradbu nebo vyšší dům');
  if (w.viaductAt(x0, y0)) features.push('Stojí na mostě');
  const towers = plan.parts.filter((p) => p.tower).length;
  if (towers > 0 && m.marks.has('jehlan') && rule.look === 'castle') features.push(capital(CHURCH_TOWERS[towerKind(plan.unit)]));
  if (towers > 0) features.push(towers === 1 ? 'Věž' : `Věže: ${towers}`);
  const shore = new Set(tiles.flatMap(([x, y]) => w.structureAt(x, y)!.house!.shore?.map((e) => e.kind) ?? []));
  if (shore.has('kolo')) features.push('Mlýnské kolo');
  if (shore.has('molo')) features.push('Molo');
  if (shore.has('lavka')) features.push('Lávka přes vodu');
  if (shore.has('rybnik')) features.push('Molo s pramicí na rybníku');
  if (plan.porch) features.push(`Podloubí k náměstí, ${tilesText(plan.porch.tiles.size)}`);
  if (plan.ways.length > 0) features.push('Průjezd na nádvoří');
  if (tiles.some(([x, y]) => [0, 1, 2, 3].some((d) => plan.court(x, y, d)))) features.push('Nádvoří');
  const cuts = tiles.flatMap(([x, y]) => (w.structureAt(x, y)!.house!.cuts ?? []).map((c) => ({ c, look: lookOf(c, rule, materialAt(w, x, y, c.k), plan.unit) })));
  if (cuts.length > 0) {
    const extras = new Set<CutExtra>(cuts.flatMap(({ c }) => [...extrasOf(c, rule, plan.unit)]));
    features.push(`Lodžie, bloků ${cuts.length}: ${list(cuts.map(({ look }) => lower(CUT_LOOKS[look])))}${extras.size > 0 ? `; ${list([...extras].map((e) => (e === 'balkon' ? 'balkon' : lower(CUT_EXTRAS[e]))))}` : ''}`);
  }
  for (const id of m.marks.keys()) if (id.startsWith('prvek:')) features.push(DETAIL.get(id.slice(6))!.name);
  for (const [id, name, counted] of DRAWN) { const n = m.marks.get(id) ?? 0; if (n > 0) features.push(counted && n > 1 ? `${name}: ${n}` : name); }
  const made = tiles.reduce((n, [x, y]) => n + (w.structureAt(x, y)!.house!.doors?.filter((d) => !noDoor(d.kind)).length ?? 0), 0);
  if (made > 0) features.push(`Ručně umístěné dveře: ${made}`);
  return base0;
}

/** Ohně na ochozech čtverců. */
function fires(w: World, tiles: [number, number][]): string[] {
  const n = tiles.filter(([x, y]) => hasClutter(w, w.tile(x, y))).reduce((k, [x, y]) => k + [0, 1, 2, 3].filter((d) => { const kind = w.clutter.get(slotKey(w, x, y, d)); const r = kind === undefined ? undefined : w.rules.clutter.items[kind]; return r?.rampart && !r.climb; }).length, 0);
  const stairs = tiles.reduce((k, [x, y]) => k + [0, 1, 2, 3].filter((d) => climbKind(w, x, y, d)).length, 0);
  return [...(stairs > 0 ? [`Schodiště na ochoz: ${stairs}`] : []), ...(n > 0 ? [`Ohně na ochozu: ${n}`] : [])];
}

function surveyFort(w: World, x0: number, y0: number): Survey {
  const s = w.structureAt(x0, y0)!;
  const rule = w.rules.walls[s.kind]!;
  const cube = METERS ** 3;
  const solid = (v: number): Survey['volume'] => ({ total: v * cube, floors: v * cube, roof: 0, open: 0 });
  const style: [string, string][] = [['Materiál', lower(rule.name)]];
  const strength: [string, string] = ['Pevnost', `${strengthOf(rule, s.type, s)}`];
  if (s.type === 'wall') {
    // Úsek hradby: všechno, co na sebe navazuje a je stejné.
    const seen = new Set([w.tile(x0, y0)]);
    const tiles: [number, number][] = [[x0, y0]];
    let length = 0;
    for (const [x, y] of tiles) {
      const on = links(w, x, y);
      length += on.reduce((n, l, d) => n + (l ? (d % 2 ? Math.SQRT1_2 : 0.5) : 0), 0) || rule.widths[s.thick]!;
      on.forEach((l, d) => {
        const [i, j] = [x + [1, 1, 0, -1, -1, -1, 0, 1][d]!, y + [0, 1, 1, 1, 0, -1, -1, -1][d]!];
        const o = l ? w.structureAt(i, j) : null;
        if (o?.type !== 'wall' || o.kind !== s.kind || o.thick !== s.thick || o.high !== s.high || !o.gallery !== !s.gallery || (o.inner === undefined) !== (s.inner === undefined) || !o.crenel !== !s.crenel || !o.loops !== !s.loops || o.merlon !== s.merlon || o.level !== s.level || o.ruined !== s.ruined || seen.has(w.tile(i, j))) return;
        seen.add(w.tile(i, j));
        tiles.push([i, j]);
      });
    }
    // Zarovnaná hradba je v údolí vyšší, do objemu se počítá průměr.
    const highs = tiles.map(([x, y]) => riseOf(rule, s.high) + crestMiddle(w, x, y) - footMiddle(w, x, y));
    const [low, tall, high] = [Math.min(...highs), Math.max(...highs), highs.reduce((a, b) => a + b, 0) / highs.length];
    const culverts = tiles.filter(([x, y]) => w.structureAt(x, y)!.culvert).length;
    return {
      title: s.ruined ? 'Trosky hradby' : 'Úsek hradby', tiles: [...seen],
      size: [['Délka', meters(length)], ['Výška', tall - low < 0.05 ? meters(tall) : `${meters(low)} až ${meters(tall)}`], ...(s.level === undefined ? [] : [['Vršek', 'zarovnaný'] as [string, string]]), ['Tloušťka', meters(rule.widths[s.thick]!)], strength],
      style: [...style, ['Provedení', `${HEIGHTS[s.high]}, ${THICKNESS[s.thick]}`]],
      features: [...(s.ruined ? [] : [...(s.inner !== undefined ? ['Dřevěný ochoz za zdí'] : s.gallery ? ['Dřevěný ochoz na konzolách'] : s.thick > 0 ? ['Ochoz'] : []), ...(postsAt(w, ...tiles[0]!) ? [`Na čtverci ochozu místo pro ${postsAt(w, ...tiles[0]!)!.length}`] : []), ...(hasMerlons(rule, s) ? [`Cimbuří ${MERLONS[merlonOf(rule, s)]}`] : s.crenel ? ['Cimbuří'] : []), ...(s.loops ? ['Střílny'] : [])]), ...(culverts > 0 ? [`Propustky: ${culverts}`] : []), ...fires(w, tiles)],
      volume: s.ruined ? null : solid(length * high * rule.widths[s.thick]!),
    };
  }
  const tiles = footprint(s.type, s.size, s.dir).map(([a, b]): [number, number] => [x0 - s.at[0] + a, y0 - s.at[1] + b]);
  const own = tiles.map(([x, y]) => w.tile(x, y));
  const round = isRound(rule, s);
  const disc = (r: number): number => (round ? Math.PI * r ** 2 : (2 * r) ** 2);
  const roofed = hasRoof(rule, s);
  if (s.type === 'tower') {
    const high = s.ruined ? towerHeight(rule, s.size) : towerTop(w, x0, y0) - groupBase(w, x0, y0);
    const r = s.size === 2 ? BIG_R : TOWER_R;
    return {
      title: s.ruined ? 'Trosky věže' : 'Věž', tiles: own, size: [['Půdorys', tilesText(own.length)], ['Výška', meters(high)], [round ? 'Průměr' : 'Šířka', meters(2 * r)], strength],
      style: [...style, ['Provedení', `${TOWERS[s.size]}, ${round ? 'kulatá' : 'hranatá'}`], ['Střecha', roofed ? 'má' : 'plošina bez střechy']],
      features: s.ruined ? [] : [...(hasMerlons(rule, s) ? [`Cimbuří ${MERLONS[merlonOf(rule, s)]}`] : []), ...(roofed ? [] : ['Dřevěný poklop na plošině']), ...fires(w, tiles)], volume: s.ruined ? null : solid(disc(r) * high),
    };
  }
  const g = gateSize(rule, s);
  const lead = w.structureAt(tiles[0]![0], tiles[0]![1]);
  const water = isWaterGate(s);
  const bodyTiles = water ? tiles.length : tiles.filter(([x, y]) => isPassage(w.structureAt(x, y)!)).length;
  const towers = water ? 0 : tiles.length - bodyTiles;
  return {
    title: 'Brána', tiles: own, size: [['Půdorys', tilesText(own.length)], ['Výška', meters(g.top)], ['Šířka průjezdu', meters(2 * g.opening)], ['Výška průjezdu', meters(g.clear)], strength],
    style: [...style, ['Provedení', GATES[s.size]!], ...(s.size === 1 || s.size === 2 ? [['Střecha', roofed ? 'má' : 'nemá'] as [string, string]] : [])],
    features: [lead?.open ? 'Otevřená' : 'Zavřená', ...(towers > 0 ? [`Věže po stranách: ${towers}`] : []), ...(water && s.walkway ? ['Lávka na vratech'] : []), ...fires(w, tiles)],
    volume: solid(2 * g.depth * (bodyTiles * g.top - 2 * g.opening * g.clear) + towers * disc(TOWER_R) * towerHeight(rule, 0, s.high === TALL)),
  };
}

/** Popíše stavbu na čtverci; null, když tam žádná není. */
export function survey(w: World, x: number, y: number): Survey | null {
  if (!w.isLand(x, y)) return null;
  const s = w.structureAt(x, y);
  if (s?.type === 'house') return surveyHouse(w, x, y);
  if (s && s.type !== 'bridge') return surveyFort(w, x, y);
  if (s) return { title: 'Padací most', tiles: [w.tile(x, y)], size: [['Půdorys', tilesText(1)]], style: [['Provedení', s.size === 1 ? 've výšce ochozu' : 've výšce terénu']], features: [s.open ? 'Spuštěný' : 'Zvednutý'], volume: null };
  const v = w.viaductAt(x, y);
  if (!v) return null;
  const rule = w.spanRule(v);
  const houses = new Set(spanTiles(rule, v).flatMap(([i, j]) => { const o = w.structureAt(i, j); return o?.type === 'house' ? [o.house!.unit] : []; })).size;
  return {
    title: v.end ? (v.end.look === 'molo' ? 'Molo' : 'Nedokončený most') : 'Most', tiles: spanTiles(rule, v).filter(([i, j]) => w.isLand(i, j)).map(([i, j]) => w.tile(i, j)),
    size: [['Délka', meters(v.len)], ['Šířka cesty', meters(2 * tierHalf(rule, v, 0))], ['Výška nad terénem', meters(spanHeight(w, rule, v))], ...(Math.abs(v.ha - v.hb) > 0.01 ? [['Stoupání', meters(Math.abs(v.ha - v.hb))] as [string, string]] : [])],
    style: [['Druh', rule.name], ...(rule.material === 'stone' ? [['Patra oblouků', `${v.tiers}`] as [string, string]] : [])],
    features: [...(rule.roof ? ['Krytý šindelovou střechou'] : []), ...(v.draw >= 0 ? [`Padací díl, ${v.open ? 'spuštěný' : 'zvednutý'}`] : []), ...v.towers.map((t) => `Mostní věž, ${TOWER_HEIGHTS[t.high]}, ${meters(towerSizeOf(rule, v, t.high).top)}`), ...(houses > 0 ? [`Domy na mostě: ${houses}`] : [])],
    volume: null,
  };
}
