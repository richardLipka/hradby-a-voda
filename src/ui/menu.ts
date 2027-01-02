import { libraryOptions } from './library';
import { templateCost } from '../sim/templates';
import type { Harvest } from '../sim/harvest';
import type { QuayWish } from '../sim/quays';
import { type Trim, type MoatSide, type MoundForm, sealingSoil, type Terraces } from '../sim/shaping';
import { LEVEL_H, MAX_LEVEL, MAX_WALK_STEP, MIN_LEVEL } from '../sim/constants';
import { ANGLES, DEFAULT_MOSAIC, type Mosaic, mosaicImage, mosaicOf, mosaicPeriod, type Net, NETS, randomMosaic, sameMosaic, type Tint, TINTS } from '../sim/mosaic';
import type { Fire } from '../sim/fire';
import { detailsOf } from '../sim/details';
import { evaporationAt, hasForestShape, type Roofing, ROOFINGS, type Rules, SEASONS, type SoilRule, type StructureType, type WallRule } from '../sim/rules';
import { type BuildSpec, type Command, World } from '../sim/world';
import { download } from '../storage';
import { clock, skyAt } from '../sim/day';
import { isWicket } from '../sim/clutter';
import type { Land } from '../sim/rules';
import { badges, clutterCatalog, CROP, picture } from './clutterCatalog';
import { type Camp, CAMPS, tentsOf } from '../sim/camp';
import { craftText, NO_CRAFT } from '../sim/crafts';
import { floorCost, floorsText, NO_PLASTER, CUT_EXTRAS, CUT_LOOKS, shapesOf, type CutExtra, type CutLook, type VineKind, VINES, ARBOR } from '../sim/houses';
import { INNER_AUTO } from '../sim/innerWalk';
import { type Merlon, MERLONS, hasMerlons, merlonOf, BATTLEMENT, DOOR_AUTO, DOOR_NONE, isFort, costOf, GATES, HEIGHTS, strengthOf, THICKNESS, TOWERS, WATER_GATE, canRoof, canCrenel, canGallery, canLoops, GATE_HEIGHTS, levelsOf, TALL, WALL_HEIGHTS, wallExtras } from '../sim/walls';
import { bridgeTowerCost, TOWER_HEIGHTS } from '../sim/viaducts';
import { el } from './dom';
import { type FilesHost, loadDialog, saveDialog } from './filesDialog';
import { auto, check, chips, image, pair, range, segments, select } from './fields';
import { toolIcon } from './icons';
import { MASSIF_RADIUS, massifOf } from '../sim/massif';
import { massifOptions } from './massifOptions';
import { pics, picture as pic } from './pictures';
import { soilEditor } from './soilEditor';
import { wallEditor } from './wallEditor';
import { unitEditor } from './unitEditor';
import { careOf, type UnitTuning } from '../sim/army/tuning';
import { type ToolId, TOOL_GROUPS, toolInfo, TOOLS, type ToolSettings, CROWNS, WALKS } from './tools';

import { bindHistory } from './history';
import type { Water } from '../sim/water';
import type { Climate } from '../sim/world';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
export const num = (v: number, digits = 1): string => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toLocaleString('cs-CZ', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
const PANELS_KEY = 'hradby-panely';
const ARROWS_KEY = 'hradby-sipky';
const DRAWINGS_KEY = 'hradby-kresba';
/** Natočení na křivé síti, kde světové strany neplatí. */
const ACROSS: [number | null, string][] = [[null, 'samo'], [1, 'napříč']];

/** Volba mostní věže v seznamu druhů mostů. */
const TOWER = '#vez';

/** Pravidlo, které není potřeba mít pořád na očích; skládá se pod Tipy. */
export const tip = (text: string): HTMLElement => el('p', { className: 'tip' }, text);
/** Cena nebo pevnost; drží se dole na kraji panelu. */
export const costLine = (text: string): HTMLElement => el('p', { className: 'cost' }, text);

export const levelsText = (v: number): string => `${v} ${v === 1 ? 'úroveň' : v < 5 ? 'úrovně' : 'úrovní'}`;
const signed = (v: number): string => String(v).replace('-', '−');
const roof = (byItself: string, value: boolean | null, set: (v: boolean | null) => void): HTMLElement => segments<boolean | null>('Střecha', value, pics<boolean | null>('strecha', [[null, byItself], [true, 'ano'], [false, 'ne']]), set);

/** Nástroje, které před provedením ukazují budoucí tvar terénu. */
export const SHAPERS: ToolId[] = ['hill', 'massif', 'gully', 'moat', 'trim', 'fill', 'terrace'];
const MAX_RADIUS = 15;

/** Kousek mozaiky do ovládání; tiles je šířka náhledu ve čtvercích. */
function swatch(m: Mosaic, w: number, h: number, tiles: number): HTMLCanvasElement {
  const c = el('canvas', { width: w, height: h });
  paintSwatch(c, m, tiles);
  return c;
}
function paintSwatch(c: HTMLCanvasElement, m: Mosaic, tiles: number): void {
  const N = 192;
  const tile = el('canvas', { width: N, height: N });
  tile.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(mosaicImage(m, N)), N, N), 0, 0);
  const g = c.getContext('2d')!;
  const [w, h] = mosaicPeriod(m).map((v) => (v * c.width) / tiles) as [number, number];
  g.imageSmoothingQuality = 'high';
  // Hvězda je uprostřed náhledu.
  for (let y = c.height / 2 - Math.ceil(c.height / 2 / h) * h; y < c.height; y += h) for (let x = c.width / 2 - Math.ceil(c.width / 2 / w) * w; x < c.width; x += w) g.drawImage(tile, x, y, w + 0.5, h + 0.5);
}


/** Části ovládání, které některá mapa ještě neumí. Nástroje se jmenují jako ToolId. */
export type Part = ToolId | 'ruined' | 'waterGate' | 'span' | 'mosaic' | 'quay' | 'towerDoor' | 'wildGully' | 'kinds' | 'stock' | 'time' | 'season' | 'walk' | 'arrows' | 'drawings';

type PanelName = 'sky' | 'mapa' | 'krivost' | 'layout' | 'water' | 'tips' | 'more' | 'tune';

/** Stránka, která menu používá: klasická hra, nebo město na křivé síti. */
export interface MenuHost {
  readonly rules: Rules;
  /** Svět, ze kterého si panely čtou pravidla, ceny a zásoby. */
  readonly world: World;
  readonly climate: Climate;
  readonly water: Water;
  /** Požár; null, dokud nic nehořelo. */
  readonly fire: Fire | null;
  /** Křivá síť; má vlastní nástroje a místo světových stran natočení napříč. */
  readonly net: boolean;
  /** Proč část ovládání nejde použít; null = jde. Nedostupné věci zůstanou v menu vidět zašedlé. */
  lacks(part: Part): string | null;
  command(c: Command): void;
  setClimate(change: Partial<Climate>): void;
  /** Kolik úrody na mapě zbývá. */
  harvest(): Harvest;
  toolChanged(): void;
  speedChanged?(speed: number): void;
  history(what: 'undo' | 'redo'): void;
  reset(): void;
  pickMap(id: string): void;
  /** Uložení a načtení rozehraného. */
  files: FilesHost;
  walk(): void;
  /** Odchod na úvodní stránku; false = stránka se nejdřív zeptá. */
  leaving(): boolean;
  setArrows(on: boolean): void;
  setDrawings(on: boolean): void;
  readonly canFlip: boolean;
  flip(): void;
  readonly chosen?: boolean;
  readonly gauges?: number;
  clearGauges?(): void;
  inspectOptions?(box: HTMLElement): void;
  unitOptions?(box: HTMLElement): void;
  keepSoils?(soils: Record<string, SoilRule>): void;
  keepWalls?(walls: Record<string, WallRule>): void;
  keepUnits?(units: UnitTuning): void;
}

/** Kam vítr fouká, v pořadí DIRS. */
const WIND_TO = [['→', 'na východ'], ['↘', 'na jihovýchod'], ['↓', 'na jih'], ['↙', 'na jihozápad'], ['←', 'na západ'], ['↖', 'na severozápad'], ['↑', 'na sever'], ['↗', 'na severovýchod']] as const;

/** Lišta, nástroje, jejich nastavení, počasí, voda a dialogy. Jedna změna tady platí v klasické hře i na křivé síti. */
export class Menu {
  readonly s: ToolSettings = {
    lake: { way: 'edge', level: 1, radius: 3, depth: 3 }, fire: 'light',
    hill: { radius: 6, height: 4, flat: 0, form: 'cone', valley: false },
    massif: massifOf('mountain'),
    gully: { depth: 2, width: 2, wild: 0.4, branches: 1, seed: 1, spring: true },
    moat: { depth: 2, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: 'ubity_jil' },
    trim: { reach: 4, side: 'low', whole: true },
    fill: { level: null, keep: true, all: true },
    terraceHigh: 1,
    terrace: { level: null, steps: 3, axis: 'auto', rise: null, walls: 'need', ramp: true },
    eraseClutter: false, unitMode: 'lead', unitKind: '', unitMarks: false, unitSide: 0, unitRank: 1, unitSquad: false, unitSpot: false, unitRange: false, unitCharge: false, unitPlunder: false, wholePart: true, quay: 'auto', quayLevel: null,
    walk: 'none', align: false, crenel: false, merlon: null, loops: false,
    camp: null, campTent: 'stan_gotika', campMode: 'pitch', campTurn: null, campGear: true,
    libraryPick: null, libraryTurn: 0, libraryFreeze: true,
    tool: 'inspect', houseDrag: 'rect', road: 'pesina', mosaic: DEFAULT_MOSAIC, clutterMode: 'one', clutterKind: 'lavicka', cropMode: 'one', cropKind: 'psenice', vine: null, clutterTags: [], clutterLand: null, clutterTurn: 0, clutterDensity: 0.7, clutterGroups: [], cutLook: null, cutExtras: null, houseBig: false, housePlaster: null, housePaint: false, spanEnd: null, houseCraft: null, houseRoofing: null, houseDetails: null, houseQuoins: null, houseTall: null, doorKind: 'dvere', doorShape: null, brush: 1, level: null, step: 1, species: [], treeKind: 'broadleaf', treeWater: false, treeSize: null, treeShrink: 0.2, treeForest: false, treeState: 'alive', ruined: false, houseStyle: '', houseMaterial: 'hrazdeni', eraseWhole: false, rate: 0.6, soil: '', free: true, wallKind: 'kamen', fortAuto: true, fortKind: 'kamen', thick: 1, high: 1, towerSize: 0, towerRound: true, towerDoor: DOOR_AUTO, spanKind: 'kamenny', bridgeTower: false, bridgeTowerHigh: 0, bridgeSize: null, bridgeDir: null, gateSize: 1, gateThick: 1, gateHigh: 1, gateWalkway: false, towerRoof: null, gateRoof: null, bridgeTowerRoof: null, gateDir: null };
  speed = 1;
  private ready = false;
  private clock: { text: HTMLElement; hour: HTMLInputElement } | null = null;
  readonly arrows = el('input', { type: 'checkbox', checked: readOn(ARROWS_KEY), onchange: () => this.setArrows(this.arrows.checked) });
  readonly drawings = el('input', { type: 'checkbox', checked: readOn(DRAWINGS_KEY), onchange: () => this.setDrawings(this.drawings.checked) });
  private readonly panels: Record<PanelName, boolean> = { sky: true, mapa: false, krivost: true, layout: false, water: false, tips: false, more: false, tune: false, ...readPanels() };
  /** Přizpůsobí tlačítka Zpět a Znovu tomu, jestli je co vracet. */
  readonly showHistory: ReturnType<typeof bindHistory>;

  constructor(private readonly host: MenuHost, tool: ToolId) {
    const { rules } = host;
    this.s.clutterGroups = Object.keys(rules.clutter.groups);
    this.s.cropKind = Object.keys(rules.clutter.crops)[0]!;
    this.s.soil = Object.keys(rules.soils)[1] ?? Object.keys(rules.soils)[0]!;
    this.s.species = Object.keys(rules.trees).slice(0, 1);
    if (this.lacks('span')) this.s.spanKind = null;
    if (this.lacks('quay')) this.s.quay = 'off';
    this.showHistory = bindHistory($<HTMLButtonElement>('undo'), $<HTMLButtonElement>('redo'), (what) => host.history(what));
    this.build();
    this.setTool(tool);
    this.setSpeed(1);
  }

  private get rules(): Rules { return this.host.rules; }
  private get world(): World { return this.host.world; }
  private get net(): boolean { return this.host.net; }
  private command(c: Command): void { this.host.command(c); }
  private lacks(part: Part): string | null { return this.host.lacks(part); }

  /** Mapa je načtená, nebo je jiná: překreslí všechno, co se podle ní řídí. */
  refresh(): void { this.ready = true; this.refreshWeather(); this.refreshOptions(); }

  private build(): void {
    const { host } = this;
    for (const { name, tools } of TOOL_GROUPS) {
      const group = el('div', { role: 'group', ariaLabel: name }, el('h2', {}, name), ...tools.map((id) => {
        const t = toolInfo(id);
        const why = this.lacks(id);
        const b = el('button', { disabled: why !== null, title: why === null ? (t.key ? `${t.name} (klávesa ${t.key})` : t.name) : `${t.name}: ${why}`, onclick: () => this.setTool(id) }, toolIcon(id), el('span', {}, t.name), ...(t.key ? [el('kbd', {}, t.key)] : []));
        b.dataset.tool = id;
        return b;
      }));
      $('tools').append(group);
    }
    for (const [v, label] of [[0, '⏸'], [1, '1×'], [2, '2×'], [4, '4×']] as const) {
      const b = el('button', { onclick: () => this.setSpeed(v), title: v === 0 ? 'Pozastavit (mezerník)' : `Rychlost ${label}` }, label);
      b.dataset.speed = String(v);
      $('speed').append(b);
    }
    $('reset').onclick = () => { $('reset').blur(); host.reset(); };
    const map = $<HTMLSelectElement>('map');
    map.onchange = () => { host.pickMap(map.value); map.blur(); };
    const off = (e: HTMLElement, why: string | null): void => { if (why === null) return; e.title = why; (e as HTMLButtonElement).disabled = true; };
    $('walk').onclick = () => { $('walk').blur(); host.walk(); };
    off($('walk'), this.lacks('walk'));
    $('save').onclick = () => void saveDialog(host.files);
    $('load').onclick = () => void loadDialog(host.files);
    addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.code !== 'KeyS' && e.code !== 'KeyO')) return;
      e.preventDefault();
      if (e.repeat || document.pointerLockElement || $<HTMLDialogElement>('dialog').open) return;
      void (e.code === 'KeyS' ? saveDialog : loadDialog)(host.files);
    });
    $('home').onclick = (e) => { if (!e.ctrlKey && !e.metaKey && !host.leaving()) e.preventDefault(); };
    $('help').onclick = () => this.helpDialog();
    off(this.drawings, this.lacks('drawings'));
    off(this.arrows, this.lacks('arrows'));
    $('sky').append(el('label', { title: this.lacks('drawings') ?? 'Tašky, zdivo, dřevo, skály a půdy nakreslené na povrchu (Shift + T)' }, this.drawings, ' Kreslené povrchy (Shift + T)'));
    $('water').append(el('label', { title: this.lacks('arrows') ?? 'Zapnout nebo vypnout šipky (T)' }, this.arrows, ' Šipky toku (klávesa T)'), el('dl', { id: 'ledger' }), el('div', { id: 'waterBox', className: 'sidebox waterbox' }));
    for (const name of ['sky', 'water', 'krivost', 'layout', 'mapa'] as const) {
      const d = $<HTMLDetailsElement>(name);
      d.open = this.panels[name];
      d.ontoggle = () => { this.keepPanel(name, d.open); if (name === 'water' && this.ready) this.refreshStats(); };
    }
    const free = $<HTMLInputElement>('free');
    const showFree = (): void => { document.body.classList.toggle('free', this.s.free); };
    free.checked = this.s.free;
    free.onchange = () => { this.s.free = free.checked; showFree(); free.blur(); };
    const noStock = this.lacks('stock');
    if (noStock) { free.disabled = true; free.parentElement!.title = noStock; }
    showFree();
    $('hintClose').onclick = () => { $('hint').hidden = true; };
    $('about').onclick = () => { $('about').blur(); $('hint').hidden = !$('hint').hidden; };
    // Horní lišta se v úzkém okně zalomí a panely pod ní uhnou.
    new ResizeObserver(() => document.documentElement.style.setProperty('--top', `${$('top').offsetHeight + 18}px`)).observe($('top'));
  }

  setTool(id: ToolId): void {
    const why = this.lacks(id);
    if (why !== null) { this.toast(`${toolInfo(id).name}: ${why}.`); return; }
    this.s.tool = id;
    this.host.toolChanged();
    for (const b of $('tools').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    this.refreshOptions();
  }

  setSpeed(v: number): void {
    this.speed = v;
    this.host.speedChanged?.(v);
    for (const b of $('speed').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.speed === String(v)));
  }

  setArrows(on: boolean): void {
    if (this.lacks('arrows')) return;
    this.arrows.checked = on;
    this.host.setArrows(on);
    try { localStorage.setItem(ARROWS_KEY, on ? '1' : '0'); } catch { /* bez úložiště volba platí do zavření stránky */ }
  }

  setDrawings(on: boolean): void {
    if (this.lacks('drawings')) return;
    this.drawings.checked = on;
    this.host.setDrawings(on);
    try { localStorage.setItem(DRAWINGS_KEY, on ? '1' : '0'); } catch { /* bez úložiště volba platí do zavření stránky */ }
  }

  /** Seznam map v liště. */
  showMaps(groups: [string, [string, string][]][], now: string): void {
    const e = $<HTMLSelectElement>('map');
    e.replaceChildren(...groups.filter(([, maps]) => maps.length > 0).map(([label, maps]) => {
      const g = el('optgroup', { label });
      g.append(...maps.map(([id, name]) => el('option', { value: id }, name)));
      return g;
    }));
    e.value = now;
  }
  showHint(text: string): void { $('hintText').textContent = text; $('hint').hidden = false; }

  /** Patří stisk zkratkám? Pole na psaní, otevřený dialog a posuvník se šipkami si klávesy nechají. */
  static listens(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey || $<HTMLDialogElement>('dialog').open) return false;
    const t = e.target as HTMLElement;
    if (t.matches?.('select, input:not([type="range"]):not([type="checkbox"])')) return false;
    return !(t.matches?.('input') && /^(Arrow|Home|End|Page|Space|Enter)/.test(e.code));
  }

  /** Společné zkratky; true = klávesa něco udělala. */
  key(e: KeyboardEvent): boolean {
    const { s } = this;
    if (e.code === 'KeyV') { if (!this.lacks('walk')) this.host.walk(); return true; }
    // Y a Z jsou na české klávesnici prohozené, platí písmeno na klávese.
    const code = /^[yz]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code;
    const tool = TOOLS.find((t) => t.key && (code === `Digit${t.key}` || code === `Key${t.key}`));
    if (tool) this.setTool(tool.id);
    else if (e.code === 'Space') { e.preventDefault(); this.setSpeed(this.speed === 0 ? 1 : 0); }
    else if (e.code === 'KeyR') this.host.reset();
    else if (e.code === 'KeyT') { if (e.shiftKey) this.setDrawings(!this.drawings.checked); else this.setArrows(!this.arrows.checked); }
    else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      const by = e.code === 'BracketRight' ? 1 : -1;
      if (s.tool === 'hill') s.hill.radius = Math.min(MAX_RADIUS, Math.max(1, s.hill.radius + by));
      else if (s.tool === 'massif') s.massif.radius = Math.min(MASSIF_RADIUS[1], Math.max(MASSIF_RADIUS[0], s.massif.radius + by));
      else s.brush = Math.min(7, Math.max(1, s.brush + by));
      this.refreshOptions();
    } else return false;
    return true;
  }

  private kinds(text: string, open: () => void): HTMLElement { const why = this.lacks('kinds'); return el('button', { disabled: why !== null, title: why ?? '', onclick: open }, text); }

  private lakeOptions(box: HTMLElement): void {
    const { lake } = this.s;
    box.append(
      segments<ToolSettings['lake']['way']>('Jak', lake.way, pics('jezero', [['edge', 'po okraj'], ['level', 'do výšky'], ['dig', 'vyhloubit']]), (v) => { lake.way = v; this.refreshOptions(); }),
      ...(lake.way === 'level' ? [range((v) => `Hladina: ${num(v)}`, lake.level, MIN_LEVEL * LEVEL_H, MAX_LEVEL * LEVEL_H, 0.1, (v) => { lake.level = v; })] : []),
      ...(lake.way === 'dig' ? [range((v) => `Poloměr: ${num(v)} čtv.`, lake.radius, 1.5, 8, 0.5, (v) => { lake.radius = v; }), range((v) => `Hloubka: ${levelsText(v)}`, lake.depth, 1, 8, 1, (v) => { lake.depth = v; }), el('p', {}, 'Klik vyhloubí jezero a hned ho napustí.')] : []));
  }

  /** Cesta se táhne jako hradba od místa k místu; dlažba a odstraňování jsou štětec. */
  layingRoad(): boolean { return this.s.tool === 'road' && this.s.road !== null && this.world.rules.roads[this.s.road]!.half !== null; }

  /** Volby stavby z panelu nástroje. */
  spec(type: StructureType): BuildSpec {
    const { s } = this;
    if (type === 'house') return { style: s.houseStyle, material: s.houseMaterial, big: s.houseBig, plaster: s.housePlaster ?? undefined, quoins: s.houseQuoins ?? undefined, tall: s.houseTall ?? undefined, craft: s.houseCraft ?? undefined, roofing: s.houseRoofing ?? undefined, details: s.houseDetails ?? undefined };
    if (type === 'bridge') return { ...(s.bridgeSize === null ? { auto: true } : { size: s.bridgeSize }), ...(s.bridgeDir === null ? {} : { dir: s.bridgeDir }) };
    const spec: BuildSpec = { kind: type === 'wall' || s.fortAuto ? s.wallKind : s.fortKind, auto: s.fortAuto, ...this.gateShape(type), size: type === 'tower' ? s.towerSize : s.gateSize };
    if (type === 'wall') Object.assign(spec, this.wallTrim(), s.align ? { align: true } : {});
    if (type === 'gate' && !s.fortAuto && s.gateDir !== null) spec.dir = s.gateDir;
    if (type === 'gate' && s.gateSize >= WATER_GATE) spec.walkway = s.gateWalkway;
    if (type === 'tower') { spec.round = s.towerRound; spec.door = s.towerDoor; }
    const roof = type === 'tower' ? s.towerRoof : type === 'gate' ? s.gateRoof : null;
    if (roof !== null) spec.roof = roof;
    if (s.merlon !== null) spec.merlon = s.merlon;
    return spec;
  }

  /** Ochoz, cimbuří a střílny z panelu hradby. */
  wallTrim(): { gallery: boolean; inner?: number; loops: boolean; crenel: boolean } {
    const { walk, loops, crenel } = this.s;
    return { gallery: walk !== 'none', ...(walk === 'inner' ? { inner: INNER_AUTO } : {}), loops, crenel };
  }

  /** Tloušťka a výška z panelu; brána má vlastní, jen když je nepřebírá z hradby. */
  private gateShape(type: StructureType): { thick: number; high: number } {
    const { s } = this;
    return type === 'gate' && !s.fortAuto ? { thick: s.gateThick, high: s.gateHigh } : { thick: s.thick, high: s.high };
  }

  /** Nastavení vzoru mozaiky s náhledem; vzory, které už na mapě leží, jdou převzít kliknutím. */
  private mosaicOptions(): HTMLElement[] {
    const { s } = this;
    const m = s.mosaic;
    const show = swatch(m, 240, 120, 2.5);
    show.className = 'mosaic';
    const set = (change: Partial<Mosaic>): void => { s.mosaic = mosaicOf({ ...s.mosaic, ...change }); paintSwatch(show, s.mosaic, 2.5); };
    const take = (o: Mosaic): void => { s.mosaic = o; this.refreshOptions(); };
    const laid = this.world.laidMosaics().map((l) => l.design);
    return [
      show,
      pair(
        el('button', { type: 'button', onclick: () => take(randomMosaic(Math.floor(Math.random() * 1e6), undefined, s.mosaic.size)) }, '🎲 Nový vzor'),
        el('button', { type: 'button', onclick: () => set({ seed: (s.mosaic.seed + 1) % 10000 }) }, 'Prohodit barvy'),
      ),
      ...(laid.length > 0 ? [el('div', { className: 'field' }, el('span', {}, 'Převzít vzor z mapy'), el('div', { className: 'laid' }, ...laid.map((o) => {
        const b = el('button', { type: 'button', title: `${NETS[o.net].name}, ${TINTS[o.tint].name}`, ariaLabel: `${NETS[o.net].name}, ${TINTS[o.tint].name}`, onclick: () => take(o) }, swatch(o, 80, 80, 1.6 * o.size));
        b.setAttribute('aria-pressed', String(sameMosaic(o, s.mosaic)));
        return b;
      })))] : []),
      this.fold('tune', 'Doladit vzor',
        select<Net>('Hvězdy', m.net, (Object.entries(NETS) as [Net, { name: string }][]).map(([id, n]) => [id, n.name] as const), (net) => { s.mosaic = mosaicOf({ ...s.mosaic, net }); this.refreshOptions(); }),
        select<Tint>('Barvy', m.tint, (Object.entries(TINTS) as [Tint, { name: string }][]).map(([id, t]) => [id, t.name] as const), (tint) => set({ tint })),
        range((v) => `Rozteč hvězd: ${num(v, 2)} čtv.`, m.size, 0.5, 4, 0.25, (size) => set({ size })),
        range((v) => `Ostrost hvězd: ${v}°`, m.angle, ANGLES[0], ANGLES[1], 1, (angle) => set({ angle })),
        range((v) => `Šířka pásků: ${Math.round(v * 100)} %`, m.strap, 0, 1, 0.05, (strap) => set({ strap })),
        ...(NETS[m.net].n >= 8 ? [segments('Propletení', m.depth, pics('propleteni', [[1, 'prosté'], [2, 'dvojité'], [3, 'husté']]), (depth) => set({ depth }))] : []),
      ),
    ];
  }

  refreshOptions(): void {
    // Při startu se nástroj vybírá dřív, než je načtená mapa.
    if (!this.ready) return;
    const { s } = this;
    const box = $('options');
    const same = box.dataset.tool === s.tool;
    const scroll = same ? box.scrollTop : 0;
    // Kdo ovládá panel klávesnicí, nesmí po překreslení přijít o místo.
    const name = (e: Element): string => `${e.tagName}${(e.closest('label') ?? e).textContent}`;
    const focus = same && document.activeElement?.matches('#options button, #options input[type="checkbox"]') ? name(document.activeElement) : null;
    box.dataset.tool = s.tool;
    this.fillOptions(box);
    const tips = [...box.querySelectorAll<HTMLElement>('.tip')].filter((p) => p.textContent);
    box.querySelectorAll('.tip').forEach((p) => p.remove());
    if (tips.length > 0) box.append(this.fold('tips', 'Tipy a pravidla', ...tips));
    const costs = [...box.querySelectorAll<HTMLElement>(':scope > .cost')];
    if (costs.length > 0) box.append(el('div', { className: 'costs' }, ...costs));
    box.scrollTop = scroll;
    if (focus) [...box.querySelectorAll<HTMLElement>('button, input[type="checkbox"]')].find((e) => name(e) === focus)?.focus({ preventScroll: true });
  }

  /** Skládací část panelu; jestli je otevřená, si pamatuje prohlížeč. */
  fold(name: PanelName, title: string, ...parts: HTMLElement[]): HTMLElement {
    const d = el('details', { open: this.panels[name], ontoggle: () => { if (d.open !== this.panels[name]) this.keepPanel(name, d.open); } }, el('summary', {}, title), ...parts);
    return d;
  }

  /** Ceny jako ikony surovin s počtem. */
  price(list: [string, number][]): string { return list.map(([r, n]) => `${this.rules.resources[r]?.icon ?? r} ${n}`).join('  ') || 'nic'; }

  /** Rozbalené části panelů; pamatuje si je prohlížeč. */
  keepPanel(name: PanelName, open: boolean): void {
    this.panels[name] = open;
    try { localStorage.setItem(PANELS_KEY, JSON.stringify(this.panels)); } catch { /* bez úložiště platí do zavření stránky */ }
  }

  private fillOptions(box: HTMLElement): void {
    const { s } = this;
    const { rules } = this.world;
    const t = toolInfo(s.tool);
    const again = (): void => this.refreshOptions();
    const kind = s.road === null ? null : rules.roads[s.road]!;
    const base = s.tool === 'tree' && s.vine ? 'Klikni ke zdi, hradbě nebo na loubí a popínavka tam zakoření.' : this.net && t.netHint ? t.netHint : t.hint;
    const hint = s.tool === 'road' ? (kind === null ? 'Táhni přes cestu nebo dlažbu a zmizí.' : kind.half === null ? 'Maluj štětcem. Dlažba vyplní celý čtverec a dojde až ke zdem domů.' : base)
      : s.tool === 'bridge' ? (s.bridgeTower ? 'Klikni na kterýkoli dílek hotového mostu. Dalším kliknutím bránu ve věži zavřeš nebo otevřeš.' : s.spanKind === null ? (this.net ? base : 'Klikni na příkop nebo mezi ochoz a věž. Dalším kliknutím most zvedneš nebo spustíš.') : 'Táhni z jednoho břehu na druhý.')
        : s.tool === 'house' && s.camp ? 'Klikni nebo táhni a postavíš stany, pravé tlačítko je bourá.'
        : s.tool === 'house' && this.repainting() ? 'Klikni na stojící domy nebo přes ně táhni. Změní se jen vzhled, podlaží nepřibude.' : base;
    box.replaceChildren(el('h2', {}, toolIcon(t.id), t.name, ...(t.key ? [el('kbd', { title: 'Klávesa nástroje' }, t.key)] : [])), ...(s.tool === 'inspect' && this.host.chosen ? [] : [el('p', {}, hint)]), tip(this.net && t.netHint ? '' : t.more ?? ''));
    if (s.tool === 'road') {
      const list = Object.entries(rules.roads);
      const set = (v: string): void => { s.road = v; again(); };
      const short = (n: string): string => { const v = n.replace(/^Náměstí: /, ''); return v[0]!.toUpperCase() + v.slice(1); };
      box.append(
        chips<string | null>('Cesty', s.road, list.filter(([, r]) => r.half !== null).map(([id, r]) => [id, short(r.name), r.color] as const), (v) => set(v!)),
        chips<string | null>('Náměstí a ulice', s.road, list.filter(([, r]) => r.half === null).map(([id, r]) => [id, short(r.name), r.color] as const), (v) => set(v!), (id) => (rules.roads[id!]!.look === 'mosaic' ? this.lacks('mosaic') : null)),
        segments<string | null>('', s.road, [[null, 'Odstranit cestu']], (v) => { s.road = v; again(); }),
        ...(kind?.quay ? [segments<QuayWish>('U vody', s.quay, pics('nabrezi', [['auto', 'nábřeží'], ['on', 'i na suchu'], ['off', 'podle terénu']]), (v) => { s.quay = v; again(); }, 3, (v) => (v === 'off' ? null : this.lacks('quay'))),
          ...(s.quay === 'off' ? [] : [auto('Výška nábřeží', 'podle břehu', s.quayLevel, 1, signed, MIN_LEVEL, MAX_LEVEL, (v) => { s.quayLevel = v; }), tip('Dlažba u vody se srovná a k vodě spadne kolmou zdí, prkna dřevěnou na kůlech. Kamenné věci na prkna nepatří. Od hotového nábřeží jde dláždit i dál do vody. Na šikmém břehu se rohy samy doplní do rovného kraje.')])] : []),
        tip('Dveře domů se obracejí k cestě a nejraději k náměstí. Velký městský dům s kamenným přízemím tam dostane podloubí.'));
    }
    if (s.tool === 'erase') box.append(segments('Mazat', s.eraseClutter, pics('mazat', [[false, 'všechno'], [true, 'jen vybavení']]), (v) => { s.eraseClutter = v; again(); }, 2, (v) => (v ? this.lacks('clutter') : null)));
    if (s.tool === 'erase' && !s.eraseClutter) box.append(segments('Domy bourat', s.eraseWhole, pics('bourat', [[false, 'po částech'], [true, 'celé']]), (v) => { s.eraseWhole = v; again(); }));
    if (t.brush && !this.layingRoad() && !(s.tool === 'tree' && s.vine)) box.append(range((v) => `Štětec: ${v === 1 ? '1 čtverec' : `šířka ${v}`}`, s.brush, 1, 7, 1, (v) => { s.brush = v; }, '[ ]'));
    if (kind?.look === 'mosaic' && s.tool === 'road') box.append(...this.mosaicOptions());
    if (s.tool === 'raise' || s.tool === 'lower') box.append(range((v) => `O kolik: ${levelsText(v)}`, s.step, 1, 5, 1, (v) => { s.step = v; }));
    if (s.tool === 'inspect') this.host.inspectOptions?.(box);
    if (SHAPERS.includes(s.tool)) this.shapeOptions(box);
    if (s.tool === 'clutter') this.clutterOptions(box);
    if (s.tool === 'crop') this.cropOptions(box);
    if (s.tool === 'measure') {
      const n = this.host.gauges ?? 0;
      box.append(tip('Výšky i hloubky jsou v úrovních terénu, 0 je těsně nad mořem.'),
        el('button', { disabled: n === 0, onclick: () => { this.host.clearGauges?.(); again(); } }, n === 0 ? 'Žádný vodočet zatím nestojí' : `Sebrat všechny vodočty (${n})`));
    }
    if (s.tool === 'level') box.append(auto('Úroveň', 'podle místa, kde začneš táhnout', s.level, 1, signed, MIN_LEVEL, MAX_LEVEL, (v) => { s.level = v; }));
    if (s.tool === 'tree') box.append(
      ...this.speciesPicker(check('Lesní tvar: holý kmen, malá koruna', s.treeForest, (v) => { s.treeForest = v; })),
      ...(s.vine !== null ? [] : [range((v) => `Velikost: ${['náhodná', 'nejmenší', 'menší', 'větší', 'největší'][v]!}`, s.treeSize === null ? 0 : s.treeSize + 1, 0, 4, 1, (v) => { s.treeSize = v === 0 ? null : v - 1; }),
      segments<ToolSettings['treeState']>('Stav', s.treeState, pics('stav', [['alive', 'živá'], ['dead', 'suchá'], ['stump', 'pařez']]), (v) => { s.treeState = v; }),
      this.fold('more', 'Další možnosti',
        range((v) => `Některé menší: ${v === 0 ? 'ne' : `až o ${v} %`}`, Math.round(s.treeShrink * 100), 0, 60, 5, (v) => { s.treeShrink = v / 100; }),
        check('Sázet i do vody', s.treeWater, (v) => { s.treeWater = v; }))]),
    );
    if (s.tool === 'soil') {
      const soils = Object.entries(rules.soils);
      if (!rules.soils[s.soil]) s.soil = soils[0]![0];
      const r = rules.soils[s.soil]!;
      box.append(
        chips('Druh', s.soil, soils.map(([id, o]) => [id, o.name.replace(' (nepropustný)', ''), o.color ?? '#86a251'] as const), (v) => { s.soil = v; again(); }),
        el('p', {}, r.soak === 0 ? 'Nepropustný: voda po něm jen stéká.' : `Vsákne ${num((r.soak * 60) / LEVEL_H, 2)} úrovně za minutu, pojme ${num(r.capacity / LEVEL_H, 2)}.`),
        ...(this.host.climate.soaking ? [] : [el('p', { className: 'warn' }, 'Vsakování je teď vypnuté, zapneš ho v panelu Počasí.')]),
        this.kinds('Upravit druhy povrchu…', () => this.soilDialog()));
    }
    if (s.tool === 'source') box.append(range((v) => `Vydatnost: ${num(v)} za sekundu`, s.rate, 0.1, 3, 0.1, (v) => { s.rate = v; }));
    if (s.tool === 'erase') box.append(el('p', {}, s.eraseClutter ? 'Klik smaže jednu lavičku, plot, člun nebo pole, i to, co si dům přidal sám: úvaziště, sudy, prádlo, loď nebo molo. Tažením zmizí víc věcí najednou, stavby, stromy a dlažba zůstanou.' : s.eraseWhole ? 'Jeden klik zbourá celý dům.' : s.brush > 1 ? 'Širší štětec strhává z domů jen horní patra.' : 'Klik na horní patro nebo střechu strhne podlaží, klik na zeď níž vyřízne lodžii. Lavice u zdi, lodě a prádlo se mažou zvlášť.'));
    if (s.tool === 'door') box.append(
      segments<ToolSettings['doorKind']>('Co na zeď přijde', s.doorKind, pics<ToolSettings['doorKind']>('dvere', [['dvere', 'Dveře'], ['dvirka', 'Dvířka'], ['vrata', 'Vrata'], ['okno', 'Okna'], ['slepa', 'Zazdít'], ['zadne', 'Bez dveří'], [null, 'Podle domu']]), (v) => { if (v !== s.doorKind) s.doorShape = null; s.doorKind = v; again(); }, 4),
      ...this.shapes(),
      ...(s.doorKind === 'slepa' ? [el('p', {}, 'Zeď v tomhle podlaží zůstane hladká, bez oken i dveří. Dalším kliknutím se vrátí.')] : s.doorKind === 'zadne' ? [el('p', {}, 'Na téhle zdi dveře nikdy nevzniknou, ani samy. Okna zůstanou.')] : s.doorKind === null ? [el('p', {}, 'Zruší tvou volbu a dům si o dveřích zase rozhodne sám.')] : []),
      tip('Klikni přímo na zeď v tom podlaží, kde mají dveře být. V patře k nim přibude balkon, u vrat trám s kladkou.'),
      tip('Uzavřené nádvoří hradu dostane průjezd samo. Když na zeď hradu dáš vrata, povede průjezd právě tudy.'));
    if (s.tool === 'loggia') box.append(
      segments<CutLook | null>('Tvar', s.cutLook, pics<CutLook | null>('lodzie', [[null, 'Podle domu'], ...(Object.entries(CUT_LOOKS) as [CutLook, string][])]), (v) => { s.cutLook = v; }, 3),
      check('Doplňky vybrat podle domu', s.cutExtras === null, (v) => { s.cutExtras = v ? null : []; again(); }),
      ...(s.cutExtras === null ? [] : [el('fieldset', {}, el('legend', {}, 'Doplňky'), ...(Object.entries(CUT_EXTRAS) as [CutExtra, string][]).map(([id, name]) => check(name, s.cutExtras!.includes(id), (on) => { s.cutExtras = on ? [...s.cutExtras!, id] : s.cutExtras!.filter((e) => e !== id); }, null, pic(`doplnek.${id}`))))]),
      tip('Oblouky a kružby jsou ze zdiva, trámy se vzpěrami ze dřeva. Sloupky a mříž umí obojí. Balkon a truhlíky dostane jen patro, přízemí se otevře až na ulici.'),
      tip('Podpěry sílí podle toho, kolik pater nesou. Vyříznout jde od kraje dovnitř a několik bloků vedle sebe se spojí. V přízemní lodžii bude mít dílnu řemeslník, když v domě nějaký je.'),
    );
    if (s.tool === 'house') this.houseOptions(box);
    if (s.tool === 'library') box.append(...libraryOptions({ rules: this.world.rules, s, again: () => this.refreshOptions(), toast: (t) => this.toast(t), price: (t) => `Cena: ${this.price(templateCost(this.world.rules, t.tiles))}` }));
    if (s.tool === 'unit') this.host.unitOptions?.(box);
    if (s.tool === 'lake') this.lakeOptions(box);
    if (s.tool === 'fire') this.fireOptions(box);
    if (s.tool === 'bridge') this.bridgeOptions(box);
    if (s.tool === 'tower' || s.tool === 'wall' || s.tool === 'gate') this.fortOptions(box, s.tool);
  }

  /** Tvary dveří nebo oken; výběr sleduje i střídání klikáním. */
  private shapes(): HTMLElement[] {
    const { s } = this;
    const list = Object.entries(shapesOf(s.doorKind));
    if (list.length === 0) return [];
    const window = s.doorKind === 'okno';
    return [segments<string | null>(window ? 'Tvar oken' : 'Tvar', s.doorShape, [[null, 'Podle domu', pic('auto')], ...list.map(([id, name]) => [id, name, pic(`${window ? 'okno' : 'tvar'}.${id}`)] as const)], (v) => { s.doorShape = v; }, 3), el('p', {}, 'Dalším klikem na stejné místo se tvar vystřídá. Alt + klik zruší tvou volbu.')];
  }

  private bridgeOptions(box: HTMLElement): void {
    const { s } = this;
    const { spans } = this.world.rules;
    if (s.spanKind !== null && !spans[s.spanKind]) s.spanKind = Object.keys(spans)[0]!;
    box.append(segments<string | null>('Druh', s.bridgeTower ? TOWER : s.spanKind, pics<string | null>('most', [...Object.entries(spans).map(([id, r]): [string, string] => [id, r.name]), [null, 'Padací most, 1 dílek'], [TOWER, 'Mostní věž s bránou']]), (v) => { s.bridgeTower = v === TOWER; if (!s.bridgeTower) s.spanKind = v; this.refreshOptions(); }, 2, (id) => (id === null ? null : this.lacks('span'))));
    const kind = s.spanKind === null ? null : spans[s.spanKind]!;
    if (s.bridgeTower) {
      box.append(
        segments('Výška', s.bridgeTowerHigh, pics('vez', TOWER_HEIGHTS.map((n, i): [number, string] => [i, n])), (v) => { s.bridgeTowerHigh = v; this.refreshOptions(); }),
        roof('podle mostu', s.bridgeTowerRoof, (v) => { s.bridgeTowerRoof = v; }),
        tip('Podoba věže se řídí mostem a pilíř pod ní se sám zesílí.'),
        ...Object.values(spans).map((r) => costLine(`${r.name}: ${this.price(bridgeTowerCost(r, s.bridgeTowerHigh))}`)),
      );
      return;
    }
    if (!kind) {
      box.append(
        segments<number | null>('Výška', s.bridgeSize, pics<number | null>('padaci', [[null, 'samo'], [0, 'na zemi'], [1, 'na ochozu']]), (v) => { s.bridgeSize = v; }),
        segments<number | null>('Natočení', s.bridgeDir, pics<number | null>('smer', this.net ? ACROSS : [[null, 'samo'], [1, 'S–J'], [0, 'V–Z']]), (v) => { s.bridgeDir = v; }),
        costLine(`Cena: ${this.price(costOf(this.world.rules, 'bridge', this.world.completeSpec('bridge', 0, 0, { dir: 0 })))}`),
      );
      return;
    }
    const stone = kind.material === 'stone';
    box.append(
      segments<ToolSettings['spanEnd']>('Kde most skončí', s.spanEnd, pics<ToolSettings['spanEnd']>('konec', [[null, 'na břehu'], ['molo', 'molem'], ['stavba', 'rozestavěný']]), (v) => { s.spanEnd = v; this.refreshOptions(); }),
      ...(s.spanEnd ? [el('p', {}, 'Začni na břehu a táhni nad vodu. Most skončí tam, kde pustíš myš.')] : []),
      tip('Rozestavěný most prodloužíš tažením od jeho volného konce. Na druhý břeh ho dostavíš stejně, nebo pravým tlačítkem.'),
      tip(`Pilíře nejvýš ${levelsText(kind.maxHeight)}${stone ? ', po třech úrovních přibude patro oblouků a cesta nahoře se zúží: dvě patra pro povoz, tři jen lávka' : ''}. Konce se smí výškou lišit o 1. ${stone ? 'Unese každou hradbu.' : kind.maxWall < 2 ? 'Unese jen dřevěnou hradbu, ne tu pro povoz.' : 'Unese jen dřevěnou hradbu.'}`),
      costLine(`Cena za dílek${stone ? ' a patro' : ''}: ${this.price(Object.entries(kind.cost))}`),
    );
  }

  /** Hradba, věž a brána. Co si stavba bere z hradby, se tu jen řekne větou, zamčená pole by překážela. */
  private fortOptions(box: HTMLElement, tool: 'tower' | 'wall' | 'gate'): void {
    const { s } = this;
    const { walls } = this.world.rules;
    const fort = tool !== 'wall';
    if (!walls[s.wallKind]) s.wallKind = Object.keys(walls)[0]!;
    if (!walls[s.fortKind]) s.fortKind = Object.keys(walls)[0]!;
    const own = fort && !s.fortAuto ? 'fortKind' : 'wallKind';
    const taken = fort && s.fortAuto;
    const info = costLine('');
    const describe = (): void => {
      const spec = { kind: s[own], ...this.gateShape(tool), size: tool === 'tower' ? s.towerSize : s.gateSize, dir: 0, walkway: tool === 'gate' && s.gateSize >= WATER_GATE && s.gateWalkway, ...(tool === 'wall' ? wallExtras(walls[s[own]]!, { ...s, ...this.wallTrim() }) : {}) };
      info.textContent = `Pevnost ${strengthOf(walls[s[own]]!, tool, spec)}. Cena: ${this.price(costOf(this.world.rules, tool, spec))}`;
    };
    const numbered = (names: readonly string[]): [number, string][] => names.map((n, i) => [i, n]);
    if (tool === 'gate') box.append(
      segments('Velikost', s.gateSize, pics('brana', numbered(GATES)), (v) => { s.gateSize = v; this.refreshOptions(); }, 3, (v) => (v >= WATER_GATE ? this.lacks('waterGate') : null)),
      ...(s.gateSize >= WATER_GATE ? [check('Dřevěná lávka na vratech', s.gateWalkway, (v) => { s.gateWalkway = v; describe(); })] : []));
    if (tool === 'tower') box.append(segments('Velikost', s.towerSize, pics('vez', numbered(TOWERS)), (v) => { s.towerSize = v; describe(); }));
    if (fort) {
      const wall = walls[s.wallKind]!.name.toLowerCase();
      box.append(check(tool === 'gate' ? 'Převzít tvar i materiál z hradby' : 'Převzít materiál z hradby', s.fortAuto, (v) => {
        s.fortAuto = v;
        if (!v) { s.fortKind = s.wallKind; s.gateThick = s.thick; s.gateHigh = s.high === BATTLEMENT ? 0 : s.high; }
        this.refreshOptions();
      }), ...(taken ? [el('p', {}, tool === 'gate' ? `Převezme materiál, tloušťku, výšku i natočení. Mimo hradbu bude jako v nástroji Hradba: ${wall}, ${THICKNESS[s.thick]}, ${HEIGHTS[s.high === BATTLEMENT ? 0 : s.high]}.` : `Mimo hradbu bude jako v nástroji Hradba: ${wall}.`)] : []));
    }
    if (!taken) box.append(chips('Materiál', s[own], Object.entries({ ...this.rules.walls, ...walls }).map(([id, r]) => [id, r.name, r.color] as const), (v) => {
      // Starší hra nový druh nezná, přidá se do ní prvním výběrem.
      if (!this.world.rules.walls[v]) this.command({ type: 'wallRules', walls: { ...this.world.rules.walls, [v]: structuredClone(this.rules.walls[v]!) } });
      s[own] = v; this.refreshOptions();
    }));
    if (tool === 'tower') {
      if (s.fortAuto || walls[s.fortKind]!.style !== 'wood') box.append(segments('Tvar', s.towerRound, pics('kulata', [[true, 'kulatá'], [false, 'hranatá']]), (v) => { s.towerRound = v; }));
      box.append(
        ...(s.fortAuto ? [tip('Dřevěná věž je vždycky hranatá.')] : []),
        roof('podle materiálu', s.towerRoof, (v) => { s.towerRoof = v; }),
        this.fold('more', 'Další možnosti',
          select('Vchod u paty', s.towerDoor, [[DOOR_AUTO, 'sám podle okolí'], [1, 'jih'], [0, 'východ'], [3, 'sever'], [2, 'západ'], [DOOR_NONE, 'žádný']], (v) => { s.towerDoor = v; }, (v) => (v >= 0 ? this.lacks('towerDoor') : null)),
          check('Postavit rovnou jako trosky', s.ruined, (v) => { s.ruined = v; }, this.lacks('ruined'))));
    } else if (!taken) {
      const [thick, high] = tool === 'gate' ? (['gateThick', 'gateHigh'] as const) : (['thick', 'high'] as const);
      box.append(
        segments('Tloušťka', s[thick], pics('tloustka', numbered(THICKNESS)), (v) => { s[thick] = v; if (tool === 'wall') this.refreshOptions(); else describe(); }),
        segments('Výška', s[high], pics('vyska', (tool === 'gate' ? GATE_HEIGHTS : WALL_HEIGHTS).map((i): [number, string] => [i, i === BATTLEMENT ? HEIGHTS[i] : `${HEIGHTS[i]}, ${num(levelsOf(walls[s[own]]!, i))} úr.`])), (v) => { s[high] = v; if (tool === 'wall') this.refreshOptions(); else describe(); }, tool === 'gate' ? 3 : 2));
      const wooden = walls[s.wallKind]!.style === 'wood';
      if (tool === 'wall') box.append(
        segments('Vršek', s.align, pics('vrsek', CROWNS), (v) => { s.align = v; this.refreshOptions(); }),
        ...(s.align ? [el('small', {}, 'Drží se výšky prvního dílku, kde začneš táhnout, nebo zarovnané hradby, na kterou navážeš. Přes údolí zeď doroste, na kopci nad touhle výškou zase sleduje terén.')] : []),
        ...(canGallery(s) ? [segments('Dřevěný ochoz', wooden && s.walk === 'both' ? 'inner' : s.walk, pics('ochoz', WALKS.filter(([id]) => id !== 'both' || !wooden)), (v) => { s.walk = v; this.refreshOptions(); })] : []),
        ...(canGallery(s) && (s.walk === 'inner' || (wooden && s.walk === 'both')) ? [
          el('button', { type: 'button', disabled: !this.host.canFlip, title: 'Platí pro naposledy postavenou hradbu', onclick: () => this.host.flip() }, 'Prohodit stranu ochozu'),
          el('small', {}, 'Stranu jiné hotové hradby prohodíš kliknutím na ni.')] : []),
        ...(canCrenel(walls[s.wallKind]!, { ...s, ...this.wallTrim() }) ? [check('Cimbuří', s.crenel, (v) => { s.crenel = v; this.refreshOptions(); })] : []),
        ...(canLoops(walls[s.wallKind]!, { ...s, ...this.wallTrim() }) ? [check('Střílny', s.loops, (v) => { s.loops = v; describe(); })] : []),
        ...(s.high !== BATTLEMENT && (s.thick > 0 || s.walk !== 'none') ? [el('div', { className: 'pair' }, ...([['schody_hradba_drevo', 'Dřevěné schodiště…'], ['schody_hradba_kamen', 'Kamenné schodiště…']] as const).filter(([id]) => this.world.rules.clutter.items[id]).map(([id, name]) => el('button', { type: 'button', disabled: this.lacks('clutter') !== null, title: this.lacks('clutter') ?? 'Přistavět k hotové hradbě schodiště ze země', onclick: () => { s.clutterMode = 'one'; s.clutterKind = id; this.setTool('clutter'); } }, name)))] : []));
    }
    if (tool === 'gate') box.append(
      ...(taken && !this.net ? [] : [segments<number | null>('Průchod', s.gateDir, this.net ? pics('smer', ACROSS) : [[null, 'sám', pic('smer.null')], [0, 'S–J', pic('smer.1')], [1, 'V–Z', pic('smer.0')]], (v) => { s.gateDir = v; })]),
      ...(canRoof('gate', s.gateSize) ? [roof('podle materiálu', s.gateRoof, (v) => { s.gateRoof = v; })] : []));
    const shape = { type: tool, thick: this.gateShape(tool).thick, high: this.gateShape(tool).high, size: tool === 'tower' ? s.towerSize : s.gateSize, crenel: s.crenel && canCrenel(walls[s[own]]!, { ...s, ...this.wallTrim() }) };
    if (hasMerlons(walls[s[own]]!, shape)) box.append(segments<Merlon | null>('Tvar cimbuří', s.merlon, pics<Merlon | null>('cimburi', [[null, taken ? 'podle hradby' : `podle druhu (${MERLONS[merlonOf(walls[s[own]]!)]})`], ...(Object.entries(MERLONS) as [Merlon, string][])]), (v) => { s.merlon = v; describe(); }));
    describe();
    box.append(info, this.kinds('Upravit druhy hradeb…', () => this.wallDialog()));
  }

  private shapeOptions(box: HTMLElement): void {
    const { hill, gully, moat, terrace, tool } = this.s;
    if (tool === 'hill') {
      const steep = el('p');
      const describe = (): void => { const run = hill.radius * (1 - hill.flat); const k = hill.height / run; steep.textContent = `Svah stoupá průměrně o ${num(k)} úrovně na čtverec${k > MAX_WALK_STEP ? ', dělník ho nevyjde.' : '.'}`; };
      describe();
      box.append(
        segments('', hill.valley, pics('kopec', [[false, 'Kopec'], [true, 'Údolí']]), (v) => { hill.valley = v; this.refreshOptions(); }),
        range((v) => `Poloměr: ${v} čtv.`, hill.radius, 1, MAX_RADIUS, 1, (v) => { hill.radius = v; describe(); }, '[ ]'),
        range((v) => `${hill.valley ? 'Hloubka' : 'Výška'}: ${levelsText(v)}`, hill.height, 1, 15, 1, (v) => { hill.height = v; describe(); }),
        range((v) => (v === 0 ? `Rovné ${hill.valley ? 'dno' : 'temeno'}: žádné` : `Rovné ${hill.valley ? 'dno' : 'temeno'}: ${v} % poloměru`), Math.round(hill.flat * 100), 0, 90, 10, (v) => { hill.flat = v / 100; describe(); }),
        segments<MoundForm>('Tvar svahů', hill.form, pics<MoundForm>('svah', [['cone', 'kužel'], ['dome', 'oblý'], ['peak', 'špičatý']]), (v) => { hill.form = v; }),
        steep,
      );
    }
    if (tool === 'massif') box.append(...massifOptions(this.s.massif, () => this.refreshOptions(), levelsText, '[ ]'));
    if (tool === 'gully') box.append(
      range((v) => `Hloubka: ${levelsText(v)}`, gully.depth, 1, 5, 1, (v) => { gully.depth = v; }),
      segments('Šířka', gully.width, pics('koryto', [[1, 'úzké'], [2, 'střední'], [3, 'široké']]), (v) => { gully.width = v; }, 3, (v) => (v === 2 ? this.lacks('wildGully') : null)),
      ...[
      range((v) => (v === 0 ? 'Klikatost: žádná' : `Klikatost: ${v} %`), Math.round(gully.wild * 100), 0, 100, 10, (v) => { gully.wild = v / 100; }),
      range((v) => (v === 0 ? 'Přítoky: žádné' : `Přítoky: až ${v}`), gully.branches, 0, 5, 1, (v) => { gully.branches = v; }),
      check('Na začátku nechat pramen', gully.spring, (v) => { gully.spring = v; }),
      el('button', { type: 'button', title: 'Náhled na stejném místě povede jinudy', onclick: () => { gully.seed++; } }, '🎲 Jiná varianta')],
    );
    if (tool === 'moat') {
      const soils = Object.entries(this.world.rules.soils);
      if (moat.lining !== null && !this.world.rules.soils[moat.lining]) moat.lining = sealingSoil(this.world.rules);
      box.append(
        range((v) => `Hloubka: ${levelsText(v)}`, moat.depth, 1, 8, 1, (v) => { moat.depth = v; }),
        range((v) => (v === 0 ? 'Rovné dno: zářez do V' : `Rovné dno: ${v} čtv.`), moat.width, 0, 4, 1, (v) => { moat.width = v; }),
        range((v) => (v === 0 ? 'Odstup od hradby: žádný, kolmá stěna' : `Odstup od hradby: ${v} čtv.`), moat.gap, 0, 3, 1, (v) => { moat.gap = v; }),
        segments<MoatSide>('Strana hradby', moat.side, pics<MoatSide>('prikop', [['outer', 'vnější'], ['inner', 'vnitřní'], ['both', 'obě']]), (v) => { moat.side = v; }),
        select<string | null>('Vrstva na dně a stěnách', moat.lining, [...soils.map(([id, r]): [string, string] => [id, r.name]), [null, 'nechat původní povrch']], (v) => { moat.lining = v; this.refreshOptions(); }),
        check('Dno všude stejně vysoko', moat.even, (v) => { moat.even = v; }),
        check('Před branou nechat hráz', moat.dam, (v) => { moat.dam = v; }),
        tip('Po obou stranách smí jít kolmo jen jedna, na druhé začne svah u paty. Hradba by jinak neměla na čem stát.'),
        tip('Se dnem stejně vysoko stojí voda v celém příkopu. Jinak dno sleduje svah a voda steče dolů.'),
      );
      if (moat.lining === null || this.world.rules.soils[moat.lining]!.soak > 0) box.append(el('p', { className: 'warn' }, 'Tímhle povrchem se voda vsakuje.'));
    }
    if (tool === 'trim') {
      const { trim } = this.s;
      box.append(
        segments('Kde', trim.whole, pics('kde', [[true, 'celá hradba'], [false, 'rovný úsek']]), (v) => { trim.whole = v; }),
        segments<Trim['side']>('Která strana', trim.side, pics<Trim['side']>('strana', [['low', 'kde je svah'], ['click', 'pod myší']]), (v) => { trim.side = v; }),
        range((v) => `Dosah od zdi: ${v} čtv.`, trim.reach, 1, 10, 1, (v) => { trim.reach = v; }),
      );
    }
    if (tool === 'fill') {
      const { fill } = this.s;
      box.append(
        auto('Výška výplně', 'po vršek hradeb', fill.level, 3, signed, MIN_LEVEL, MAX_LEVEL, (v) => { fill.level = v; }),
        check('Vršek hradeb nechat, kde je', fill.keep, (v) => { fill.keep = v; }),
        check('Uzavřený prostor vyplnit celý', fill.all, (v) => { fill.all = v; }),
        tip('Výška hradby se počítá od vyšší strany terénu. Když má vršek zůstat na místě, zbude po zasypání až po ochoz jen nízké cimbuří. Jinak hradby vyrostou i s výplní.'),
        tip('Bez poslední volby se vyplní jen pruh mezi dvěma nejbližšími hradbami. V otevřeném prostoru to platí vždycky.'),
      );
    }
    if (tool === 'terrace') {
      const cost = costLine('');
      const price = (): void => { cost.textContent = `Cena za díl hradby: ${this.price(costOf(this.world.rules, 'wall', this.world.completeSpec('wall', 1, 1, { ...this.spec('wall'), high: this.s.terraceHigh })))}`; };
      price();
      const kind = this.world.rules.walls[this.s.wallKind] ?? Object.values(this.world.rules.walls)[0]!;
      box.append(
        range((v) => (v === 1 ? 'Stupně: 1, jedna lavice' : `Stupně: ${v}`), terrace.steps, 1, 8, 1, (v) => { terrace.steps = v; }),
        auto('První stupeň', 've výšce, kde začneš táhnout', terrace.level, 1, signed, MIN_LEVEL, MAX_LEVEL, (v) => { terrace.level = v; }),
        select<number | null>('Každý další stupeň', terrace.rise, [[null, 'podle svahu'], ...[5, 4, 3, 2, 1, -1, -2, -3, -4, -5].map((v): [number, string] => [v, `o ${levelsText(Math.abs(v))} ${v > 0 ? 'výš' : 'níž'}`])], (v) => { terrace.rise = v; }),
        segments<Terraces['axis']>('Směr stupňů', terrace.axis, pics<Terraces['axis']>('smer', [['auto', 'po svahu'], ['x', 'V–Z'], ['y', 'S–J']]), (v) => { terrace.axis = v; }),
        segments<Terraces['walls']>('Hradba', terrace.walls, pics<Terraces['walls']>('stupne', [['need', 'kde je schod'], ['all', 'dokola'], ['none', 'žádná']]), (v) => { terrace.walls = v; this.refreshOptions(); }),
      );
      if (terrace.walls !== 'none') box.append(
        segments('Výška hradby', this.s.terraceHigh, pics('vyska', [[BATTLEMENT, 'jen cimbuří'], [0, 'nízká'], [1, 'vysoká'], [TALL, 'nejvyšší']]), (v) => { this.s.terraceHigh = v; price(); }),
        check('Uprostřed nechat průchod', terrace.ramp, (v) => { terrace.ramp = v; }),
        el('p', {}, `Hradba: ${kind.name.toLowerCase()}, ${THICKNESS[this.s.thick]}.`),
        el('button', { type: 'button', onclick: () => this.setTool('wall') }, 'Změnit materiál a tloušťku…'),
        tip('Průchod vznikne jen u schodu do dvou úrovní, vyšší by nikdo nevyšel.'),
        cost,
      );
    }
  }

  private clutterOptions(box: HTMLElement): void {
    const { s } = this;
    const { items, groups } = this.world.rules.clutter;
    box.append(segments<ToolSettings['clutterMode']>('', s.clutterMode, pics<ToolSettings['clutterMode']>('klast', [['one', 'Po kusu'], ['area', 'Náhodně'], ['clear', 'Vyklidit']]), (v) => { s.clutterMode = v; this.refreshOptions(); }));
    if (s.clutterMode === 'clear') { box.append(el('p', {}, 'Táhni přes oblast. Zmizí z ní drobnosti, ploty i pole, stavby a stromy zůstanou. Jen pole ruší nástroj Plodiny.')); return; }
    if (s.clutterMode === 'one') {
      const rule = items[s.clutterKind];
      const how = rule!.place === 'edge' ? (isWicket(rule!) ? 'Klikni na hranu čtverce, třeba do hotového plotu. Brankou se projde.' : 'Klikni na hranu čtverce, nebo táhni a plot povede po mřížce. Shift drží rovný směr. Dělník ho přeleze, ale radši jde brankou.')
        : rule!.roof ? 'Klikni na nižší plochou střechu u zdi, za kterou dům pokračuje o patro výš. Postavy pak přejdou ze střechy na střechu.'
        : rule!.arbor ? 'Klikej nebo táhni po čtvercích: loubí se spojí do tunelu, samo zatočí a v křížení se otevře. Popínavku po něm pustíš i později nástrojem Rostliny.'
        : rule!.field ? 'Klikni na čtverec, i doprostřed pole. Na terasy vinice a citrusové zahrady se nevejde.'
        : rule!.climb ? 'Ukaž na hradbu s ochozem z té strany, kde má schodiště stát, a klikni. Vede podél zdi a jednotky po něm vyjdou nahoru. Potřebuje rovný kus hradby a před sebou volný čtverec. Tenké kamenné hradbě nejdřív přidej dřevěný ochoz.'
        : rule!.rampart ? 'Klikni na ochoz hradby, na bránu nebo na věž bez střechy, u tenké zdi není kde stát. Tažením po hradbě přibudou další. Po celých hradbách je rozestaví režim Náhodně.' : rule!.edge !== undefined ? `${rule!.cut === 'gap' ? 'Klikni do mezery mezi dvěma nábřežími, široké nejvýš tři čtverce.' : rule!.cut ? 'Klikni na dlažbu u rovné hrany nábřeží, schodiště se do ní zařízne.' : 'Klikni na dlažbu u hrany nábřeží nebo na kraj mola.'}${rule!.fills ? ' V mezeře v nábřeží se místo něj postaví schodiště přes celou její šířku.' : ''} Dolů dosáhne samo až pod hladinu. Pod hranou nesmí být uvázaná loď.` : rule!.place === 'side' ? 'Postaví se zády k té straně čtverce, ke které je myš nejblíž. Dalším klikem ji přestavíš k další straně.' : rule!.water && rule!.joins ? 'Patří na vodu. Táhni přes víc čtverců a mola na sebe naváží; na břeh povede lávka.' : rule!.water ? 'Patří na vodu hlubokou aspoň 12 cm. Dalším klikem ji otočíš o čtvrt kruhu.' : rule!.joins ? 'Klikej nebo táhni přes víc čtverců: stejné nádrže vedle sebe se spojí do jedné. Ve větší je uprostřed i větší kašna.' : 'Stojí uprostřed čtverce. Dalším klikem ji otočíš o čtvrt kruhu.';
      box.append(
        el('div', { className: 'chosen' }, el('img', { src: picture(this.world.rules, s.clutterKind, this.host.climate.season), alt: '' }), el('strong', {}, rule!.name)), badges(this.world.rules, rule!.tags),
        el('button', { type: 'button', onclick: () => this.openCatalog() }, 'Vybrat jinou věc z katalogu…'), el('p', {}, how),
        ...(rule?.place === 'center' && !rule.joins ? [segments('Natočení', s.clutterTurn, pics('otoceni', [[0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']]), (v) => { s.clutterTurn = v; })] : []));
      return;
    }
    box.append(
      el('p', {}, 'Táhni přes oblast. Kolem vesnických a městských domů vzniknou zahrady s ploty, ke zdem přijdou lavičky a sudy, na náměstí kašna a stánky. Pole rozmístí nástroj Plodiny.'),
      segments<Land | null>('Kraj', s.clutterLand, pics<Land | null>('kraj', [[null, 'podle okolí'], ['evropa', 'Evropa'], ['poust', 'Poušť a oáza']]), (v) => { s.clutterLand = v; }),
      range((v) => `Hustota: ${Math.round(v * 100)} %`, s.clutterDensity, 0.1, 1, 0.1, (v) => { s.clutterDensity = v; }),
      el('fieldset', {}, el('legend', {}, 'Co přidat'), ...Object.entries(groups).filter(([id]) => Object.values(items).some((r) => r.group === id && (r.find || (r.rampart && !r.roof)))).map(([id, name]) => check(name, s.clutterGroups.includes(id), (on) => { s.clutterGroups = on ? [...s.clutterGroups, id] : s.clutterGroups.filter((g) => g !== id); }))),
      el('button', { type: 'button', onclick: () => this.openCatalog() }, 'Prohlédnout katalog…'),
    );
  }

  private cropOptions(box: HTMLElement): void {
    const { s } = this;
    const { crops } = this.world.rules.clutter;
    const { season } = this.host.climate;
    box.append(el('div', { id: 'harvestNow' }, ...harvestRows(this.host.harvest(), this.world.rules)));
    if (!crops[s.cropKind]) s.cropKind = Object.keys(crops)[0]!;
    box.append(segments<ToolSettings['cropMode']>('', s.cropMode, pics<ToolSettings['cropMode']>('sit', [['one', 'Zasít'], ['area', 'Náhodná pole'], ['clear', 'Zrušit pole']]), (v) => { s.cropMode = v; this.refreshOptions(); }));
    if (s.cropMode === 'clear') { box.append(el('p', {}, 'Táhni přes oblast. Zmizí z ní jen pole a co na nich stojí, ostatní vybavení zůstane.')); return; }
    if (s.cropMode === 'area') {
      box.append(el('p', {}, 'Táhni přes oblast. Ve volném terénu vzniknou pole, u zahrad záhony a ve svahu terasy.'),
        segments<Land | null>('Kraj', s.clutterLand, pics<Land | null>('kraj', [[null, 'podle okolí'], ['evropa', 'Evropa'], ['poust', 'Poušť a oáza']]), (v) => { s.clutterLand = v; }),
        range((v) => `Hustota: ${Math.round(v * 100)} %`, s.clutterDensity, 0.1, 1, 0.1, (v) => { s.clutterDensity = v; }));
      return;
    }
    const crop = crops[s.cropKind]!;
    const about = crop.look === 'vineyard' ? 'Ve svahu má každý čtverec dva stupně se zídkou a mezi nimi schodiště, na rovině vedou pěšiny podél řádků i napříč.'
      : crop.look === 'hops' ? 'Chmel se pne po šňůrách na vysoké kůly. Ve svahu má každý čtverec jeden stupeň s kamennou zídkou.'
      : crop.look === 'citrus' ? 'Stromky stojí pod dřevěnou konstrukcí, ve svahu na jednom stupni, a po obou stranách kolem nich vede kamenná cestička. V zimě se konstrukce zastřeší prkny a mezi pilíře přijde sklo.' : 'Na rovině je to souvislé pole, ve svahu terasy zpevněné udusanou hlínou. Vzhled se mění s ročním obdobím.';
    box.append(el('div', { className: 'crops' }, ...Object.entries(crops).map(([id, r]) => {
      const b = el('button', { type: 'button', title: r.name, onclick: () => { s.cropKind = id; this.refreshOptions(); } }, el('img', { src: picture(this.world.rules, CROP + id, season), alt: '' }), el('span', {}, r.name));
      b.setAttribute('aria-pressed', String(id === s.cropKind));
      return b;
    })), badges(this.world.rules, crop.tags), el('p', {}, about));
  }

  private openCatalog(): void {
    const { s } = this;
    clutterCatalog($<HTMLDialogElement>('dialog'), {
      rules: this.world.rules, season: this.host.climate.season, tags: s.clutterTags, selected: s.clutterKind,
      pick: (id) => { s.clutterKind = id; s.clutterMode = 'one'; this.refreshOptions(); },
      filter: (tags) => { s.clutterTags = tags; },
    });
  }

  /** Mění nástroj Dům jen vzhled? Zástavba bez omítek a nároží nemá co měnit. */
  repainting(): boolean {
    const style = this.world.rules.houses.styles[this.s.houseStyle];
    return this.s.camp === null && this.s.housePaint && !!style;
  }

  /** Zástavba pro nástroj Dům: zvlášť evropská s gotikou, zvlášť pouštní s islámskou, v každé skupině za domy tábor. */
  private builds(): HTMLElement {
    const { s } = this;
    const { styles } = this.world.rules.houses;
    const camps = Object.entries(CAMPS) as [Camp, (typeof CAMPS)[Camp]][];
    const group = (label: string, desert: boolean): HTMLElement => segments(label, s.camp ? `tabor_${s.camp}` : s.houseStyle, pics('zastavba', [...Object.entries(styles).filter(([, r]) => (r.look === 'desert') === desert).map(([id, r]): [string, string] => [id, r.name]), ...camps.filter(([id]) => (id === 'arab') === desert).map(([id, c]): [string, string] => [`tabor_${id}`, c.name])]), (v) => {
      const camp = camps.find(([id]) => v === `tabor_${id}`);
      if (camp) { s.camp = camp[0]; if (!tentsOf(this.world.rules, camp[0]).some(([id]) => id === s.campTent)) s.campTent = camp[1].first; } else { s.camp = null; s.houseStyle = v; }
      this.refreshOptions();
    }, 3);
    return el('div', { className: 'builds' }, group('Evropa a gotika', false), group('Poušť a islám', true));
  }

  /** Tábor: výběr stanu, jeho natočení a vybavení kolem. */
  private campOptions(box: HTMLElement, camp: Camp): void {
    const { s } = this;
    const { rules } = this.world;
    const tents = tentsOf(rules, camp);
    const rule = rules.clutter.items[s.campTent]!;
    const how: Record<string, string> = {
      stan_gotika: 'Stany vedle sebe se spojí do jednoho. Čtverec 2 × 2 dá velký kulatý stan, 3 × 3 pavilon.',
      stan_arab: 'Stany vedle sebe se spojí do jednoho. Čtverec 2 × 2 dá jurtu, 3 × 3 sultánův stan s vysokou střechou.',
      stan_zvon: 'Stojí vždycky sám, vedle dalšího se nespojí.',
    };
    box.append(
      segments<ToolSettings['campMode']>('', s.campMode, pics<ToolSettings['campMode']>('tabor', [['pitch', 'Stavět stany'], ['equip', 'Přidat vybavení'], ['tidy', 'Uklidit vybavení']]), (v) => { s.campMode = v; this.refreshOptions(); }),
      segments<'rect' | 'free'>('Tažení', s.houseDrag, pics('tazeni', [['rect', 'Obdélník'], ['free', 'Volně']]), (v) => { s.houseDrag = v; this.refreshOptions(); }),
      this.builds());
    if (s.campMode === 'pitch') {
      box.append(el('div', { className: 'crops' }, ...tents.map(([id, r]) => {
        const name = r.name.replace(/ \(.*\)/, '');
        const b = el('button', { type: 'button', title: name, onclick: () => { s.campTent = id; this.refreshOptions(); } }, el('img', { src: picture(rules, id, this.host.climate.season), alt: '' }), el('span', {}, name));
        b.setAttribute('aria-pressed', String(id === s.campTent));
        return b;
      })), el('p', {}, how[s.campTent] ?? `Táhni a stany se spojí v jeden dlouhý, prodlužuje se ${rule.tent === 'line' ? 'od vchodu dozadu' : 'do stran'}.`),
        ...(rule.tent === 'any' ? [] : [segments<number | null>('Natočení', s.campTurn, pics('otoceni', [[null, 'samo'], [0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']]), (v) => { s.campTurn = v; this.refreshOptions(); }), tip('Klikni na hotový stan téhož druhu a otočí se o čtvrt kruhu.')]),
        check('Přidat kolem stanů vybavení', s.campGear, (v) => { s.campGear = v; }),
        tip('Oheň s kotlíkem, stojany na zbraně, bedny, úvaziště a další přibudou samy. Každou věc smažeš pravým tlačítkem; se zbouraným stanem zmizí i vybavení kolem něj.'));
    } else box.append(el('p', {}, s.campMode === 'equip' ? 'Klikni ke stanu nebo táhni přes tábor. Do volných míst kolem stanů přibude další vybavení.' : 'Klikni do tábora nebo přes něj táhni. Zmizí jen táborové vybavení, stany zůstanou.'));
    box.append(el('button', { type: 'button', disabled: this.lacks('clutter') !== null, onclick: () => { s.clutterMode = 'one'; s.clutterKind = camp === 'arab' ? 'koberec_caj' : 'ohen_kotlik'; this.setTool('clutter'); } }, 'Položit jednu věc…'));
  }

  private houseOptions(box: HTMLElement): void {
    const { s } = this;
    if (s.camp) { this.campOptions(box, s.camp); return; }
    const { styles, materials } = this.world.rules.houses;
    if (!styles[s.houseStyle]) s.houseStyle = Object.keys(styles)[0]!;
    if (!materials[s.houseMaterial]) s.houseMaterial = Object.keys(materials)[0]!;
    const style = styles[s.houseStyle]!;
    const { crafts } = this.world.rules.houses;
    if (s.houseCraft !== null && s.houseCraft !== NO_CRAFT && crafts[s.houseCraft]?.rank !== style.rank) s.houseCraft = null;
    const craft = s.houseCraft === null ? null : crafts[s.houseCraft];
    const material = materials[s.houseMaterial]!;
    const paint = this.repainting();
    const choice = (label: string, value: boolean | null, set: (v: boolean | null) => void): HTMLElement => segments<boolean | null>(label, value, pics('ano', [[null, 'podle domu'], [true, 'ano'], [false, 'ne']]), set);
    const names = (list: [string, { name: string }][]): [string, string][] => list.map(([id, r]) => [id, r.name]);
    const above = Object.entries(materials).filter(([id, r]) => id !== s.houseMaterial && r.weight <= material.weight).map(([, r]) => r.name.toLowerCase());
    const size = style.row ? `Domy se dotýkají, každý má 1 až ${style.tiles} čtverců${style.bends ? ' a může se zalomit' : ' v řadě'}.${style.leans ? ' K rovné hradbě se přilepí.' : ''}` : `Sousední čtverce se spojí v jeden dům, nejvýš ${style.tiles}.`;
    const { plasters, roofings } = this.world.rules.houses;
    const lower = (t: string): string => t[0]!.toLowerCase() + t.slice(1);
    box.append(
      segments('', paint, pics('stavet', [[false, 'Stavět'], [true, 'Změnit vzhled']]), (v) => { s.housePaint = v; this.refreshOptions(); }),
      segments<'rect' | 'free'>('Tažení', s.houseDrag, pics('tazeni', [['rect', 'Obdélník'], ['free', 'Volně']]), (v) => { s.houseDrag = v; this.refreshOptions(); }),
      this.builds(),
      ...(paint ? [] : [
        chips('Materiál podlaží', s.houseMaterial, Object.entries(materials).map(([id, r]) => [id, r.name.replace(' zdivo', ''), r.color] as const), (v) => { s.houseMaterial = v; this.refreshOptions(); }),
        ...(style.block > 0 ? [check('Spojit do jedné velké budovy', s.houseBig, (v) => { s.houseBig = v; }), tip(`Čtverce velké budovy se spojí do bloku, nejvýš ${style.block}.${style.porch ? ' Od 2 × 3 čtverců, s kamenným přízemím a aspoň dvěma podlažími má k náměstí podloubí.' : ''}`)] : []),
        tip(`${size} Podlaží ${style.minFloors} až ${style.maxFloors}${style.minFloors > 1 ? `, na volném místě se postaví rovnou ${style.minFloors}` : ''}.`),
        tip(`${material.name} unese i se sebou ${floorsText(material.carries)}${above.length > 0 ? `. Nahoru může přijít i ${above.join(', ')}` : ', nahoru už nic lehčího není'}. Přidávané podlaží se řídí zástavbou domu, na který klikneš.`),
      ]),
      ...(style.plaster ? [el('div', { className: 'field' },
        el('span', { className: 'value' }, el('span', {}, 'Omítka'), el('strong', {}, s.housePlaster === null ? 'každý dům jinou' : s.housePlaster === NO_PLASTER ? 'žádná' : plasters[s.housePlaster]?.name.toLowerCase() ?? '')),
        this.swatches(),
        segments<string | null>('', s.housePlaster, [[null, 'Každý jinou'], [NO_PLASTER, 'Bez omítky']], (v) => { s.housePlaster = v; this.refreshOptions(); }))] : []),
      ...(style.look === 'desert' ? [] : [segments<Roofing | null>('Krytina šikmé střechy', s.houseRoofing, pics('krytina', [[null, 'podle domu'], ...ROOFINGS.map((id) => [id, roofings[id].name.toLowerCase()] as const)]), (v) => { s.houseRoofing = v; this.refreshOptions(); }),
        tip(s.houseRoofing === 'doska' ? 'Došky chytnou ze všech krytin nejsnáz a sypou nejvíc jisker.' : s.houseRoofing === 'sindel' ? 'Šindel chytne snáz než tašky, ale hůř než došky.' : s.houseRoofing === 'taska' ? 'Tašky oheň zdrží nejdéle.' : 'Vesnice a chudší materiály si vyberou šindel nebo došky, kámen a cihla spíš tašky.')]),
      segments<'zadne' | 'vsechny' | null>('Vlastní ozdoby', s.houseDetails, pics('ozdoby', [[null, 'podle domu'], ['vsechny', 'všechny'], ['zadne', 'žádné']]), (v) => { s.houseDetails = v; this.refreshOptions(); }),
      ...(paint ? [] : [tip(`${style.name}, ${material.name.toLowerCase()}: ${detailsOf(s.houseStyle, material.style).map(([, name]) => lower(name)).join(', ')}. Jinde se nevyskytují.`)]),
      ...(style.rank === 'town' || style.rank === 'village' ? [
        select(style.rank === 'town' ? 'Vývěsní štít a řemeslo' : 'Řemeslo', s.houseCraft ?? '', [['', 'podle domu a okolí'], ...names(Object.entries(crafts).filter(([, r]) => r.rank === style.rank)), [NO_CRAFT, 'žádné']], (v) => { s.houseCraft = v || null; this.refreshOptions(); }),
        tip(craft ? `Samo vznikne: ${craftText(this.world.rules, craft)}. Pozná se podle toho: ${craft.look}.` : s.houseCraft === null ? `${style.rank === 'town' ? 'Dům u vody dostane molo a vchod z vody. ' : ''}Řemeslo vznikne samo, když mu dům a okolí odpovídá.` : ''),
        ...(s.houseCraft === NO_CRAFT ? [] : [tip(`Dílna se nastěhuje do lodžie v přízemí${style.porch ? ' nebo do výklenku v podloubí' : ''}, když je dům má.`)]),
        el('button', { onclick: () => this.craftDialog() }, 'Přehled řemesel…'),
      ] : []),
      ...(!paint && material.style === 'wood' && (style.rank === 'town' || style.rank === 'village') ? [tip(style.rank === 'town' ? 'Přízemní dřevěná stavba je ve městě kůlna: má vrata, žádná okna a opře se o hradbu nebo o dům.' : 'Přízemní dřevěný dům přilepený k hradbě nebo ke zděnému domu se změní v kůlnu.')] : []),
    );
    const extra = [
      ...(style.rank === 'town' || style.rank === 'castle' ? [choice('Nárožní kameny', s.houseQuoins, (v) => { s.houseQuoins = v; }), choice('Okna přes dvě patra', s.houseTall, (v) => { s.houseTall = v; }),
        tip('Vysoká okna potřebují zděný dům aspoň o třech podlažích. Sám si je pořídí jen velký palác, který je všude stejně vysoký.')] : []),
      ...(paint ? [] : [check('Postavit rovnou jako trosky', s.ruined, (v) => { s.ruined = v; }, this.lacks('ruined'))]),
    ];
    if (extra.length > 0) box.append(this.fold('more', 'Další možnosti', ...extra));
    if (!paint && (style.look === 'desert' || style.rank === 'castle')) box.append(el('div', { className: 'pair' }, ...([['schody_strecha_drevo', 'Dřevěné schodiště…'], ['schody_strecha_kamen', 'Zděné schodiště…']] as const).filter(([id]) => this.world.rules.clutter.items[id]).map(([id, name]) => el('button', { type: 'button', disabled: this.lacks('clutter') !== null, title: this.lacks('clutter') ?? 'Mezi plochými střechami jednoho domu, které se liší o patro', onclick: () => { s.clutterMode = 'one'; s.clutterKind = id; this.setTool('clutter'); } }, name))));
    if (!paint) box.append(costLine(`Cena podlaží na čtverec: ${this.price(floorCost(this.world.rules, s.houseMaterial))}`));
  }

  /** Vzorky omítek; klepnutím se barva vybere. */
  swatches(): HTMLElement {
    const { s } = this;
    return el('div', { className: 'swatches' }, ...Object.entries(this.world.rules.houses.plasters).map(([id, p]) => {
      const b = el('button', { type: 'button', title: p.name, onclick: () => { s.housePlaster = s.housePlaster === id ? null : id; this.refreshOptions(); } });
      b.style.background = p.color;
      b.setAttribute('aria-label', p.name);
      b.setAttribute('aria-pressed', String(s.housePlaster === id));
      return b;
    }));
  }

  /** Skupiny rostlin, zaškrtávací seznam druhů a lesní tvar. Výběr drží i při přepnutí skupiny, takže jde míchat všechno. */
  private speciesPicker(forest: HTMLElement): HTMLElement[] {
    const { s } = this;
    const rules = this.rules.trees;
    const kinds = [['broadleaf', 'Listnaté'], ['conifer', 'Jehličnaté'], ['shrub', 'Křoviny'], ['reed', 'Rákosiny'], ['palm', 'Palmy'], ['cactus', 'Kaktusy'], ['vine', 'Popínavky']] as const;
    const of = (kind: string): string[] => Object.keys(rules).filter((id) => rules[id]!.kind === kind);
    const tabs = kinds.map(([kind, label]) => el('button', { type: 'button', onclick: () => {
      const was = s.vine;
      s.treeKind = kind;
      s.vine = kind === 'vine' ? was ?? 'brectan' : null;
      if ((was === null) !== (s.vine === null)) this.refreshOptions(); else { list(); sync(); }
    } }, image(pic(`rostliny.${kind}`)!), el('span', {}, label)));
    const box = el('div', { className: 'species' });
    const sum = el('p', {});
    const pick = (ids: string[], on: boolean): void => {
      // Pořadí podle nabídky, ne podle klikání.
      s.species = Object.keys(rules).filter((id) => (ids.includes(id) ? on : s.species.includes(id)));
      sync();
    };
    const sync = (): void => {
      kinds.forEach(([kind, label], i) => {
        const n = of(kind).filter((id) => s.species.includes(id)).length;
        tabs[i]!.lastElementChild!.textContent = n > 0 ? `${label} (${n})` : label;
        tabs[i]!.setAttribute('aria-pressed', String(s.treeKind === kind));
      });
      const names = s.species.map((id) => rules[id]!.name.toLowerCase());
      sum.textContent = names.length === 0 ? 'Nic není zaškrtnuté.' : `Sází se: ${names.join(', ')}.`;
      forest.querySelector('input')!.disabled = !s.species.some((id) => hasForestShape(rules[id]));
    };
    if (s.vine !== null) {
      sync();
      return [el('div', { className: 'kinds three' }, ...tabs), segments<VineKind>('Druh', s.vine, pics('popinavka', Object.entries(VINES) as [VineKind, string][]), (v) => { s.vine = v; this.refreshOptions(); }),
        el('p', {}, { brectan: 'Břečťan zůstane zelený i v zimě.', ruze: 'Růže kvete v létě, na zimu opadá.', vistarie: 'Vistárie rozkvete na jaře fialovými hrozny, na zimu opadá.' }[s.vine]),
        tip('Klikni ke zdi domu, hradby, věže nebo brány a popínavka zakoření u její paty. Oknům, dveřím i střílnám se vyhne. Druhý klik ji odstraní, Alt + klik taky.'),
        el('button', { type: 'button', disabled: this.lacks('clutter') !== null, onclick: () => { s.clutterMode = 'one'; s.clutterKind = ARBOR + s.vine; this.setTool('clutter'); } }, 'Postavit proutěné loubí…'),
        tip('Loubí je tunel z prutů. Táhni s ním po čtvercích, zatáčky a křížení se spojí samy. Na hotové loubí se dá popínavka pustit i dodatečně, tažením po celé délce.')];
    }
    const list = (): void => {
      const ids = of(s.treeKind);
      box.replaceChildren(
        ...ids.map((id) => {
          const e = el('input', { type: 'checkbox', checked: s.species.includes(id), onchange: () => pick([id], e.checked) });
          return el('label', { className: 'check' }, e, ' ', rules[id]!.name);
        }),
        el('div', { className: 'all' }, ...([['Všechny', true], ['Žádný', false]] as const).map(([text, on]) => el('button', { type: 'button', onclick: () => { pick(ids, on); list(); } }, text))),
      );
    };
    list();
    sync();
    return [el('div', { className: 'kinds three' }, ...tabs), box, sum, forest];
  }

  /** Panel počasí podle světa; volá se i po načtení hry nebo mapy. */
  private fireOptions(box: HTMLElement): void {
    const { s } = this;
    const { climate } = this.host;
    const wind = this.rules.fire.windNames.reduce((b, n) => (Math.abs(n[1] - climate.wind) < Math.abs(b[1] - climate.wind) ? n : b));
    box.append(
      segments<ToolSettings['fire']>('Co dělat', s.fire, pics('ohen', [['light', 'zapálit'], ['out', 'uhasit']]), (v) => { s.fire = v; this.refreshOptions(); }),
      el('p', { id: 'fireNow' }, this.fireText()),
      el('button', { onclick: () => this.host.command({ type: 'quench', tiles: null }) }, 'Uhasit celou mapu'),
      tip(climate.wind > 0 ? `${wind[0]} žene oheň ${WIND_TO[climate.windDir]![1]}. Změníš ho v panelu Počasí.` : 'Je bezvětří, oheň přes cestu nebo zeď nepřeskočí. Vítr nastavíš v panelu Počasí.'),
      tip(this.grassText()));
  }
  /** Jak vlhká je teď tráva sama od sebe. */
  private grassText(): string {
    const { rules: { fire: { moisture: m } }, host: { climate } } = this;
    const own = Math.min(1, Math.max(0, m.grass[climate.season] - m.warmth * (climate.temperature - 20)));
    const how = own >= m.limit ? 'nechytne' : own > 0.7 * m.limit ? 'chytá těžko' : own > 0.35 * m.limit ? 'hoří pomalu, bez větru sama zhasne' : 'je vyprahlá a hoří dobře';
    return `Tráva má teď vlhkost asi ${Math.round(own * 100)} % a ${how}. Vysuší ji horko, zvlhčí mokrá půda a blízká voda.`;
  }
  private fireText(): string {
    const { fire } = this.host;
    if (!fire || (fire.burning === 0 && fire.scorched === 0)) return 'Nikde nehoří.';
    return `Hoří: ${fire.burning} · spáleno: ${fire.scorched} ${this.host.net ? 'buněk' : 'čtverců'}${fire.damp > 0.05 ? ` · promočeno na ${Math.round(fire.damp * 100)} %` : ''}`;
  }

  refreshWeather(): void {
    const { climate } = this.host;
    const set = (change: Partial<World['climate']>): void => { this.host.setClimate(change); this.refreshOptions(); };
    const { rain } = this.rules.weather;
    const near = rain.reduce((b, r, i) => (Math.abs(r.rate - climate.rain) < Math.abs(rain[b]!.rate - climate.rain) ? i : b), 0);
    const sel = el('select', { onchange: () => { set({ rain: rain[sel.selectedIndex]!.rate }); sel.blur(); } }, ...rain.map((r) => el('option', {}, r.name)));
    sel.selectedIndex = near;
    const { seasons } = this.rules.weather;
    const time = el('select', { disabled: this.lacks('season') !== null, title: this.lacks('season') ?? '', onchange: () => {
      const season = SEASONS[time.selectedIndex]!;
      set({ season, temperature: seasons[season].temperature });
      this.refreshWeather();
    } }, ...SEASONS.map((id) => el('option', {}, seasons[id].name)));
    time.selectedIndex = SEASONS.indexOf(climate.season);
    const label = el('span');
    const note = el('small');
    const describe = (): void => {
      const c = this.host.climate;
      const e = (evaporationAt(this.rules.weather, c.temperature) * 60) / LEVEL_H;
      label.textContent = `Teplota: ${c.temperature} °C`;
      this.showTime();
      note.textContent = c.evaporation ? `Z hladiny ubude ${e.toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} úrovně za minutu.` : 'Odpařování je vypnuté.';
      if (c.season === 'winter') note.textContent += c.temperature <= 0 ? ' Mrzne: místo deště padá sníh a zasypává vyšlapané cesty.' : ' Nad nulou v zimě prší.';
    };
    const temp = el('input', { type: 'range', min: '-10', max: '40', step: '1', oninput: () => { set({ temperature: Number(temp.value) }); describe(); } });
    temp.value = String(climate.temperature);
    const check = (text: string, key: 'soaking' | 'evaporation'): HTMLElement => {
      const c = el('input', { type: 'checkbox', checked: climate[key], onchange: () => { set({ [key]: c.checked }); describe(); } });
      return el('label', { className: 'check' }, c, ' ', text);
    };
    describe();
    const hour = el('input', { type: 'range', disabled: this.lacks('time') !== null, title: this.lacks('time') ?? '', min: '0', max: '23.75', step: '0.25', oninput: () => { this.host.setClimate({ time: Number(hour.value) }); this.showTime(); } });
    this.clock = { text: el('span'), hour };
    this.showTime();
    const flow = el('input', { type: 'checkbox', disabled: this.lacks('time') !== null, title: this.lacks('time') ?? '', checked: climate.flows, onchange: () => { this.host.setClimate({ flows: flow.checked }); flow.blur(); } });
    const names = this.rules.fire.windNames;
    const force = el('select', { onchange: () => { set({ wind: names[force.selectedIndex]![1] }); turn.disabled = force.selectedIndex === 0; force.blur(); } }, ...names.map(([n]) => el('option', {}, n)));
    force.selectedIndex = names.reduce((b, n, i) => (Math.abs(n[1] - climate.wind) < Math.abs(names[b]![1] - climate.wind) ? i : b), 0);
    const turn = el('select', { disabled: climate.wind === 0, title: 'Směr platí pro pohled od jihu, kterým mapa začíná.', onchange: () => { set({ windDir: turn.selectedIndex }); turn.blur(); } }, ...WIND_TO.map(([a, n]) => el('option', {}, `${a} ${n}`)));
    turn.selectedIndex = climate.windDir;
    $('weather').replaceChildren(el('label', {}, this.clock.text, hour), el('label', { className: 'check' }, flow, ` Čas plyne (den trvá ${num(this.rules.weather.dayLength / 60)} min)`), el('div', { className: 'pair' }, el('label', {}, 'Období', time), el('label', {}, 'Srážky', sel)), el('div', { className: 'pair' }, el('label', {}, 'Vítr', force), el('label', {}, 'Kam fouká', turn)), el('label', {}, label, temp), el('div', { className: 'pair' }, check('Odpařování', 'evaporation'), check('Vsakování', 'soaking')), note);
  }

  showTime(): void {
    if (!this.clock) return;
    const { rules } = this;
    const { climate } = this.host;
    const { night, low } = skyAt(rules.weather, climate);
    const part = low > 0.45 ? (climate.time < 12 ? 'svítá' : 'stmívá se') : night ? 'noc' : 'den';
    this.clock.text.textContent = `Čas: ${clock(climate.time)}, ${part}`;
    $('skyNow').textContent = `${clock(climate.time)}, ${climate.temperature} °C`;
    if (document.activeElement !== this.clock.hour) this.clock.hour.value = String(climate.time);
  }

  private soilDialog(): void {
    soilEditor($<HTMLDialogElement>('dialog'), {
      soils: structuredClone(this.world.rules.soils),
      defaults: this.rules.soils,
      selected: this.s.soil,
      used: (id) => { const k = this.world.soilIds.indexOf(id); return k < 0 ? 0 : this.world.soils.reduce((n, s) => n + (s === k ? 1 : 0), 0); },
      change: (soils) => {
        this.command({ type: 'soilRules', soils });
        this.host.keepSoils?.(soils);
      },
      select: (id) => { this.s.soil = id; },
      download: (soils) => download('soils', soils),
      closed: () => this.refreshOptions(),
    });
  }

  private kindKey(): 'fortKind' | 'wallKind' { return this.s.tool !== 'wall' && !this.s.fortAuto ? 'fortKind' : 'wallKind'; }

  private wallDialog(): void {
    wallEditor($<HTMLDialogElement>('dialog'), {
      walls: structuredClone(this.world.rules.walls),
      defaults: this.rules.walls,
      rules: this.rules,
      selected: this.s[this.kindKey()],
      used: (id) => this.world.structures.filter((s) => isFort(s) && s.kind === id).length,
      change: (walls) => {
        this.command({ type: 'wallRules', walls });
        this.host.keepWalls?.(walls);
      },
      select: (id) => { this.s[this.kindKey()] = id; },
      download: (walls) => download('walls', walls),
      closed: () => this.refreshOptions(),
    });
  }

  /** Editor vlastností postav; otevírá ho panel nástroje Postavy. */
  unitDialog(kind: string, rank: number, side: number): void {
    unitEditor($<HTMLDialogElement>('dialog'), {
      units: structuredClone(this.world.rules.units), care: careOf(this.world.rules.combat), defaults: this.rules.units, rules: this.rules, selected: kind, rank, side,
      change: (units) => {
        this.command({ type: 'unitRules', units });
        this.host.keepUnits?.(units);
      },
      // Soubor je celý druh, jak patří do src/units; co je u úrovně stejné jako u druhu, se vynechá.
      download: (_, u) => download('rules', { ...u, ...(u.ranks ? { ranks: u.ranks.map((r) => Object.fromEntries(Object.entries(r).filter(([k, v]) => !((k === 'speed' || k === 'melee') && v === u[k]) && !(!u.shot && ['accuracy', 'range', 'damage', 'pierce', 'reload'].includes(k))))) } : {}) }),
      closed: () => this.refreshOptions(),
    });
  }

  private helpDialog(): void {
    const d = $<HTMLDialogElement>('dialog');
    const part = (title: string, rows: [string, string][]): HTMLElement[] => [el('h3', {}, title), el('dl', { className: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))];
    const keys = [
      ...part('Myš', [['Levé tlačítko', 'použít vybraný nástroj'], ['Pravé tlačítko', this.lacks('unit') ? 'tažení posune mapu' : this.host.net ? 'klik pošle vybrané postavy, tažení posune mapu' : 'klik pošle vybrané postavy, na věži, bráně nebo mostu otevře nabídku; tažení posune mapu'], ['Prostřední tlačítko', 'otočit a naklonit kameru'], ['Kolečko', 'přiblížit'], ['Pravé tlačítko s nástrojem Dům', 'klik maže, tažení strhne v obdélníku jedno podlaží, se Shiftem posune mapu']]),
      ...part('Klávesy', [['W A S D, šipky', 'posun mapy'], ['Q a E', 'otáčení'], ['PageUp, PageDown', 'náklon'], ['Nástroje', 'klávesa je napsaná v rohu každého tlačítka'], ...(this.lacks('inspect') ? [] : [['Esc, Delete', 'nástroj Vybrat, smazat vybranou věc'] as [string, string]]), ['[ a ]', 'velikost štětce'], ['Shift + 1 až 9', 'vybrat pluk, podruhé se k němu podívat'], ['Shift + tažení', 'vybrat postavy v obdélníku'], ['Ctrl + Z', 'zpět, vrátí poslední změnu'], ['Ctrl + Y, Ctrl + Shift + Z', 'znovu, zopakuje vrácenou změnu'], ['Ctrl + S, Ctrl + O', 'uložit, načíst'], ['Mezerník', 'pauza'], ...(this.lacks('arrows') ? [] : [['T', 'šipky toku'] as [string, string]]), ...(this.lacks('drawings') ? [] : [['Shift + T', 'kreslené povrchy'] as [string, string]]), ['Alt', 'každý stavební nástroj maže'], ['R', 'mapa od začátku']]),
      ...(this.lacks('walk') ? [] : part('Procházka (V)', [['Myš, W A S D', 'rozhlížení a chůze'], ['Shift', 'běh'], ['Mezerník', 'skok, dvakrát létání'], ['F', 'létání: mezerník nahoru, C dolů'], ['E', 'otevřít bránu'], ['V nebo Esc', 'zpět k pohledu shora']])),
    ];
    d.replaceChildren(el('h2', {}, 'Ovládání'), ...keys, ...(this.net ? [el('h3', {}, 'Křivá síť'), el('p', {}, 'Tvar sítě se mění v editoru křivostí.')] : [el('h3', {}, 'Jak to funguje'), el('p', {}, 'Dělník přejde převýšení nejvýš 2 úrovně na čtverec a mělkou vodu. Hradbou projde jen otevřenou bránou, na ochoz vyjde věží. Přes příkop a vodu ho převede spuštěný padací most, přes údolí velký most; pod vysokým mostem projde i dole. Dům voda zboří, jakmile vystoupá nad podezdívku. Moře kolem mapy vodu pohlcuje.'), el('h3', {}, 'Kolmá stěna v terénu'), el('ol', {},
      el('li', {}, 'Nástrojem Srovnat (9) nastav cílovou úroveň a tažením vyrovnej vyšší plošinu. Kolem ní vznikne svah široký jeden čtverec.'),
      el('li', {}, 'Nástrojem Hradba (4) táhni po tomhle svahu podél hrany a drž Shift, ať je řada rovná. Pod zdí se svah kolmo uřízne: za ní je rovina nahoře, před ní rovina dole.'),
      el('li', {}, 'V rozích plošiny zeď zahni. Kde zeď skončí nebo vede šikmo, zůstane pod ní svah.'))]), el('button', { onclick: () => d.close() }, 'Zavřít'));
    d.showModal();
    // Tlačítko dole dostane fokus a okno by se otevřelo odrolované na konec.
    d.scrollTop = 0;
  }

  /** Která stavba dá které řemeslo. */
  private craftDialog(): void {
    const d = $<HTMLDialogElement>('dialog');
    const crafts = Object.values(this.world.rules.houses.crafts);
    const part = (title: string, rank: string, note: string): HTMLElement[] => [el('h3', {}, title), el('p', {}, note), el('ul', {}, ...crafts.filter((c) => c.rank === rank).map((c) => el('li', {}, el('strong', {}, c.name), `: ${craftText(this.world.rules, c)}. Vypadá takhle: ${c.look}.`)))];
    d.replaceChildren(el('h2', {}, 'Přehled řemesel'),
      ...part('Vesnice', 'village', 'Platí první řádek, kterému dům vyhoví. Stejné řemeslo se samo neopakuje do 10 čtverců.'),
      ...part('Město', 'town', 'Štít si pověsí jen část domů, které pravidlu vyhoví, a stejný se neopakuje do 6 čtverců.'),
      el('p', {}, 'Kterékoli řemeslo jde domu dát i ručně, nebo ho zakázat volbou Žádné.'), el('button', { onclick: () => d.close() }, 'Zavřít'));
    d.showModal();
  }

  toast(text: string, action?: { name: string; run: () => void }): void {
    const t = el('div', { className: 'toast' }, text, ...(action ? [el('button', { onclick: () => { t.remove(); action.run(); } }, action.name)] : []));
    const box = $('toasts');
    box.append(t);
    while (box.children.length > 4) box.firstElementChild!.remove();
    setTimeout(() => t.remove(), action ? 10_000 : 3500);
  }

  refreshStats(): void {
    const { world } = this;
    if (this.host.climate.flows) this.showTime();
    const w = this.host.water;
    if (!this.lacks('stock')) $('stock').replaceChildren(...Object.entries(this.rules.resources).map(([id, r]) => el('span', { title: r.name }, `${r.icon} ${Math.floor(world.stock[id] ?? 0)}`)));
    const f = (v: number): string => v.toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const err = Math.abs(w.balanceError());
    const calm = 1 - w.awakeBlocks / w.asleep.length;
    $('waterNow').textContent = f(w.volume());
    $('waterNow').title = 'Voda na povrchu';
    const now = document.getElementById('fireNow');
    if (now) now.textContent = this.fireText();
    document.getElementById('harvestNow')?.replaceChildren(...harvestRows(this.host.harvest(), this.rules));
    if (!this.panels.water) return;
    const rows: [string, string][] = [
      ['Na povrchu', f(w.volume())],
            ['Vsáklá v zemi', f(w.soilVolume())], ['Na začátku', `+ ${f(w.initial)}`], ['Z pramenů', `+ ${f(w.added)}`], ['Napršelo', `+ ${f(w.rained)}`],
      ...(w.fromSea > 0.05 ? [['Nateklo z moře', `+ ${f(w.fromSea)}`] as [string, string]] : []),
      ['Odteklo do moře', `− ${f(w.drained)}`], ['Vypařilo se', `− ${f(w.evaporated)}`], ['Prosáklo do hloubky', `− ${f(w.percolated)}`],
      ['Ustáleno', `${Math.round(calm * 100)} %`],
      ['Chyba bilance', err < 1e-6 ? '0 ✓' : err.toExponential(1)],
    ];
    $('ledger').replaceChildren(...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  }
}

function readPanels(): Partial<Record<PanelName, boolean>> {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries(Object.entries(v ?? {}).filter(([, open]) => typeof open === 'boolean'));
  } catch { return {}; }
}

function readOn(key: string): boolean {
  try { return localStorage.getItem(key) !== '0'; } catch { return true; }
}

/** Kolik úrody na mapě zbývá; to samé číslo poslouží misím. */
function harvestRows(h: Harvest, rules: Rules): HTMLElement[] {
  if (h.total === 0) return [el('p', {}, 'Na mapě teď žádná úroda neroste.')];
  const tell = (t: { total: number; left: number }): string => `${t.left.toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} z ${t.total} políček`;
  const kinds = Object.entries(h.crops);
  return [
    el('p', {}, el('strong', {}, `Úroda: ${Math.round(h.share * 100)} %`), `, zbývá ${tell(h)}`),
    ...(h.grain.total > 0 && h.grain.total < h.total ? [el('p', {}, `Z toho obilí: ${tell(h.grain)}`)] : []),
    ...(h.share < 1 && kinds.length > 1 ? [el('p', {}, kinds.filter(([, t]) => t.left < t.total).map(([id, t]) => `${rules.clutter.crops[id]!.name} ${Math.round((t.left / t.total) * 100)} %`).join(', '))] : []),
  ];
}
