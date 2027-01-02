import { footOf } from './sim/houses';
import { placeProblem, spotsOf } from './sim/templates';
import { buildingModel, chosenBuilding } from './ui/library';
import { growPlants, LANDS, landscapeOf, treesOf } from './sim/landscape';
import { pit } from './sim/lakes';
import { enlarge, groundOf, landMap, MAP_SIZE, standingOf, tileOfGround } from './sim/mapTools';
import { smoothed } from './sim/shaping';
import { VYCHOZI_DOMY } from './sit/domy';
import { bezStaveb, mestoNaMape } from './sit/mestoNaMape';
import { SMES } from './sit/osada';
import { range, segments } from './ui/fields';
import { type LandHost, openLandDialog } from './ui/landDialog';
import { pics } from './ui/pictures';
import { MAP_SIDES, mapFields, townFields, waterFields } from './ui/sidebox';
import * as THREE from 'three';
import { CameraRig, Overlay, pick, pickLevels, View } from './render/view';
import { survey } from './render/survey';
import { unitUnder, clutterUnder, type Thing, thingKey, thingLives, thingMark, thingTile, thingUnder } from './render/things';
import { type Trim, trimMark, trimUnder } from './render/trims';
import { removal, selectionPanel } from './ui/selection';
import { massifSize } from './sim/massif';
import { massifShape, addMound, fillShape, trimShape, gullyShape, moatShape, type Mound, moundShape, sealingSoil, type Shape, type Shaped, terraceShape } from './sim/shaping';
import { EYE, Walker } from './render/walker';
import { itemSpot, sideAt, turnSpot } from './sim/place';
import { jeKriva, KrivyPaprsek, nastavKrivku, odVysky, otoc, ven, zapni, zpet } from './render/krivka';
import { ohniMapu, type Volby } from './sit/generator';
import { ctiKrivost, krivostPanel, naMapu, zapisKrivost } from './ui/krivost';
import { LEVEL_H, MAX_LEVEL, MIN_LEVEL, TICKS_PER_SECOND } from './sim/constants';
import { roadAt, SQUARE, townGround } from './sim/roads';
import type { UnitTuning } from './sim/army/tuning';
import { UnitLabel } from './ui/unitStats';
import { gathers, type Rules, type SoilRule, validateSoils, validateWalls, type WallRule } from './sim/rules';
import { type Command, type MapFile, type SaveFile, type Unit, validateMap, World } from './sim/world';
import { db, download, loadBuiltInMaps, loadRules, type SavedGame } from './storage';
import { fillGap } from './sim/stairs';
import { floatingHit, pierAt } from './sim/edges';
import { CAMPS, pitchProblem, slotFor, tentAt } from './sim/camp';
import { CENTER, clutterProblem, edgeAt, edgeKey, fenceProblem, fieldProblem, isWicket, slotKey, SLOTS } from './sim/clutter';
import { ghostGeometry } from './render/clutterView';
import { CROP, laying } from './ui/clutterCatalog';
import { vineFace } from './render/vines';
import { arborSlot, arborVine, vineProblem, vinesAt, ALREADY_CUT, FROM_TOP, doorProblem, nextOpening, openingAt, openingWide, houseCovers, houseStyle, SIDES, unitBase, waysOf, wayThrough, cutAt, cutProblem, isMasonry, lookFits, sameUnit } from './sim/houses';
import { MeshBuilder } from './render/meshBuilder';
import { footprint, hasWalk } from './sim/walls';
import { deckMiddle, planSpan, sliceOf, spanTiles, towerAt, type Viaduct } from './sim/viaducts';
import { Gauges } from './ui/gauges';
import { el } from './ui/dom';
import { type FilesHost, readFile, saveDialog } from './ui/filesDialog';
import { StepHistory } from './ui/history';
import { walkbar } from './ui/walkbar';
import { Menu, type MenuHost, SHAPERS } from './ui/menu';
import { buildPage } from './ui/page';
import type { Mark } from './sim/world';
import { StructureMenu } from './ui/structureMenu';
import { homeAt, placeAt, SPOTS, spotOf } from './sim/homes';
import { unitPanel } from './ui/units';
import { Marquee, TroopBar } from './ui/troops';
import { attacks, choose, embarks, guarded, mates, panelHeld, panelKey, many, Taps } from './ui/unitClick';
import { buildingAt } from './sim/army/places';
import { straighten, brushOffsets, line, type ToolId, toolInfo, type ToolSettings } from './ui/tools';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

buildPage('canvas');
const PARAMS = new URLSearchParams(location.search);
/** Tvar křivé mapy; null = klasická. Drží se po celou dobu stránky a panel ho mění. */
const KRIVOST: Volby | null = PARAMS.has('krivost') ? ctiKrivost(PARAMS.get('krivost')!) : null;
/** Soubor hry nebo mapy, ke kterému patří i tvar. */
type SKrivosti<T> = T & { krivost?: Partial<Volby> };
const SOILS_KEY = 'hradby-povrchy';
const WALLS_KEY = 'hradby-druhy';
const UNITS_KEY = 'hradby-jednotky';

/** Krok zpět: svět a stav, do kterého se má vrátit; bez stavu se jen ukáže původní svět. */
interface Step { world: World; mark: Mark | null; shape: Partial<Volby> | null }

/** Nástroje, které s klávesou Alt mažou. */
const WIPERS: ReadonlySet<ToolId> = new Set<ToolId>(['house', 'wall', 'tower', 'gate', 'road', 'bridge', 'clutter', 'crop', 'tree', 'rock', 'culvert', 'source']);
class Game {
  world!: World;
  private view!: View;
  private debt = 0;
  private time = 0;
  private last = performance.now();
  private frames = 0;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  private readonly overlay = new Overlay();
  /** Náhled věci, kterou nástroj Vybavení položí. */
  private readonly ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72 }));
  private ghostKey = '';
  /** Zvýraznění vybrané věci. */
  private readonly mark = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72 }));
  private readonly canvas = $<HTMLCanvasElement>('view');
  private readonly keys = new Set<string>();
  readonly menu: Menu;
  private readonly s: ToolSettings;
  private pointer = { x: 0, y: 0, inside: false };
  /** Vybrané postavy. */
  private unitIds: number[] = [];
  private unitSeen = '';
  /** Naposledy položená věc a kde přitom byla myš. */
  private placed: { key: number; x: number; y: number } | null = null;
  /** Rozdělané tažení nástrojem. */
  /** Díl naposledy postavené hradby s ochozem za zdí, kterému tlačítko prohodí stranu. */
  private lastWall: number | null = null;
  private drag: { from: THREE.Vector3; last: THREE.Vector3; level: number; /** Mažou se jen drobnosti. */ item?: boolean; /** Tažení s klávesou Alt nebo pravým tlačítkem maže. */ wipe?: boolean; /** Pravé tlačítko; jinak levé. */ right?: boolean; /** Domy v obdélníku: provede se až po puštění. */ rect?: boolean; done: Set<number>; /** Dům: tažení začalo na domě, takže jen přidává podlaží. */ onHouse: boolean; /** Klik věc otočil, tažení už nic nepokládá. */ turned?: boolean; /** Klik vyřízl blok domu, tažení už nemaže. */ cut?: boolean; /** Kopec: terén na začátku tahu a co k němu tah přidává. */ mound?: { base: Int8Array; stroke: Map<number, number>; sent: string } } | null = null;
  /** Poslední spočítaný tvar terénu; platí, dokud se nezmění zadání ani svět. */
  private lastShape: { key: string; shape: Shaped } | null = null;
  /** Věc vybraná nástrojem Vybrat a stav světa, pro který je popis spočítaný. */
  private chosen: { thing: Thing; rev: string; tiles: number[] } | null = null;
  private readonly gauges: Gauges = new Gauges({
    canvas: this.canvas, camera: () => this.rig.camera, place: (x, z) => ven(x, z) as [number, number],
    read: (x, z) => {
      const p = this.world.probe(x, z);
      const [tx, ty] = [Math.floor(x), Math.floor(z)];
      const road = roadAt(this.world, tx, ty);
      return { ...p, soil: p.soil.name, wet: p.soil.capacity > 0 ? p.wet : null, road: road && (road.half !== null ? road.name : `${road.name.split(': ')[1] ?? road.name}, ${townGround(this.world)[this.world.tile(tx, ty)] === SQUARE ? 'náměstí' : 'ulice'}`) };
    },
    toast: (t) => this.menu.toast(t), changed: () => this.menu.refreshOptions(),
  });
  /** Povrchy upravené v editoru; platí pro každou mapu, která nemá vlastní. */
  private mySoils: Record<string, SoilRule> | undefined;
  private myWalls: Record<string, WallRule> | undefined;
  /** Jen co hráč na vlastnostech postav změnil. */
  private myUnits: UnitTuning | undefined;
  private readonly unitLabel = new UnitLabel<Unit>();
  private shift = false;
  private alt = false;
  private readonly local = new StructureMenu();
  /** Hráč na procházce; null = pohled shora. */
  walker: Walker | null = null;
  private spaceAt = 0;
  private camDrag: { button: number; x: number; y: number; moved: number } | null = null;

  constructor(private readonly rules: Rules, private readonly builtIn: MapFile[], private custom: MapFile[]) {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Stíny lesa jsou drahé, kreslí se znovu, jen když se něco pohnulo.
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = new THREE.Color('#9fbccb');
    this.scene.add(this.overlay.group, this.ghost, this.mark);
    // Až po hladině, jinak by ji voda překreslila.
    this.ghost.renderOrder = this.mark.renderOrder = 3;
    this.mySoils = readStored(SOILS_KEY, validateSoils);
    this.myWalls = readStored(WALLS_KEY, validateWalls);
    // Nesmysly v zápisu vynechá tune().
    this.myUnits = readStored(UNITS_KEY, () => []);
    this.menu = new Menu(this.host(), 'inspect');
    this.s = this.menu.s;
    $('krivost').hidden = !KRIVOST;
    this.sidePanels();
    this.shapePanel();
    this.bindInput();
    const wanted = PARAMS.get('mapa');
    this.start(this.maps().find((m) => m.id === wanted) ?? builtIn[0]!);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** Co společné menu potřebuje od klasické hry. */
  private host(): MenuHost {
    const game = this;
    return {
      net: false, rules: this.rules, lacks: () => null,
      get world() { return game.world; }, get climate() { return game.world.climate; }, get water() { return game.world.water; }, get fire() { return game.world.fire; }, harvest: () => game.world.harvest(),
      command: (c) => this.command(c), setClimate: (change) => this.command({ type: 'climate', change }),
      toolChanged: () => { this.drag = null; }, history: (what) => this.travel(what),
      reset: () => this.reset(), pickMap: (id) => { const m = this.maps().find((x) => x.id === id); if (m) this.start(m); },
      files: this.files(), walk: () => this.setWalking(true),
      leaving: () => { if (!this.unsaved.has(this.world)) return true; this.leaveDialog(); return false; },
      setArrows: (on) => { this.view.showArrows = on; }, setDrawings: (on) => { this.view.drawings = on; },
      get canFlip() { return game.lastWall !== null && game.world.structures[game.lastWall]?.inner !== undefined; },
      flip: () => { if (this.lastWall !== null) this.flipWalk(this.lastWall); },
      get chosen() { return game.chosen !== null; }, get gauges() { return game.gauges.count; },
      clearGauges: () => this.gauges.clear(),
      inspectOptions: (box) => this.inspectOptions(box), unitOptions: (box) => this.unitOptions(box),
      keepSoils: (soils) => { this.mySoils = structuredClone(soils); this.store(SOILS_KEY, soils); },
      keepWalls: (walls) => { this.myWalls = structuredClone(walls); this.store(WALLS_KEY, walls); },
      keepUnits: (units) => this.keepUnits(units),
    };
  }
  // ------------------------------------------------ panely vpravo

  private readonly town = { d: { ...VYCHOZI_DOMY }, look: { zastavba: 'mestska', material: SMES, opevneni: 'kamen', ulice: 'kocici' }, seed: 1 };
  private readonly land = landscapeOf('ostrov', 1 + Math.floor(Math.random() * 999));
  private newSize = { w: 48, h: 48 };
  private margin = 6;
  private grid = false;
  private sidePanels(): void {
    const { town } = this;
    const roads = Object.keys(this.rules.roads);
    if (!roads.includes(town.look.ulice)) town.look.ulice = roads.find((id) => this.rules.roads[id]!.half === null) ?? roads[0]!;
    const build = (): void => {
      const map = mestoNaMape(this.world, town.d, town.look, town.seed);
      if (!map) { this.menu.toast('Na mapě není dost suché země pro město.'); return; }
      this.swap(map, 'Město stojí.');
    };
    $('layoutBox').replaceChildren(...townFields({
      rules: this.rules, d: town.d, look: town.look, change: (_, f) => f(), build,
      again: () => { town.seed++; build(); }, clear: () => this.swap(bezStaveb(this.world), 'Mapa je bez staveb.'),
    }));
    $('mapaBox').replaceChildren(...mapFields({
      create: () => openLandDialog(this.landHost()), plant: () => openLandDialog(this.landHost(), true), view: (top) => { this.rig.pitch = top ? 1.5 : 0.82; if (top) this.rig.yaw = 0; else this.rig.yaw = Math.PI / 4; },
      grid: this.grid, setGrid: (on) => { this.grid = on; }, sides: MAP_SIDES, amount: this.margin, limits: [2, 24, 1], setAmount: (n) => { this.margin = n; }, enlarge: (side) => this.enlarge(side),
    }));
    $('waterBox').replaceChildren(...waterFields({ refill: () => this.command({ type: 'refill', empty: false }), forward: () => { for (let i = 0; i < 20 * TICKS_PER_SECOND; i++) this.world.step(); this.flushEvents(); this.menu.refreshStats(); }, empty: () => this.command({ type: 'refill', empty: true }) }));
  }
  /** Vymění mapu a nechá hráči zásoby; je to jeden krok zpět. */
  private swap(map: MapFile, text: string, recenter = false): void {
    const world = this.fresh(map);
    world.stock = { ...this.world.stock };
    this.replace(world, recenter, text);
    this.unsaved.add(world);
  }
  private enlarge(side: string): void {
    const n = this.margin;
    const on = (...s: string[]): number => (side === 'k' || s.includes(side) ? n : 0);
    const add = { north: on('s'), east: on('v'), south: on('j'), west: on('z') };
    const { w, h } = this.world;
    if (w + add.east + add.west > MAP_SIZE.max || h + add.north + add.south > MAP_SIZE.max) { this.menu.toast(`Mapa smí mít nejvýš ${MAP_SIZE.max} × ${MAP_SIZE.max} čtverců.`); return; }
    const { x, z } = this.rig.target;
    this.swap(enlarge(this.world.toMap(this.world.map.id, this.world.map.name, this.world.map.description.replace(/\d+ × \d+ čtverců/, `${w + add.east + add.west} × ${h + add.north + add.south} čtverců`)), add), `Mapa má teď ${w + add.east + add.west} × ${h + add.north + add.south} čtverců.`);
    // Pohled zůstane nad stejným místem.
    if (!jeKriva()) { this.rig.target.x = x + add.west; this.rig.target.z = z + add.north; }
  }
  private landHost(): LandHost {
    const { newSize, land } = this;
    return {
      rules: this.world.rules, land,
      size: (changed, again) => [
        segments<number | null>('', [32, 48, 72, 100].find((n) => newSize.w === n && newSize.h === n) ?? null, pics('velikost', [[32, 'malá'], [48, 'střední'], [72, 'velká'], [100, 'obří']]), (n) => { newSize.w = newSize.h = n!; again(); }, 4),
        range((v) => `Šířka: ${v} čtverců`, newSize.w, MAP_SIZE.min, MAP_SIZE.max, 1, (v) => { newSize.w = v; changed(); }), range((v) => `Délka: ${v} čtverců`, newSize.h, MAP_SIZE.min, MAP_SIZE.max, 1, (v) => { newSize.h = v; changed(); }),
      ],
      ground: () => groundOf(newSize.w, newSize.h),
      create: () => { this.swap(landMap(land, newSize.w, newSize.h, this.world.rules, land.kind === 'prazdna' ? 'Prázdná mapa' : `${LANDS[land.kind]} ${land.seed}`), 'Nová mapa je hotová.', true); },
      standing: () => standingOf(this.world),
      replant: () => {
        const { ground, levels, wet, height, free } = standingOf(this.world);
        const trees = [...treesOf(growPlants(land.plants, land.seed, height, ground, levels, wet, this.world.rules.trees, free), land.seed, this.world.rules.trees)].map(([c, list]): [number, typeof list] => [tileOfGround(this.world.w, c), list]);
        this.command({ type: 'replant', trees });
      },
    };
  }

  private store(key: string, value: unknown): void { try { localStorage.setItem(key, JSON.stringify(value)); } catch { this.menu.toast('Nepodařilo se to uložit do prohlížeče.'); } }

  private maps(): MapFile[] { return [...this.builtIn, ...this.custom]; }

  // ------------------------------------------------ svět

  private fresh(map: MapFile): World { return new World(structuredClone(map), this.rules, { soils: map.soilRules ?? this.mySoils, walls: map.wallRules ?? this.myWalls, units: map.unitRules ?? this.myUnits }); }

  private start(map: SKrivosti<MapFile>): void { this.replace(this.fresh(map), true, `Mapa: ${map.name}`, map.krivost); }

  // ------------------------------------------------ zpět a znovu

  /** Kroky zpět; výměna mapy je krok jako každý jiný. Velká mapa si jich kvůli paměti pamatuje míň. */
  private readonly steps = new StepHistory<Step>((step) => this.revert(step), () => this.menu.showHistory(this.steps), () => Math.round(Math.min(50, Math.max(20, 130_000 / (this.world.w * this.world.h)))));
  /** Rozdělaný krok: jedno tažení i s tím, co po něm hned přijde, se vrací najednou. */
  private action: { before: Step; seen: string; added: boolean } | null = null;
  /** Čím krok vznikl; tah jedním posuvníkem nezaloží další. */
  private sliderKey = '';
  /** Tvar křivé mapy před posledním pohybem posuvníku. */
  private shapeWas: Partial<Volby> | null = KRIVOST ? zapisKrivost(KRIVOST) : null;

  private now(): Step { return { world: this.world, mark: this.world.mark(), shape: KRIVOST ? zapisKrivost(KRIVOST) : null }; }
  /** Změní se s každou úpravou mapy, ne s vodou a časem. */
  private seen(): string { const { rev, climate, units, army } = this.world; return JSON.stringify([rev, { ...climate, time: 0, flows: 0 }, units.map((u) => army.side(u)).join()]); }

  private begin(): void {
    if (this.action) return;
    this.action = { before: this.now(), seen: this.seen(), added: false };
    // Tažení drží krok otevřený, jinak skončí s příkazy, které přišly spolu.
    queueMicrotask(() => { if (!this.drag) this.finish(); });
  }
  private finish(): void { this.action = null; }
  /** Zapíše krok, jakmile příkaz opravdu něco změnil. */
  private commit(key: string): void {
    const a = this.action;
    if (!a || a.added || a.seen === this.seen()) return;
    a.added = true;
    const slider = document.querySelector('input[type="range"]:active') ? key : '';
    if (slider && slider === this.sliderKey) return;
    this.sliderKey = slider;
    this.steps.add(a.before);
  }

  private keepUnits(units: UnitTuning): void { this.myUnits = structuredClone(units); this.store(UNITS_KEY, units); }
  /** Zpět nebo Znovu; uprostřed tažení a na procházce počká. */
  private travel(what: 'undo' | 'redo'): void {
    if (this.drag || this.walker) return;
    this.finish();
    this.sliderKey = '';
    const { world } = this;
    const { units } = world.rules;
    if (what === 'undo' ? this.steps.undo() : this.steps.redo()) {
      // Vrácené vlastnosti postav neplatí ani pro další nové mapy.
      if (this.world === world && world.rules.units !== units) this.keepUnits(world.tuning());
      return;
    }
    this.menu.toast(what === 'undo' ? 'Není co vracet.' : 'Není co opakovat.');
  }
  private revert(step: Step): Step {
    // Svět, který se vyměnil, se od té doby nezměnil, stačí ho znovu ukázat.
    const other = step.world !== this.world;
    const now: Step = other ? { world: this.world, mark: null, shape: KRIVOST ? zapisKrivost(KRIVOST) : null } : this.now();
    const bent = JSON.stringify(step.shape) !== JSON.stringify(now.shape);
    if (bent) this.takeShape(step.shape ?? {});
    if (other) { if (step.mark) step.world.restore(step.mark); this.show(step.world, true); } else {
      if (step.mark) this.world.restore(step.mark);
      if (bent) { this.bend(); this.view.bend(); }
      this.unsaved.add(this.world);
      if (this.chosen && !thingLives(this.world, this.chosen.thing)) this.chosen = null;
      if (this.lastWall !== null && this.world.structures[this.lastWall]?.type !== 'wall') this.lastWall = null;
      this.local.close();
      this.menu.refresh();
    }
    return now;
  }
  /** Tlačítko v hlášce vrátí jen krok, ke kterému patří. */
  private undoOf(step: Step | undefined): { name: string; run: () => void } {
    return { name: 'Vrátit zpět', run: () => { if (step && this.steps.last === step) this.travel('undo'); else this.menu.toast('Od té doby se změnilo i něco jiného. Použij tlačítko Zpět nahoře.'); } };
  }

  /** Vymění svět. Původní zůstane mezi kroky zpět, jinak by jeden stisk zahodil celou stavbu. */
  private replace(world: World, recenter: boolean, text: string, shape?: Partial<Volby>): void {
    const before = this.world as World | undefined;
    if (before) { this.finish(); this.sliderKey = ''; this.steps.add({ world: before, mark: null, shape: KRIVOST ? zapisKrivost(KRIVOST) : null }); }
    this.takeShape(shape);
    this.show(world, recenter);
    if (before) this.menu.toast(text, this.undoOf(this.steps.last));
  }

  private show(world: World, recenter: boolean): void {
    this.setWalking(false);
    if (this.view) { this.scene.remove(this.view.group); this.view.dispose(); }
    this.gauges.clear();
    this.local.close();
    this.chosen = null;
    this.lastWall = null;
    this.world = world;
    this.bend();
    this.view = new View(world);
    this.view.showArrows = this.menu.arrows.checked;
    this.view.drawings = this.menu.drawings.checked;
    this.scene.add(this.view.group);
    this.drag = null;
    this.debt = 0;
    if (recenter) {
      const [cx, cz] = ven(world.w / 2, world.h / 2);
      this.rig.target.set(cx, 0.8, cz);
      this.rig.distance = Math.max(world.w, world.h) * 1.45;
    }
    this.fillMaps();
    this.menu.showHint(this.world.map.description || this.world.map.name);
    this.menu.refresh();
  }

  /** Ohne mapu do zadaného tvaru; klasická mapa zůstane rovná. */
  private bend(): void {
    if (!KRIVOST) return;
    const { P, mira, mereni } = ohniMapu(this.world.w, this.world.h, KRIVOST);
    nastavKrivku(this.world.w, this.world.h, P);
    this.shape?.ukaz(mereni, mira);
    const q = new URLSearchParams(location.search);
    q.set('krivost', JSON.stringify(zapisKrivost(KRIVOST)));
    history.replaceState(null, '', `?${q}`);
  }
  private shape: ReturnType<typeof krivostPanel> | null = null;
  private bending = false;
  /** Posuvník se pohnul: jednou za snímek se mapa ohne znovu a kamera zůstane nad stejným místem. */
  private reshape(): void {
    if (this.bending) return;
    this.bending = true;
    requestAnimationFrame(() => {
      this.bending = false;
      const { target } = this.rig;
      const at = zpet(target.x, target.z) ?? [this.world.w / 2, this.world.h / 2];
      this.bend();
      [target.x, target.z] = ven(...(at as [number, number]));
      this.view.bend();
    });
  }
  private shapePanel(): void {
    if (KRIVOST) this.shape = krivostPanel($('krivostBox'), KRIVOST, () => {
      this.unsaved.add(this.world);
      const key = document.querySelector('input[type="range"]:active') ? 'krivost' : '';
      if (!key || key !== this.sliderKey) this.steps.add({ world: this.world, mark: this.world.mark(), shape: this.shapeWas });
      this.sliderKey = key;
      this.shapeWas = zapisKrivost(KRIVOST);
      this.reshape();
    });
  }
  /** Převezme tvar uložený s hrou nebo mapou. */
  private takeShape(k: Partial<Volby> | undefined): void {
    if (!KRIVOST || !k) return;
    Object.assign(KRIVOST, naMapu(k));
    this.shapeWas = zapisKrivost(KRIVOST);
    this.shapePanel();
  }
  /** Uložená data i s tvarem mapy. */
  private withShape<T extends object>(data: T): SKrivosti<T> { return KRIVOST ? { ...data, krivost: zapisKrivost(KRIVOST) } : data; }
  /** Otevře hru uloženou v prohlížeči; hra z křivé mapy se otevře na křivé. */
  openGame(g: SavedGame): void {
    if (g.krivost && !KRIVOST) {
      const href = `./hra.html?krivost=1&hra=${encodeURIComponent(g.name)}`;
      if (this.unsaved.has(this.world)) this.leaveDialog(href, 'Otevřít hru na křivé mapě?'); else location.href = href;
      return;
    }
    this.replace(World.load(g.data, this.rules), true, `Načtená hra: ${g.name}`, g.krivost);
  }

  /** Světy změněné od posledního uložení; odchod na úvodní stránku na ně upozorní. */
  private readonly unsaved = new WeakSet<World>();

  command(c: Command): void {
    // Rozkazy postavám a plynutí času se nevracejí.
    const step = !['move', 'gather', 'enter', 'leave', 'order', 'march'].includes(c.type);
    if (step) this.begin();
    this.world.apply(c);
    if (step) this.commit(`${c.type} ${'tile' in c ? c.tile : ''}`);
    this.unsaved.add(this.world);
    this.flushEvents();
  }

  private flushEvents(): void {
    const texts = new Set(this.world.events.map((e) => e.text));
    this.world.events = [];
    for (const t of texts) this.menu.toast(t);
  }

  // ------------------------------------------------ procházka

  setWalking(on: boolean): void {
    if (on === (this.walker !== null)) return;
    const { rig } = this;
    this.keys.clear();
    this.drag = this.camDrag = null;
    this.local.close();
    this.pointer.inside = false;
    if (on) {
      this.walker = new Walker(this.world, () => this.view.solid);
      const [x, z] = zpet(rig.target.x, rig.target.z) ?? [this.world.w / 2, this.world.h / 2];
      this.walker.place(x, z, otoc(x, z, rig.yaw, true));
      this.lockMouse();
    } else {
      const { pos, yaw } = this.walker!;
      const [x, z] = ven(pos.x, pos.z);
      rig.target.set(x, rig.target.y, z);
      rig.yaw = otoc(pos.x, pos.z, yaw);
      this.walker = null;
      if (document.pointerLockElement) document.exitPointerLock();
    }
    this.view.forest.brisk = on;
    rig.setEyes(on);
    document.body.classList.toggle('walking', on);
    $('cross').hidden = $('walkbar').hidden = !on;
    this.refreshWalkbar();
  }

  /** Prohlížeč smí zamčení myši odmítnout; pak se rozhlíží tažením. */
  private lockMouse(): void {
    try { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => undefined); } catch { /* rozhlíží se tažením */ }
  }

  private refreshWalkbar(): void {
    if (!this.walker) return;
    walkbar(this.walker.flying);
  }

  private setFlying(on: boolean): void { this.walker!.setFlying(on); this.refreshWalkbar(); }

  private walk(dt: number): void {
    const k = (...codes: string[]): number => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const { flying } = this.walker!;
    this.walker!.update(dt, {
      ahead: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), aside: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
      rise: flying ? k('Space') - k('KeyC') : 0, jump: k('Space') === 1, fast: this.shift,
    });
    const { pos, yaw, pitch } = this.walker!;
    const { camera, target } = this.rig;
    target.copy(pos);
    this.walker!.aim(camera);
    if (!jeKriva()) return;
    // Hráč chodí po mapě simulace, oči má v ohnutém obraze.
    [target.x, target.z] = [camera.position.x, camera.position.z] = ven(pos.x, pos.z);
    camera.quaternion.setFromEuler(new THREE.Euler(pitch, otoc(pos.x, pos.z, yaw), 0, 'YXZ'));
  }

  /** Otevře nebo zavře nejbližší bránu či padací most, na který se hráč dívá. */
  private useGate(): void {
    const { pos, yaw } = this.walker!;
    const seen = new Set<number>();
    for (let d = 0.1; d <= 2; d += 0.1) {
      const [x, y] = [Math.floor(pos.x - Math.sin(yaw) * d), Math.floor(pos.z - Math.cos(yaw) * d)];
      const tile = this.world.tile(x, y);
      if (!this.world.isLand(x, y) || seen.has(tile)) continue;
      seen.add(tile);
      const v = this.world.structures[tile] ? null : this.world.viaductAt(x, y);
      // Most vysoko nad hlavou nebo hluboko pod nohama není na dosah.
      if (v && Math.abs(deckMiddle(v, x, y) - pos.y) > 2 * EYE) continue;
      if (this.toggleGate(tile)) return;
    }
    this.menu.toast('Žádná brána není na dosah.');
  }

  private walkKey(e: KeyboardEvent): void {
    if (e.code === 'Space') {
      e.preventDefault();
      // Dvojí stisk mezerníku také zapne a vypne létání.
      const now = performance.now();
      if (now - this.spaceAt < 280) { this.setFlying(!this.walker!.flying); this.spaceAt = 0; } else this.spaceAt = now;
    } else if (e.code === 'KeyF') this.setFlying(!this.walker!.flying);
    else if (e.code === 'KeyE') this.useGate();
    else if (e.code === 'KeyV' || e.code === 'Escape') this.setWalking(false);
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    // Pevný krok simulace; když počítač nestíhá, hra zpomalí, ale výpočet zůstane přesný.
    this.debt += dt * this.menu.speed * TICKS_PER_SECOND;
    const limit = performance.now() + 24;
    while (this.debt >= 1) {
      this.world.step();
      this.debt--;
      if (performance.now() > limit) { this.debt = Math.min(this.debt, 1); break; }
    }
    this.flushEvents();
    if (!this.walker) this.moveCamera(dt);
    this.hover();
    this.overlay.showGrid(this.world, this.grid);
    this.view.update(dt, this.time, this.rig.target);
    (this.scene.background as THREE.Color).copy(this.view.day.backdrop);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x !== w || size.y !== h) {
      this.renderer.setSize(w, h, false);
      this.rig.camera.aspect = w / h;
      this.rig.camera.updateProjectionMatrix();
    }
    // Až po view.update, aby hráč narážel do staveb tak, jak právě vypadají.
    if (this.walker) this.walk(dt); else this.rig.apply(this.world);
    this.view.aim(this.rig.camera, h);
    if (this.view.shadowsDirty) { this.renderer.shadowMap.needsUpdate = true; this.view.shadowsDirty = false; }
    this.renderer.render(this.scene, this.rig.camera);
    this.measure();
    if (this.frames++ % 10 === 0) this.menu.refreshStats();
    // Přestavěná budova má hned nový popis.
    if (this.s.tool === 'inspect' && this.chosen && this.chosen.rev !== this.surveyRev() && !this.sliding()) this.menu.refreshOptions();
    if (this.s.tool === 'unit') {
      const seen = `${panelKey(this.world.army, this.squad(), this.world.units.length)};${this.squad().map((u) => `${u.home?.tile}.${u.home?.spot}`).join()}`;
      if (seen !== this.unitSeen && this.frames % 15 === 0 && !panelHeld()) { this.unitSeen = seen; this.menu.refreshOptions(); }
    }
    this.view.unitMarks = this.s.unitMarks;
    this.view.active = new Set(this.s.tool === 'unit' && this.s.unitMode === 'place' ? [] : this.squad().map((u) => u.id));
    this.showThing(this.mark, this.s.tool === 'inspect' && this.chosen && thingLives(this.world, this.chosen.thing) ? this.chosen.thing : null);
  }

  /** Drží hráč posuvník v panelu? Panel se pak nesmí překreslit. */
  private sliding(): boolean { return document.querySelector('#options input[type="range"]:active') !== null; }

  private moveCamera(dt: number): void {
    const k = (code: string): number => (this.keys.has(code) ? 1 : 0);
    const v = dt * this.rig.distance * 0.7;
    this.rig.pan((k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft')) * v, (k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown')) * v);
    this.rig.yaw += (k('KeyQ') - k('KeyE')) * dt * 1.8;
    this.rig.pitch += (k('PageUp') - k('PageDown')) * dt;
  }

  // ------------------------------------------------ měření hloubky

  private measure(): void {
    const p = this.s.tool === 'measure' && this.pointer.inside && !this.camDrag ? this.target() : null;
    this.gauges.update(p && { x: p.x, z: p.z, sx: this.pointer.x, sy: this.pointer.y });
  }

  // ------------------------------------------------ nástroje

  private ray(): THREE.Ray {
    const r = new THREE.Raycaster();
    const { clientWidth: w, clientHeight: h } = this.canvas;
    r.setFromCamera(new THREE.Vector2((this.pointer.x / w) * 2 - 1, 1 - (this.pointer.y / h) * 2), this.rig.camera);
    if (!jeKriva()) return r.ray;
    // Ohnutý paprsek se přiloží k místu, kam myš právě ukazuje.
    const ray = new KrivyPaprsek(r.ray);
    const hit = pick(this.world, ray, true);
    return hit ? ray.dopadl(hit) : ray;
  }

  private target(): THREE.Vector3 | null {
    if (this.drag?.mound) return pickLevels(this.world, this.drag.mound.base, this.ray());
    const terrain = ['raise', 'lower', 'level', 'smooth', 'lake', 'hill', 'massif', 'gully', 'fill', 'terrace'].includes(this.s.tool);
    // Při tažení hradby se míří na terén, jinak by paprsek zachytávala právě stavěná zeď.
    const rising = this.s.tool === 'wall' || this.s.tool === 'bridge' || (this.s.tool === 'house' && !this.drag?.onHouse);
    const ray = this.ray();
    const p = pick(this.world, ray, !terrain && !(rising && this.drag && !this.drag.wipe), this.s.tool === 'house');
    if (!p || this.s.tool !== 'clutter' || this.s.clutterMode !== 'one') return p;
    const hit = floatingHit(this.world, ray.origin, p);
    return new THREE.Vector3(hit.x, hit.y, hit.z);
  }

  private tilesAround(p: THREE.Vector3): number[] {
    const size = toolInfo(this.s.tool).brush ? this.s.brush : 1;
    const c = size % 2 ? 0 : -0.5;
    return brushOffsets(size).map(([dx, dy]) => [Math.floor(p.x + c) + dx, Math.floor(p.z + c) + dy] as const)
      .filter(([x, y]) => this.world.isLand(x, y)).map(([x, y]) => this.world.tile(x, y));
  }

  private vertsAround(p: THREE.Vector3): number[] {
    const c = this.s.brush % 2 ? 0 : -0.5;
    return brushOffsets(this.s.brush).map(([dx, dy]) => [Math.round(p.x + c) + dx, Math.round(p.z + c) + dy] as const)
      .filter(([x, y]) => !this.world.isOuterVertex(x, y)).map(([x, y]) => y * (this.world.w + 1) + x);
  }

  private levelRect(a: THREE.Vector3, b: THREE.Vector3): { x0: number; y0: number; x1: number; y1: number } {
    const cx = (v: number): number => Math.min(this.world.w - 1, Math.max(1, Math.round(v)));
    const cy = (v: number): number => Math.min(this.world.h - 1, Math.max(1, Math.round(v)));
    return { x0: Math.min(cx(a.x), cx(b.x)), y0: Math.min(cy(a.z), cy(b.z)), x1: Math.max(cx(a.x), cx(b.x)), y1: Math.max(cy(a.z), cy(b.z)) };
  }

  private wallTiles(a: THREE.Vector3, b: THREE.Vector3): number[] {
    const [ax, ay] = [Math.floor(a.x), Math.floor(a.z)];
    let [bx, by] = [Math.floor(b.x), Math.floor(b.z)];
    if (this.shift) [bx, by] = straighten(ax, ay, bx, by);
    return line(ax, ay, bx, by).filter(([x, y]) => this.world.isLand(x, y)).map(([x, y]) => this.world.tile(x, y));
  }

  /** Vše, co štětec zasáhl od minulého snímku; rychlý tah tak nevynechá místa. */
  private stroke(p: THREE.Vector3, around: (q: THREE.Vector3) => number[]): number[] {
    const { last } = this.drag!;
    const n = Math.max(1, Math.ceil(last.distanceTo(p) / 0.4));
    const out = new Set<number>();
    for (let i = 0; i <= n; i++) for (const t of around(last.clone().lerp(p, i / n))) out.add(t);
    last.copy(p);
    return [...out];
  }

  /** Štítek postavy pod myší; při tažení a rozmisťování by překážel. */
  private labelUnit(): void {
    if (this.s.tool !== 'unit' || this.s.unitMode !== 'lead' || this.drag || this.aiming || this.marquee.active) return;
    const id = unitUnder(this.world, this.ray(), this.aim());
    const foe = id === null ? undefined : this.world.units.find((u) => u.id === id);
    if (foe) this.unitLabel.show({ army: this.world.army, units: this.world.rules.units, combat: this.rules.combat, squad: this.squad(), foe, x: this.pointer.x, y: this.pointer.y });
  }

  /** Zvýrazní, co nástroj zasáhne, a při tažení štětcem ho rovnou použije. */
  private hover(): void {
    const p = this.pointer.inside && !this.camDrag ? this.target() : null;
    this.unitLabel.hide();
    if (!['clutter', 'crop', 'tree', 'door', 'loggia', 'library', 'erase', 'inspect'].includes(this.s.tool) || !p) this.showGhost([], []);
    if (!p || !SHAPERS.includes(this.s.tool)) this.overlay.preview(this.world, null);
    if (!p) { this.overlay.set(this.world, this.s.tool === 'inspect' ? this.chosen?.tiles ?? [] : [], []); return; }
    const { tool } = this.s;
    this.labelUnit();
    if ((this.drag ? this.drag.wipe : this.alt && WIPERS.has(tool)) && !(tool === 'tree' && this.s.vine !== null)) { this.wipe(p); return; }
    if (tool === 'inspect') { this.hoverInspect(p); return; }
    if (tool === 'clutter' || tool === 'crop') { this.hoverClutter(p); return; }
    if (tool === 'tree' && this.s.vine !== null) { this.hoverVine(p); return; }
    if (tool === 'tree') this.showGhost([], []);
    if (tool === 'door') { this.hoverDoor(p); return; }
    if (tool === 'loggia') { this.hoverLoggia(p); return; }
    if (tool === 'library') { this.hoverLibrary(p); return; }
    if (tool === 'hill') { this.hoverHill(p); return; }
    if (tool === 'lake') { this.hoverLake(p); return; }
    if (SHAPERS.includes(tool)) { this.hoverShape(p); return; }
    if (tool === 'erase' && (this.eraseItem(p) || (!this.s.eraseClutter && this.eraseBlock()))) return;
    if (tool === 'smooth') {
      const verts = this.vertsAround(p);
      if (this.drag) {
        const fresh = this.stroke(p, (q) => this.vertsAround(q)).filter((v) => !this.drag!.done.has(v));
        fresh.forEach((v) => this.drag!.done.add(v));
        if (fresh.length > 0) this.command({ type: 'sculpt', verts: fresh, levels: smoothed(this.world.levels, fresh, (v) => [v - 1, v + 1, v - this.world.w - 1, v + this.world.w + 1].filter((o) => !this.world.isOuterVertex(o % (this.world.w + 1), Math.floor(o / (this.world.w + 1))))) });
      }
      this.overlay.set(this.world, [], verts);
    } else if (tool === 'raise' || tool === 'lower') {
      const verts = this.vertsAround(p);
      if (this.drag) {
        const fresh = this.stroke(p, (q) => this.vertsAround(q)).filter((v) => !this.drag!.done.has(v));
        fresh.forEach((v) => this.drag!.done.add(v));
        if (fresh.length > 0) this.command({ type: 'raise', verts: fresh, delta: tool === 'raise' ? this.s.step : -this.s.step });
      }
      this.overlay.set(this.world, [], verts);
    } else if (tool === 'level') {
      const r = this.levelRect(this.drag?.from ?? p, p);
      const verts: number[] = [];
      for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) verts.push(y * (this.world.w + 1) + x);
      this.overlay.set(this.world, [], verts);
    } else if (tool === 'wall' || this.menu.layingRoad()) {
      this.overlay.set(this.world, this.wallTiles(this.drag?.from ?? p, p), []);
    } else if (tool === 'bridge' && this.s.bridgeTower) this.showBridgeTower(p);
    else if (tool === 'bridge' && this.s.spanKind !== null && this.drag) {
      const { span, tiles } = this.plan(this.drag.from, p);
      this.overlay.set(this.world, tiles.filter(([x, y]) => this.world.isLand(x, y)).map(([x, y]) => this.world.tile(x, y)), [], span !== null, span ? Math.max(span.ha, span.hb) : undefined);
    } else {
      if (this.drag?.rect && !this.isClick(this.drag, p)) { this.drag.last.copy(p); const tiles = this.houseRect(this.drag.from, p, this.drag); if (this.s.camp) { this.showCamp(tiles); return; } const free = this.menu.repainting() ? tiles : tiles.filter((t) => this.world.houseProblem(t, this.menu.spec('house'), this.s.ruined) === null); this.showHouses(free.length > 0 ? free : tiles, free.length > 0); return; }
      const tiles = this.tilesAround(p);
      if (this.drag && !this.drag.rect && tool !== 'unit') {
        const fresh = this.stroke(p, (q) => this.tilesAround(q)).filter((t) => !this.drag!.done.has(t));
        fresh.forEach((t) => this.drag!.done.add(t));
        if (fresh.length > 0) this.useOnTiles(tool, fresh);
      }
      const over = tool === 'bridge' ? this.viaductUnder(p) : null;
      if (over) this.overlay.set(this.world, spanTiles(this.world.spanRule(over), over).map(([x, y]) => this.world.tile(x, y)), [], true, Math.max(over.ha, over.hb));
      else if (tool === 'tower' || tool === 'gate' || (tool === 'bridge' && this.s.spanKind === null)) this.showPlace(tool, tiles[0]);
      else if (tool === 'tree') {
        // Svítí jen dílky, kam se něco z výběru zasadí; když žádný, celý štětec zčervená.
        const free = tiles.filter((t) => this.plantable(t).length > 0);
        this.overlay.set(this.world, free.length > 0 ? free : tiles, [], free.length > 0);
      } else if (tool === 'house' && this.s.camp) this.showCamp(tiles);
      else if (tool === 'house') {
        const free = tiles.filter((t) => this.world.houseProblem(t, this.menu.spec('house'), this.s.ruined) === null);
        const over = this.world.viaductAt(Math.floor(p.x), Math.floor(p.z));
        const deck = over && p.y > deckMiddle(over, Math.floor(p.x), Math.floor(p.z)) - 0.35 ? over : null;
        this.overlay.set(this.world, free.length > 0 ? free : tiles, [], free.length > 0, deck ? Math.max(deck.ha, deck.hb) + 0.02 : undefined);
      } else this.overlay.set(this.world, tiles, []);
    }
  }

  /** Tábor: postaví stany, přidá vybavení, nebo ho uklidí. Klik na stejný stan ho otočí. */
  private camp(tiles: number[]): void {
    const { s, world } = this;
    if (s.campMode === 'pitch') {
      const same = (x: number): boolean => tentAt(world, x)?.kind === s.campTent;
      if (tiles.length === 1 && (this.drag?.done.size ?? 0) <= 1 && same(tiles[0]!)) { this.command({ type: 'camp', do: 'turn', tiles }); return; }
      const fresh = this.drag && !this.drag.rect && this.drag.done.size > 1 ? tiles.filter((x) => !same(x)) : tiles;
      if (fresh.length > 0) this.command({ type: 'camp', do: 'pitch', tiles: fresh, kind: s.campTent, turn: s.campTurn, gear: s.campGear });
    } else if (s.campMode === 'tidy') this.command({ type: 'camp', do: 'tidy', tiles });
    else this.command({ type: 'camp', do: 'equip', tiles, land: s.camp && CAMPS[s.camp].land });
  }
  /** Náhled stanů na vybraných čtvercích. */
  private showCamp(tiles: number[]): void {
    const { s, world } = this;
    if (s.campMode !== 'pitch') { this.showGhost([], []); this.overlay.set(world, tiles, [], true); return; }
    const slot = s.campTurn === null || world.rules.clutter.items[s.campTent]!.tent === 'any' ? slotFor(world, tiles, s.campTent) : CENTER + s.campTurn;
    const free = tiles.filter((t) => pitchProblem(world, t, s.campTent, slot) === null);
    // Stan stejného druhu se klikem jen otočí, náhled by se s ním křížil.
    this.showGhost(tiles.length === 1 && tentAt(world, tiles[0]!)?.kind === s.campTent ? [] : free.map((t) => [t * SLOTS + slot, s.campTent]), []);
    this.overlay.set(world, free.length > 0 ? free : tiles, [], free.length > 0 || tiles.some((t) => tentAt(world, t)?.kind === s.campTent));
  }

  /** Čtverce obdélníku, kterých se tah s domy dotkne: volná místa, nebo hotové domy. */
  private houseRect(a: THREE.Vector3, b: THREE.Vector3, d: { onHouse: boolean; wipe?: boolean }): number[] {
    const { world } = this;
    const [ax, ay, bx, by] = [a.x, a.z, b.x, b.z].map(Math.floor) as [number, number, number, number];
    const out: number[] = [];
    for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) {
      if (!world.isLand(x, y)) continue;
      const o = world.structureAt(x, y);
      const house = o?.type === 'house';
      const tent = tentAt(world, world.tile(x, y)) !== null;
      if (!d.wipe && this.s.camp) { if (!o && world.isLand(x, y)) out.push(world.tile(x, y)); continue; }
      if (d.wipe ? house || tent : this.menu.repainting() ? house && !o.ruined : (house && !o.ruined) === (d.onHouse && !this.s.ruined)) out.push(world.tile(x, y));
    }
    return out;
  }
  private isClick(d: { from: THREE.Vector3 }, p: THREE.Vector3): boolean { return Math.floor(d.from.x) === Math.floor(p.x) && Math.floor(d.from.z) === Math.floor(p.z); }
  /** Zbourá domy i stany na vybraných čtvercích. */
  private wipeTiles(tiles: number[]): void {
    const [tents, rest] = [tiles.filter((t) => tentAt(this.world, t)), tiles.filter((t) => !tentAt(this.world, t))];
    if (tents.length > 0) this.command({ type: 'camp', do: 'strike', tiles: tents });
    if (rest.length > 0) this.command({ type: 'erase', tiles: rest });
  }
  /** Puštění tlačítka po tažení obdélníku; jediný čtverec se chová jako obyčejný klik. */
  private dropHouses(d: NonNullable<Game['drag']>): void {
    const p = this.target() ?? d.last;
    d.rect = false;
    if (this.isClick(d, p)) { d.last.copy(p); return; }
    const tiles = this.houseRect(d.from, p, d);
    // Další krok už by stavěl štětcem, tah je tím hotový.
    this.drag = null;
    if (tiles.length === 0) { this.menu.toast(d.wipe ? 'V obdélníku žádný dům ani stan není.' : d.onHouse || this.menu.repainting() ? 'Tady žádný dům není.' : 'Není tu volné místo.'); this.finish(); return; }
    if (d.wipe) this.wipeTiles(tiles);
    else if (this.s.camp) { this.drag = d; this.camp(tiles); this.drag = null; }
    else if (this.menu.repainting() || this.s.ruined) { this.drag = d; this.useOnTiles('house', tiles); this.drag = null; }
    else this.command({ type: 'build', structure: 'house', tiles, ruined: false, free: this.s.free, spec: this.menu.spec('house') });
    this.finish();
  }

  /** Klávesa Alt mění stavební nástroj na mazání, u domů i pravé tlačítko; štětec přitom nehraje roli. */
  private wipe(p: THREE.Vector3): void {
    const { world } = this;
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    if (this.drag?.rect) {
      const click = this.isClick(this.drag, p);
      this.showGhost([], []);
      this.drag.last.copy(p);
      this.showHouses(click && this.world.isLand(x, y) ? [this.world.tile(x, y)] : this.houseRect(this.drag.from, p, this.drag), false);
      return;
    }
    this.showGhost([], []);
    // Pravý klik na stan ho zbourá i s vybavením kolem.
    if (this.s.tool === 'house' && !this.drag?.item && world.isLand(x, y) && tentAt(world, world.tile(x, y))) {
      const t = world.tile(x, y);
      this.overlay.set(world, [t], [], false);
      if (this.drag && !this.drag.done.has(t)) { this.drag.done.add(t); this.command({ type: 'camp', do: 'strike', tiles: [t] }); }
      return;
    }
    if (this.s.brush === 1 && this.eraseItem(p)) return;
    if (!this.world.isLand(x, y)) { this.overlay.set(this.world, [], []); return; }
    const tile = this.world.tile(x, y);
    this.overlay.set(this.world, [tile], [], false);
    if (!this.drag || this.drag.done.has(tile)) return;
    this.drag.done.add(tile);
    this.command({ type: 'erase', tiles: [tile] });
  }
  private lakeSeen = { key: '', tiles: [] as number[], ok: false, level: 0 };
  private hoverLake(p: THREE.Vector3): void {
    const { world, s: { lake } } = this;
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    if (!world.isLand(x, y)) { this.overlay.set(world, [], []); return; }
    const tile = world.tile(x, y);
    if (lake.way === 'dig') { const W = world.w + 1; this.overlay.set(world, [], [...this.pitAt(p)].map(([v]) => v).filter((v) => !world.isOuterVertex(v % W, Math.floor(v / W)))); return; }
    // Kotlina se hledá znovu, jen když se něco změnilo.
    const key = JSON.stringify([tile, lake.way, lake.level, world.rev.terrain, world.rev.structures]);
    if (key !== this.lakeSeen.key) { const r = world.lakeAt(tile, lake.way === 'level' ? lake.level : null); this.lakeSeen = typeof r === 'string' ? { key, tiles: [tile], ok: false, level: 0 } : { key, tiles: r.tiles, ok: true, level: r.level }; }
    const { tiles, ok, level } = this.lakeSeen;
    this.overlay.set(world, tiles, [], ok, ok ? level : undefined);
  }
  private pitAt(p: THREE.Vector3): Map<number, number> {
    const { world, s: { lake } } = this;
    const W = world.w + 1;
    const c = [Math.min(world.w - 1, Math.max(1, Math.round(p.x))), Math.min(world.h - 1, Math.max(1, Math.round(p.z)))] as const;
    return pit(world.levels, (v) => Math.hypot((v % W) - c[0], Math.floor(v / W) - c[1]), c[1] * W + c[0], lake.radius, lake.depth, (v) => world.isOuterVertex(v % W, Math.floor(v / W)));
  }
  private pourAt(p: THREE.Vector3): void {
    const { world, s: { lake } } = this;
    const tile = world.tile(Math.floor(p.x), Math.floor(p.z));
    if (this.alt) { this.command({ type: 'drain', tile }); return; }
    if (lake.way === 'dig') { const m = this.pitAt(p); if (m.size > 0) this.command({ type: 'sculpt', verts: [...m.keys()], levels: [...m.values()] }); }
    this.command({ type: 'lake', tile, level: lake.way === 'level' ? lake.level : null });
  }

  private showGhost(items: [number, string][], fences: [number, string][], ok = true): void {
    const key = `${items.join()}|${fences.join()}|${ok}|${this.world.rev.terrain}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.geometry.dispose();
    this.ghost.geometry = ghostGeometry(this.world, items, fences);
    this.ghost.material.emissive.set('#000000');
    this.ghost.userData.key = '';
    this.ghost.material.color.set(ok ? '#ffffff' : '#ff5a4a');
    this.ghost.visible = items.length + fences.length > 0;
  }

  /** Obdélník čtverců mezi dvěma body. */
  private areaRect(a: THREE.Vector3, b: THREE.Vector3): { x0: number; y0: number; x1: number; y1: number } {
    const [cx, cy] = [(v: number): number => Math.min(this.world.w - 2, Math.max(1, Math.floor(v))), (v: number): number => Math.min(this.world.h - 2, Math.max(1, Math.floor(v)))];
    return { x0: Math.min(cx(a.x), cx(b.x)), y0: Math.min(cy(a.z), cy(b.z)), x1: Math.max(cx(a.x), cx(b.x)), y1: Math.max(cy(a.z), cy(b.z)) };
  }

  private areaTiles(a: THREE.Vector3, b: THREE.Vector3): number[] {
    const r = this.areaRect(a, b);
    const out: number[] = [];
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) out.push(this.world.tile(x, y));
    return out;
  }

  /** Klik = nejbližší hrana, tažení = plot po mřížce do pravého úhlu, se Shiftem rovně. */
  private fenceEdges(a: THREE.Vector3, b: THREE.Vector3): number[] {
    const { world } = this;
    const [x0, y0, x1, y1] = [Math.round(a.x), Math.round(a.z), Math.round(b.x), Math.round(b.z)];
    const wicket = isWicket(world.rules.clutter.items[this.s.clutterKind]!);
    if (wicket || (x0 === x1 && y0 === y1)) return [edgeKey(world, Math.floor(b.x), Math.floor(b.z), this.sideOf(b))];
    const wide = Math.abs(x1 - x0) >= Math.abs(y1 - y0);
    const [ex, ey] = this.shift ? (wide ? [x1, y0] : [x0, y1]) : [x1, y1];
    const out: number[] = [];
    // Nejdřív delším směrem, pak zahne.
    const [rowY, colX] = wide ? [y0, ex] : [ey, x0];
    for (let x = Math.min(x0, ex); x < Math.max(x0, ex); x++) if (rowY > 0) out.push(edgeKey(world, x, rowY, 3));
    for (let y = Math.min(y0, ey); y < Math.max(y0, ey); y++) if (colX > 0) out.push(edgeKey(world, colX, y, 2));
    return out.filter((e) => { const { x, y, d } = edgeAt(world, e); return world.isLand(x, y) && world.isLand(x + (d === 0 ? 1 : 0), y + d); });
  }

  /** Strana čtverce, ke které je bod nejblíž. */
  private sideOf(p: THREE.Vector3): number { return sideAt(p.x, p.z); }

  /** Zeď domu pod myší: strana čtverce, ke které je bod nejblíž, a podlaží podle výšky. */
  private wallUnder(p: THREE.Vector3): { x: number; y: number; d: number; k: number } | null {
    const { world } = this;
    let [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    let d = this.sideOf(p);
    if (!world.isLand(x, y)) return null;
    if (world.structureAt(x, y)?.type !== 'house') {
      // Těsně před zdí patří klik domu za hranou.
      const [dx, dy] = SIDES[d]!;
      if (!world.isLand(x + dx, y + dy) || world.structureAt(x + dx, y + dy)?.type !== 'house') return null;
      [x, y, d] = [x + dx, y + dy, (d + 2) % 4];
    }
    const s = world.structureAt(x, y)!;
    const { floorHeight, inset } = houseStyle(world, s);
    const ray = this.ray();
    // Zeď musí být natočená ke kameře; z takových je to ta nejbližší, do které dveře jdou.
    let least = Infinity;
    let best = { x, y, d, k: 0 };
    for (const [e, [dx, dy]] of SIDES.entries()) {
      const facing = -(ray.direction.x * dx + ray.direction.z * dy);
      if (facing <= 0.05) continue;
      const wall = 0.5 - inset;
      const t = -((ray.origin.x - x - 0.5) * dx + (ray.origin.z - y - 0.5) * dy - wall) / -facing;
      const hit = ray.at(t, new THREE.Vector3());
      const k = Math.min(s.house!.floors.length - 1, Math.max(0, Math.floor((hit.y - unitBase(world, x, y)) / floorHeight)));
      const aside = Math.max(0, Math.abs((hit.x - x - 0.5) * dy + (hit.z - y - 0.5) * dx) - 0.5);
      const cost = aside + Math.max(0, wall - (p.x - x - 0.5) * dx - (p.z - y - 0.5) * dy) + (doorProblem(world, x, y, e, k) ? 5 : 0);
      if (cost < least) { least = cost; best = { x, y, d: e, k }; }
    }
    return best;
  }

  private hoverDoor(p: THREE.Vector3): void {
    const { world, s } = this;
    const at = this.wallUnder(p);
    if (!at) { this.overlay.set(world, [world.isLand(Math.floor(p.x), Math.floor(p.z)) ? world.tile(Math.floor(p.x), Math.floor(p.z)) : 0], [], false); this.showDoor(null); return; }
    const { x, y, d, k } = at;
    const why = doorProblem(world, x, y, d, k);
    this.overlay.set(world, [], []);
    this.showDoor(at, why === null);
    if (!this.drag || this.drag.done.size > 0) return;
    this.drag.done.add(world.tile(x, y));
    const next = this.alt ? null : nextOpening(openingAt(world, x, y, d, k), s.doorKind, s.doorShape);
    this.command({ type: 'houseDoor', tile: world.tile(x, y), side: d, floor: k, kind: next?.kind ?? null, shape: next?.shape });
    // Menu ukazuje tvar, který na zdi zůstal, a na dalším domě se pokračuje s ním.
    if (why === null && !this.alt && s.doorKind !== null) { s.doorShape = next?.shape ?? null; this.menu.refreshOptions(); }
    if (why === null && next?.kind === 'vrata' && k === 0 && wayThrough(world, x, y, d)) this.menu.toast('Tudy teď vede průjezd na nádvoří.');
  }

  /** Strana hradby, věže nebo brány pod myší, ke které se dá sázet; bere se ta natočená ke kameře. */
  private fortUnder(p: THREE.Vector3): { x: number; y: number; d: number; k: number } | null {
    const { world } = this;
    const fort = (x: number, y: number): boolean => { const s = world.isLand(x, y) ? world.structureAt(x, y) : null; return s !== null && s.type !== 'house' && s.type !== 'bridge'; };
    let [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    if (!fort(x, y)) {
      if (world.isLand(x, y) && world.structureAt(x, y)) return null;
      const [dx, dy] = SIDES[this.sideOf(p)]!;
      if (!fort(x + dx, y + dy)) return null;
      [x, y] = [x + dx, y + dy];
    }
    const { direction } = this.ray();
    let best: { x: number; y: number; d: number; k: number } | null = null;
    let most = -Infinity;
    for (const [d, [dx, dy]] of SIDES.entries()) {
      const facing = -(direction.x * dx + direction.z * dy);
      const worth = (p.x - x - 0.5) * dx + (p.z - y - 0.5) * dy + facing * 0.4 - (vineProblem(world, x, y, d) ? 3 : 0);
      if (worth > most) { most = worth; best = { x, y, d, k: 0 }; }
    }
    return best;
  }

  /** Popínavka: klik ji zasadí k patě zdi, druhý stejný ji odstraní. */
  private hoverVine(p: THREE.Vector3): void {
    const { world, s } = this;
    const [i, j] = [Math.floor(p.x), Math.floor(p.z)];
    const arbor = arborSlot(world, i, j);
    if (arbor >= 0) {
      // Loubí se osází celé, tažením po celé délce tunelu.
      const tile = world.tile(i, j);
      this.showDoor(null);
      this.overlay.set(world, [tile], []);
      if (!this.drag || this.drag.done.has(tile)) return;
      const had = arborVine(world.clutter.get(arbor)!);
      const kind = this.alt || (this.drag.done.size === 0 && had === s.vine) ? null : s.vine;
      this.drag.done.add(tile);
      if (had !== kind) this.command({ type: 'vine', tile, side: -1, kind });
      return;
    }
    const at = this.fortUnder(p) ?? this.wallUnder(p);
    this.overlay.set(world, [], []);
    if (!at) { this.showDoor(null); if (this.drag && this.drag.done.size === 0) { this.drag.done.add(-1); this.menu.toast('Klikni ke zdi domu nebo hradby, nebo na proutěné loubí.'); } return; }
    const { x, y, d } = at;
    const tile = world.tile(x, y);
    const old = vinesAt(world, x, y).find((v) => v.d === d)?.kind;
    this.showDoor({ x, y, d, k: 0 }, old !== undefined || vineProblem(world, x, y, d) === null);
    if (!this.drag || this.drag.done.size > 0) return;
    this.drag.done.add(tile);
    if (this.alt && old === undefined) return;
    this.command({ type: 'vine', tile, side: d, kind: this.alt || old === s.vine ? null : s.vine });
  }

  /** Náhled dveří: svítící obdélník na zdi. */
  private showDoor(at: { x: number; y: number; d: number; k: number } | null, ok = true): void {
    const key = at ? `dvere${Object.values(at).join()}|${ok}|${this.s.doorKind}|${this.world.rev.structures}` : '';
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.geometry.dispose();
    this.ghost.userData.key = '';
    this.ghost.material.emissive.set('#000000');
    this.ghost.visible = at !== null;
    const m = new MeshBuilder();
    if (at) {
      const { world } = this;
      const fort = world.structureAt(at.x, at.y)!.type !== 'house';
      const { inset, floorHeight } = fort ? { inset: 0.5 - vineFace(world, at.x, at.y), floorHeight: 0.8 } : houseStyle(world, world.structureAt(at.x, at.y)!);
      const [dx, dy] = SIDES[at.d]!;
      const off = 0.5 - inset + 0.03;
      const y0 = fort ? world.ground(at.x + 0.5 + dx * off, at.y + 0.5 + dy * off) : unitBase(world, at.x, at.y) + at.k * floorHeight;
      const wide = this.s.tool === 'tree' ? 0.9 : openingWide(this.s.doorKind);
      m.box(at.x + 0.5 + dx * off, at.y + 0.5 + dy * off, dx ? 0.06 : wide, dy ? 0.06 : wide, y0 + 0.02, y0 + floorHeight * 0.8, new THREE.Color('#ffd34d'));
    }
    this.ghost.geometry = m.build();
    this.ghost.material.color.set(ok ? '#ffffff' : '#ff5a4a');
  }

  /** Blok domu, do kterého míří myš; s through paprsek vyříznutými bloky proletí na zeď téhož domu za nimi. empty = za nimi nic není, zbývá prázdný blok. */
  private blockUnder(through: boolean): { x: number; y: number; k: number; t: number; empty?: boolean } | null {
    const { world } = this;
    const ray = this.ray();
    const p = new THREE.Vector3();
    if (ray.direction.y >= -0.01) return null;
    let hole: { x: number; y: number; k: number; t: number; empty: boolean } | null = null;
    for (let t = odVysky(ray, MAX_LEVEL * LEVEL_H + 8), i = 0; i < 12000; i++, t += 0.02) {
      ray.at(t, p);
      const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
      if (!world.isLand(x, y)) { if (p.y < MIN_LEVEL * LEVEL_H) return hole; continue; }
      const s = world.structureAt(x, y);
      if (s?.type !== 'house' || s.ruined) { if (p.y <= world.ground(p.x, p.z)) return hole; continue; }
      const { floorHeight, inset } = houseStyle(world, s);
      const n = s.house!.floors.length;
      const k = Math.floor((p.y - unitBase(world, x, y)) / floorHeight);
      if (k < 0) return hole;
      if (p.y > unitBase(world, x, y) + n * floorHeight + 0.25) continue;
      const cell = (v: number): number => (v < inset ? -1 : v > 1 - inset ? 1 : 0);
      const floor = Math.min(k, n - 1);
      if (!houseCovers(world, x, y, cell(p.x - x), cell(p.z - y), floor)) continue;
      if (through && cutAt(world, x, y, floor)) { hole = { x, y, k: floor, t, empty: true }; continue; }
      // Na podlahu lodžie se nemíří, to by zmizelo podlaží pod ní.
      if (hole && ((hole.x === x && hole.y === y) || !sameUnit(s, world.structureAt(hole.x, hole.y)))) return hole;
      return { x, y, k: floor, t };
    }
    return hole;
  }

  /** Náhled bloku: průsvitná kostka přes celé podlaží čtverce. */
  private showBlock(at: { x: number; y: number; k: number }, ok: boolean): void {
    const key = `blok${at.x},${at.y},${at.k}|${ok}|${this.world.rev.structures}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.geometry.dispose();
    const m = new MeshBuilder();
    const { floorHeight } = houseStyle(this.world, this.world.structureAt(at.x, at.y)!);
    const y0 = unitBase(this.world, at.x, at.y) + at.k * floorHeight;
    m.box(at.x + 0.5, at.y + 0.5, 0.98, 0.98, y0 + 0.01, y0 + floorHeight - 0.01, new THREE.Color('#ffd34d'));
    this.ghost.geometry = m.build();
    this.ghost.userData.key = '';
    this.ghost.material.emissive.set('#000000');
    this.ghost.material.color.set(ok ? '#ffffff' : '#ff5a4a');
    this.ghost.visible = true;
  }

  /** Obrys podlaží, která při tažení obdélníku přibudou nebo zmizí; u nového domu celá jeho výška. */
  private showHouses(tiles: number[], ok: boolean): void {
    const { world } = this;
    this.overlay.set(world, tiles, [], ok);
    const wipe = this.drag?.wipe === true;
    const key = `domy${tiles.join()}|${ok}|${wipe}|${this.s.houseStyle}|${world.rev.structures}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;
    this.ghost.geometry.dispose();
    const m = new MeshBuilder();
    for (const t of tiles) {
      const [x, y] = [t % world.w, Math.floor(t / world.w)];
      const s = world.structures[t];
      const house = s?.type === 'house' && !s.ruined ? s.house! : null;
      if (wipe && !house) continue;
      const { floorHeight, minFloors } = world.rules.houses.styles[house?.style ?? this.s.houseStyle]!;
      const k = house ? house.floors.length - (wipe || this.menu.repainting() ? 1 : 0) : 0;
      const y0 = (house ? unitBase(world, x, y) : Math.max(...world.corners(x, y))) + k * floorHeight;
      m.box(x + 0.5, y + 0.5, 0.96, 0.96, y0 + 0.01, y0 + floorHeight * (house ? 1 : minFloors) - 0.01, new THREE.Color('#ffd34d'));
    }
    this.ghost.geometry = m.build();
    this.ghost.userData.key = '';
    this.ghost.material.emissive.set('#000000');
    this.ghost.material.color.set(ok ? '#ffffff' : '#ff5a4a');
    this.ghost.visible = true;
  }

  /** Stavba pod myší; u domu rozhoduje i jeho střecha, na kterou paprsek narazí dřív než na zem. */
  private buildingUnder(p: THREE.Vector3): [number, number] | null {
    const { world } = this;
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    if (world.structureAt(x, y) || world.viaductAt(x, y)) return [x, y];
    const b = this.blockUnder(false);
    return b ? [b.x, b.y] : null;
  }

  /** Co je pod myší; dům zachytí paprsek i střechou, na kterou terén nesahá. */
  private thingAt(p: THREE.Vector3): Thing | null {
    const ray = this.ray();
    const at = this.buildingUnder(p);
    const roof = this.blockUnder(false);
    const hit = roof && roof.t < p.distanceTo(ray.origin) ? ray.at(roof.t, new THREE.Vector3()) : p;
    return thingUnder(this.world, ray, hit, at ? { type: this.world.structureAt(...at) ? 'structure' : 'span', x: at[0], y: at[1] } : null);
  }

  private hoverInspect(p: THREE.Vector3): void {
    const { world } = this;
    const thing = this.thingAt(p);
    if (this.drag && !this.drag.done.has(-1)) {
      this.drag.done.add(-1);
      this.choose(thing);
    }
    this.showThing(this.ghost, thing);
    const at = thing && ['structure', 'span', 'field', 'ground'].includes(thing.type) ? thingTile(world, thing) : null;
    this.overlay.set(world, [...new Set([...(this.chosen?.tiles ?? []), ...(at ? [world.tile(at.x, at.y)] : [])])], []);
  }

  private choose(thing: Thing | null): void {
    this.chosen = thing ? { thing, rev: '', tiles: [] } : null;
    this.menu.refreshOptions();
  }

  /** Zvýrazní věc: červeně, když se bude mazat. */
  private showThing(mesh: Game['ghost'], thing: Thing | null, danger = false): void {
    const moving = thing?.type === 'unit' || (thing?.type === 'clutter' && this.world.rules.clutter.items[thing.kind]?.water) || thing?.type === 'source' ? Math.floor(this.time * 20) : 0;
    const key = thing ? `vec${thingKey(thing)}|${danger}|${this.surveyRev()}|${moving}` : '';
    if (key === mesh.userData.key) return;
    if (mesh === this.ghost) this.ghostKey = key;
    mesh.userData.key = key;
    mesh.geometry.dispose();
    mesh.geometry = thingMark(this.world, thing);
    mesh.material.color.set(danger ? '#ff5a4a' : '#ffe27a');
    mesh.material.emissive.set(danger ? '#6a0f08' : '#4a3a08');
    mesh.visible = mesh.geometry.getAttribute('position').count > 0;
  }

  /** Zvýrazní drobnost domu, kterou klik smaže. */
  private showTrim(t: Trim): void {
    const { ghost } = this;
    const key = `dum${JSON.stringify(t)}`;
    if (key === this.ghostKey) return;
    this.ghostKey = ghost.userData.key = key;
    ghost.geometry.dispose();
    ghost.geometry = trimMark(t);
    ghost.material.color.set('#ff5a4a');
    ghost.material.emissive.set('#6a0f08');
    ghost.visible = true;
  }

  /** Smaže vybranou věc klávesou. */
  private removeChosen(): void {
    const c = this.chosen && thingLives(this.world, this.chosen.thing) ? removal(this.world, this.chosen.thing) : null;
    if (!c) return;
    this.command(c);
    this.choose(null);
  }

  private surveyRev(): string { return `${Object.values(this.world.rev).join()},${this.world.units.map((u) => `${u.home ? u.home.tile : u.up && u.path.length === 0 ? this.world.nodeOf(u) : ''}/${this.world.army.side(u)}/${Math.ceil(this.world.army.hp(u))}`).join('.')}`; }

  private inspectOptions(box: HTMLElement): void {
    const { chosen, world, s } = this;
    if (!chosen) return;
    const { thing } = chosen;
    if (!thingLives(world, thing)) { this.chosen = null; return; }
    chosen.rev = this.surveyRev();
    const at = thingTile(world, thing);
    const building = thing.type === 'structure' || thing.type === 'span';
    chosen.tiles = building ? survey(world, at.x, at.y)?.tiles ?? [] : thing.type === 'field' || thing.type === 'ground' ? [world.tile(at.x, at.y)] : [];
    box.append(...selectionPanel({
      world, thing, yaw: this.mapYaw(), whole: s.wholePart, setWhole: (v) => { s.wholePart = v; },
      icons: (r) => this.rules.resources[r]?.icon ?? r, free: () => s.free,
      // Posuvník se nesmí pod rukou překreslit, proto se změna bere jako už zobrazená.
      command: (c) => { this.command(c); chosen.rev = this.surveyRev(); },
      again: (next) => { if (next) this.choose(next); else this.menu.refreshOptions(); },
      toggleGate: (tile) => this.toggleGate(tile),
      toast: (t) => this.menu.toast(t),
      send: (x, y) => this.go(homeAt(world, x, y) ? { x, y, floor: 0, inside: true } : { x, y, floor: 1 }),
      pickUnit: (id) => { this.s.unitMode = 'lead'; this.pickUnits(mates(world.army, id)); this.menu.setTool('unit'); },
    }));
  }

  /** Kam by přišla budova z knihovny: její model a půdorys. */
  private hoverLibrary(p: THREE.Vector3): void {
    const { world, s } = this;
    const t = chosenBuilding(world.rules, s);
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    const spots = t ? spotsOf(t, s.libraryTurn, x, y) : [];
    const ok = t !== null && placeProblem(world, spots) === null;
    const key = `knihovna|${x},${y},${s.libraryTurn}|${t?.name}|${world.rev.terrain}`;
    if (!ok) this.showGhost([], []);
    else if (t && this.ghostKey !== key) {
      const { geo, x: gx, y: gy, foot } = buildingModel(world.rules, t, s.libraryTurn);
      this.ghostKey = key;
      this.ghost.material.color.set('#ffffff');
      this.ghost.geometry.dispose();
      this.ghost.geometry = geo.clone().translate(x - gx, Math.max(...spots.map((e) => footOf(world, e.x, e.y))) - foot, y - gy);
      this.ghost.visible = true;
    }
    this.overlay.set(world, (t ? spots : [{ x, y }]).filter((e) => world.isLand(e.x, e.y)).map((e) => world.tile(e.x, e.y)), [], ok);
  }
  private placeBuilding(p: THREE.Vector3): void {
    const { world, s } = this;
    const t = chosenBuilding(world.rules, s);
    if (!t) { this.menu.toast('Knihovna je prázdná. Ulož do ní dům nástrojem Vybrat.'); return; }
    this.command({ type: 'place', spots: spotsOf(t, s.libraryTurn, Math.floor(p.x), Math.floor(p.z)), freeze: s.libraryFreeze, free: s.free });
  }

  /** Kopec roste rovnou pod myší, tah přidává vždy k terénu ze svého začátku. */
  private hoverHill(p: THREE.Vector3): void {
    const { world, s, drag } = this;
    const m: Mound = { ...s.hill, height: s.hill.valley ? -s.hill.height : s.hill.height };
    const at = (q: THREE.Vector3): [number, number] => [Math.round(q.x), Math.round(q.z)];
    this.overlay.set(world, [], []);
    if (!drag) {
      this.overlay.preview(world, this.shapeFor(['hill', m, ...at(p)], () => { const one = new Map<number, number>(); addMound(world, one, m, ...at(p)); return moundShape(world, world.levels, one); }));
      return;
    }
    this.overlay.preview(world, null);
    drag.mound ??= { base: world.levels.slice(), stroke: new Map(), sent: '' };
    const n = Math.max(1, Math.ceil(drag.last.distanceTo(p) / 0.7));
    const key = at(p).join();
    if (key === drag.mound.sent) return;
    for (let i = 0; i <= n; i++) addMound(world, drag.mound.stroke, m, ...at(drag.last.clone().lerp(p, i / n)));
    drag.last.copy(p);
    drag.mound.sent = key;
    const shape = moundShape(world, drag.mound.base, drag.mound.stroke);
    if (shape.verts.length > 0) this.command({ type: 'sculpt', verts: shape.verts, levels: shape.levels });
  }

  private hoverShape(p: THREE.Vector3): void {
    const shape = this.shapeAt(p);
    this.overlay.preview(this.world, shape);
    const { world, s } = this;
    const why = this.lastShape && typeof this.lastShape.shape === 'string';
    const tiles = s.tool === 'terrace' ? (this.drag && !why ? [] : this.areaTiles(this.drag?.from ?? p, p)) : world.isLand(Math.floor(p.x), Math.floor(p.z)) ? [world.tile(Math.floor(p.x), Math.floor(p.z))] : [];
    this.overlay.set(world, tiles, shape?.way ?? [], !why || ((s.tool === 'terrace' || s.tool === 'massif') && !this.drag));
  }

  /** Tvar, který by nástroj na tomhle místě vytvořil. */
  private shapeAt(p: THREE.Vector3): Shape | null {
    const { world, s } = this;
    if (s.tool === 'massif') { const [a, b] = [this.drag?.from ?? p, p].map((q) => [Math.round(q.x), Math.round(q.z)] as const); return this.shapeFor(['massif', s.massif, a, b], () => massifShape(world, s.massif, a!, b!)); }
    if (s.tool === 'gully') { const [x, y] = [Math.round(p.x), Math.round(p.z)]; return this.shapeFor(['gully', s.gully, x, y], () => gullyShape(world, x, y, s.gully)); }
    // Na které straně zdi myš je, stačí po čtvrtinách čtverce.
    if (s.tool === 'moat') { const [x, y] = [Math.floor(p.x * 4) / 4 + 0.125, Math.floor(p.z * 4) / 4 + 0.125]; return this.shapeFor(['moat', s.moat, x, y], () => moatShape(world, x, y, { ...s.moat, lining: s.moat.lining === null || world.rules.soils[s.moat.lining] ? s.moat.lining : sealingSoil(world.rules) })); }
    if (s.tool === 'trim') { const [x, y] = [Math.floor(p.x * 4) / 4 + 0.125, Math.floor(p.z * 4) / 4 + 0.125]; return this.shapeFor(['trim', s.trim, x, y], () => trimShape(world, x, y, s.trim)); }
    if (s.tool === 'fill') { const [x, y] = [Math.floor(p.x), Math.floor(p.z)]; return this.shapeFor(['fill', s.fill, x, y], () => fillShape(world, x, y, s.fill)); }
    const from = this.drag?.from ?? p;
    const clampTo = (v: number, n: number): number => Math.min(n - 2, Math.max(1, Math.floor(v)));
    const box = { x0: clampTo(from.x, world.w), y0: clampTo(from.z, world.h), x1: clampTo(p.x, world.w), y1: clampTo(p.z, world.h) };
    return this.shapeFor(['terrace', s.terrace, box], () => terraceShape(world, { ...s.terrace, ...box }));
  }

  private shapeFor(key: unknown[], make: () => Shaped): Shape | null {
    const { rev } = this.world;
    const id = JSON.stringify([...key, rev.terrain, rev.structures]);
    if (this.lastShape?.key !== id) this.lastShape = { key: id, shape: make() };
    return typeof this.lastShape.shape === 'string' ? null : this.lastShape.shape;
  }

  /** Provede tvar z náhledu a nabídne ho vzít zpátky. */
  private carve(p: THREE.Vector3): void {
    const { world, s } = this;
    const shape = this.shapeAt(p);
    if (!shape) { this.menu.toast(this.lastShape!.shape as string); return; }
    const spring = shape.spring !== undefined && !world.sources.some((q) => world.tile(q.x, q.y) === shape.spring) ? shape.spring : undefined;
    this.command({ type: 'sculpt', verts: shape.verts, levels: shape.levels });
    if (shape.soil) this.command({ type: 'soil', ...shape.soil });
    for (const h of shape.highs ?? []) this.command({ type: 'wallHigh', tiles: [h.tile], high: h.high });
    if (shape.walls) this.command({ type: 'build', structure: 'wall', tiles: shape.walls, free: s.free, spec: { ...this.menu.spec('wall'), align: false, high: s.terraceHigh } });
    if (spring !== undefined) this.command({ type: 'source', tile: spring, rate: s.rate });
    if (s.tool === 'gully') s.gully.seed++;
    if (s.tool === 'massif') {
      const from = this.drag?.from ?? p;
      s.massif.radius = massifSize(s.massif, [Math.round(from.x), Math.round(from.z)], [Math.round(p.x), Math.round(p.z)]).radius;
      s.massif.seed++;
      this.menu.refreshOptions();
    }
    const name = toolInfo(s.tool).name;
    this.menu.toast(shape.note ?? `${name}: hotovo.`, this.undoOf(this.action?.added ? this.steps.last : undefined));
  }

  private hoverLoggia(p: THREE.Vector3): void {
    const { world, s } = this;
    const at = this.blockUnder(false);
    if (!at) { this.showGhost([], []); this.overlay.set(world, world.isLand(Math.floor(p.x), Math.floor(p.z)) ? [world.tile(Math.floor(p.x), Math.floor(p.z))] : [], [], false); return; }
    const old = cutAt(world, at.x, at.y, at.k);
    this.overlay.set(world, [], []);
    this.showBlock(at, old !== null || cutProblem(world, at.x, at.y, at.k) === null);
    if (!this.drag || this.drag.done.size > 0) return;
    const tile = world.tile(at.x, at.y);
    this.drag.done.add(tile);
    const same = old !== null && (old.look ?? null) === s.cutLook && [...(old.extras ?? ['auto'])].sort().join() === [...(s.cutExtras ?? ['auto'])].sort().join();
    const masonry = isMasonry(world.rules.houses.materials[world.structures[tile]!.house!.floors[at.k]!]!);
    if (!same && s.cutLook && !lookFits(s.cutLook, masonry)) this.menu.toast(masonry ? 'Trámy patří k dřevěným a hrázděným domům, zděný si vybere tvar sám.' : 'Oblouky potřebují zdivo, dřevo si vybere tvar samo.');
    this.command({ type: 'cut', tile, floor: at.k, on: !same, look: s.cutLook, extras: s.cutExtras, free: s.free });
  }

  /** Mazání míří na lavičku, plot nebo člun: zmizí jen ta jedna věc, ať stojí kdekoli. */
  private eraseItem(p: THREE.Vector3): boolean {
    const { world, s } = this;
    if (s.brush > 1 || this.drag?.cut || (this.drag && this.drag.done.size > 0 && !this.drag.item)) return false;
    const ray = this.ray();
    const roof = this.blockUnder(false);
    const hit = roof && roof.t < p.distanceTo(ray.origin) ? ray.at(roof.t, new THREE.Vector3()) : p;
    const thing = clutterUnder(world, ray, hit)?.thing ?? null;
    // Lavice u zdi, lodě, mola a prádlo nejsou vybavení na mapě, drží je dům.
    const near = thing ? null : floatingHit(world, ray.origin, hit);
    const trim = near ? trimUnder(world, ray, new THREE.Vector3(near.x, near.y, near.z)) : null;
    // Tah začatý na drobnosti maže dál jen drobnosti.
    if (!thing && !trim && !this.drag?.item) return false;
    this.overlay.set(world, [], []);
    if (trim) this.showTrim(trim); else this.showThing(this.ghost, thing, true);
    if (!this.drag || (!thing && !trim)) return true;
    this.drag.item = true;
    this.command(trim ? { type: 'trim', tile: trim.tile, side: trim.side, what: trim.what } : removal(world, thing!)!);
    this.showGhost([], []);
    return true;
  }

  /** Mazání míří na zeď pod horním patrem: vyřízne se jen ten blok. Vrací false, když se maže po čtvercích. */
  private eraseBlock(): boolean {
    const { world, s } = this;
    if (this.drag?.cut) { this.showGhost([], []); this.overlay.set(world, [], []); return true; }
    const at = s.eraseWhole || s.brush > 1 || (this.drag && this.drag.done.size > 0) ? null : this.blockUnder(true);
    const floors = at ? world.structureAt(at.x, at.y)!.house!.floors.length : 0;
    // Nejvyšší patro se strhává po čtvercích.
    if (!at || at.k === floors - 1) { this.showGhost([], []); return false; }
    const why = at.empty ? ALREADY_CUT : cutProblem(world, at.x, at.y, at.k);
    this.overlay.set(world, [], []);
    this.showBlock(at, why === null);
    if (this.drag && why) { this.drag.cut = true; this.menu.toast(at.empty ? why : `${why} ${FROM_TOP}`); }
    else if (this.drag) { this.drag.cut = true; this.command({ type: 'cut', tile: world.tile(at.x, at.y), floor: at.k, on: true }); }
    return true;
  }

  /** Klik na věc stejného druhu ji otočí o čtvrt kruhu; věc u strany se přestaví k další volné straně. */
  private turnItem(x: number, y: number, slot: number): boolean {
    const { world, s, placed } = this;
    if (!world.isLand(x, y)) return false;
    const t = world.tile(x, y);
    // Myš zůstala po minulém kliku na místě: otáčí se to, co právě přibylo.
    const again = placed && Math.hypot(this.pointer.x - placed.x, this.pointer.y - placed.y) < 5 && Math.floor(placed.key / SLOTS) === t ? placed.key % SLOTS : -1;
    const turn = turnSpot(world, s.clutterKind, x, y, slot, again);
    if (!turn) return false;
    const { from, to } = turn;
    if (to === null) return true;
    this.command({ type: 'clutter', tile: t, slot: from, kind: null });
    this.command({ type: 'clutter', tile: t, slot: to, kind: s.clutterKind });
    this.placed = { key: slotKey(world, x, y, to), x: this.pointer.x, y: this.pointer.y };
    if (slot >= CENTER) { s.clutterTurn = to - CENTER; this.menu.refreshOptions(); }
    return true;
  }

  private hoverClutter(p: THREE.Vector3): void {
    const { world, s } = this;
    const from = this.drag?.from ?? p;
    const { mode, kind: what } = laying(s);
    if (mode !== 'one' || what.startsWith(CROP)) {
      this.showGhost([], []);
      const tiles = this.areaTiles(from, p);
      const free = mode === 'one' ? tiles.filter((t) => world.fields[t]! > 0 || fieldProblem(world, t % world.w, Math.floor(t / world.w)) === null) : tiles;
      this.overlay.set(world, free.length > 0 ? free : tiles, [], free.length > 0);
      return;
    }
    const rule = world.rules.clutter.items[s.clutterKind]!;
    if (rule.place === 'edge') {
      const edges = this.fenceEdges(from, p);
      const good = edges.filter((e) => { const { x, y, d } = edgeAt(world, e); return fenceProblem(world, x, y, d, s.clutterKind) === null; });
      this.overlay.set(world, [], []);
      this.showGhost([], (good.length > 0 ? good : edges).map((e): [number, string] => [e, s.clutterKind]), good.length > 0);
      return;
    }
    const { x, y, slot } = itemSpot(world, s.clutterKind, s.clutterTurn, p.x, p.z);
    // V mezeře v nábřeží se místo zvolených schodů nabídne schodiště, které ji zaplní.
    const fill = fillGap(world, s.clutterKind, x, y, slot);
    if (fill) {
      this.overlay.set(world, fill.tiles, [], true);
      this.showGhost(fill.tiles.map((t): [number, string] => [t * SLOTS + fill.slot, fill.kind]), [], true);
      if (this.drag && !this.drag.done.has(slotKey(world, x, y, slot))) { this.drag.done.add(slotKey(world, x, y, slot)); this.command({ type: 'clutter', tile: world.tile(x, y), slot, kind: s.clutterKind }); }
      return;
    }
    if (this.drag && this.drag.done.size === 0 && !rule.joins && this.turnItem(x, y, slot)) { this.drag.done.add(slotKey(world, x, y, slot)); this.drag.turned = true; }
    if (this.drag?.turned) { this.showGhost([], []); this.overlay.set(world, [world.tile(x, y)], []); return; }
    if (!world.isLand(x, y)) { this.showGhost([], []); this.overlay.set(world, [], []); return; }
    const key = slotKey(world, x, y, slot);
    const why = clutterProblem(world, s.clutterKind, x, y, slot);
    // Rámeček leží na zemi, pod molem by tedy byl na dně; tam stačí náhled věci.
    this.overlay.set(world, pierAt(world, x, y) ? [] : [world.tile(x, y)], [], why === null);
    this.showGhost(world.clutter.get(key) === s.clutterKind ? [] : [[key, s.clutterKind]], [], why === null);
    if (this.drag && !this.drag.done.has(key)) {
      // Tažením se pokládá po čtvercích; na obsazené místo podruhé nic nepřijde.
      const first = this.drag.done.size === 0;
      this.drag.done.add(key);
      if ((first || why === null) && world.clutter.get(key) !== s.clutterKind) { this.command({ type: 'clutter', tile: world.tile(x, y), slot, kind: s.clutterKind }); this.placed = { key, x: this.pointer.x, y: this.pointer.y }; }
    }
  }

  private dropClutter(from: THREE.Vector3, p: THREE.Vector3): void {
    const { s, world } = this;
    const { mode, kind, groups } = laying(s);
    if (mode === 'area') {
      if (groups.length === 0) { this.menu.toast('Zaškrtni aspoň jednu skupinu.'); return; }
      const before = [world.clutter.size, world.fences.size, world.fields.reduce((n, k) => n + (k > 0 ? 1 : 0), 0)];
      this.command({ type: 'furnish', ...this.areaRect(from, p), groups: [...groups], density: s.clutterDensity, land: s.clutterLand });
      const now = [world.clutter.size, world.fences.size, world.fields.reduce((n, k) => n + (k > 0 ? 1 : 0), 0)].map((n, i) => n - before[i]!);
      this.menu.toast(now.every((n) => n === 0) ? 'Tady nebylo co přidat. Vybavení potřebuje poblízku domy, náměstí nebo volnou zem pro pole.' : `Přibylo: věcí ${now[0]}, dílů plotu ${now[1]}, čtverců pole ${now[2]}.`);
    } else if (s.tool === 'crop') this.command({ type: 'field', tiles: this.areaTiles(from, p), crop: mode === 'clear' ? null : kind.slice(CROP.length), dress: true });
    else if (mode === 'clear') this.command({ type: 'tidy', ...this.areaRect(from, p) });
    else if (world.rules.clutter.items[s.clutterKind]!.place === 'edge') this.command({ type: 'fence', edges: this.fenceEdges(from, p), kind: s.clutterKind });
  }

  /** Dílek mostu pod myší, na kterém by mostní věž stála. */
  private showBridgeTower(p: THREE.Vector3): void {
    const v = this.viaductUnder(p);
    if (!v) { this.overlay.set(this.world, this.tilesAround(p), [], false); return; }
    const i = sliceOf(v, Math.floor(p.x), Math.floor(p.z));
    const slice = spanTiles(this.world.spanRule(v), v).filter(([x, y]) => sliceOf(v, x, y) === i);
    this.overlay.set(this.world, slice.map(([x, y]) => this.world.tile(x, y)), [], i !== v.draw && !slice.some(([x, y]) => this.world.structureAt(x, y)), Math.max(v.ha, v.hb));
  }

  /** Půdorys věže nebo brány; červeně, když se sem nevejde. */
  private showPlace(tool: 'tower' | 'gate' | 'bridge', tile: number | undefined): void {
    if (tile === undefined) { this.overlay.set(this.world, [], []); return; }
    const { world } = this;
    const x = tile % world.w;
    const y = Math.floor(tile / world.w);
    const here = world.structures[tile];
    if (tool !== 'tower' && here?.type === tool) { this.overlay.set(world, [tile], []); return; }
    const spec = world.completeSpec(tool, x, y, this.menu.spec(tool));
    const ok = world.placement(tool, spec, x, y, tool === 'tower' && this.s.ruined);
    const all = footprint(tool, spec.size, spec.dir).map(([ox, oy]) => [x + ox, y + oy] as const).filter(([px, py]) => world.isLand(px, py)).map(([px, py]) => world.tile(px, py));
    this.overlay.set(world, ok ?? all, [], ok !== null);
  }

  /** Tažení postaví hradbu; kliknutí na hotovou s ochozem za zdí prohodí jeho stranu, když by se nic jiného nezměnilo. */
  private drawWall(tiles: number[]): void {
    const { world, s } = this;
    const [t] = tiles;
    if (t === undefined) return;
    const inner = (n: number): boolean => world.structures[n]?.inner !== undefined;
    if (tiles.length === 1 && inner(t) && !world.placement('wall', world.completeSpec('wall', t % world.w, Math.floor(t / world.w), this.menu.spec('wall')), t % world.w, Math.floor(t / world.w))) { this.flipWalk(t); return; }
    this.command({ type: 'build', structure: 'wall', tiles, free: s.free, spec: this.menu.spec('wall') });
    this.lastWall = tiles.find(inner) ?? null;
    if (s.walk === 'inner') this.menu.refreshOptions();
  }
  private flipWalk(tile: number): void {
    this.lastWall = tile;
    this.command({ type: 'wallExtras', tiles: [tile], flip: true, free: true });
  }

  private plan(a: THREE.Vector3, b: THREE.Vector3): ReturnType<typeof planSpan> {
    return planSpan(this.world, this.world.rules, this.s.spanKind!, Math.floor(a.x), Math.floor(a.z), Math.floor(b.x), Math.floor(b.z), this.s.spanEnd);
  }

  /** Most přes údolí, na jehož volnou mostovku myš míří; null, když ukazuje pod něj. */
  private viaductUnder(p: THREE.Vector3): Viaduct | null {
    const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
    const v = this.world.viaductAt(x, y);
    if (!v || this.world.structureAt(x, y)) return null;
    const raised = !v.open && sliceOf(v, x, y) === v.draw;
    return raised || p.y > deckMiddle(v, x, y) - 0.35 ? v : null;
  }

  private toggleGate(tile: number): boolean {
    const [x, y] = [tile % this.world.w, Math.floor(tile / this.world.w)];
    const v = this.world.structures[tile] ? null : this.world.viaductAt(x, y);
    if (v) {
      const tower = towerAt(v, x, y);
      if (tower) { this.command({ type: 'gate', tile, open: !tower.open }); return true; }
      if (sliceOf(v, x, y) !== v.draw) return false;
      this.command({ type: 'gate', tile, open: !v.open });
      return true;
    }
    const g = this.world.structures[tile];
    if (g?.type !== 'gate' && g?.type !== 'bridge') return false;
    // Postavy cizí bránu neotevřou; nástroj Brána ano, ten je stavitelův.
    const why = this.s.tool === 'unit' && !this.walker ? guarded(this.world.army, this.squad(), buildingAt(this.world, x, y), this.rules.combat.sides) : null;
    if (why) { this.menu.toast(why); return true; }
    const main = this.world.structures[tile - g.at[0] - g.at[1] * this.world.w];
    this.command({ type: 'gate', tile, open: !main?.open });
    return true;
  }

  /** Zaškrtnuté druhy, které na čtverci mohou růst: na břehu tak rákos skončí ve vodě a dub na suchu. */
  private plantable(tile: number): string[] {
    return this.s.species.filter((id) => this.world.cannotPlant(tile, id, this.s.treeWater) === null);
  }

  private plant(tiles: number[]): void {
    const { s } = this;
    if (s.species.length === 0) { this.menu.toast('Zaškrtni aspoň jeden druh rostliny.'); return; }
    let planted = 0;
    for (const tile of tiles) {
      const ids = this.plantable(tile);
      if (ids.length === 0) continue;
      planted++;
      this.command({ type: 'tree', tile, species: ids[Math.floor(Math.random() * ids.length)]!, size: s.treeSize, state: s.treeState, forest: s.treeForest, water: s.treeWater, shrink: s.treeShrink });
    }
    // Při tažení by hlášky jen rušily, důvod se řekne, když celé kliknutí nic nezasadilo.
    const why = planted === 0 && tiles.length > 0 && this.drag?.done.size === tiles.length ? this.world.cannotPlant(tiles[0]!, s.species[0]!, s.treeWater) : null;
    if (why) this.menu.toast(why);
  }

  private useOnTiles(tool: ToolId, tiles: number[]): void {
    const { s } = this;
    if (tool === 'house' && s.camp) this.camp(tiles);
    else if (tool === 'house' && this.menu.repainting()) {
      this.command({ type: 'plaster', tiles, plaster: s.housePlaster });
      this.command({ type: 'dress', tiles, quoins: s.houseQuoins, tall: s.houseTall, craft: s.houseCraft, roofing: s.houseRoofing, details: s.houseDetails });
    }
    else if (tool === 'house') {
      // Jedno tažení buď staví nové domy, nebo přidává podlaží; při přejetí hotového domu se nic navíc nestane.
      const fresh = s.ruined ? tiles : tiles.filter((t) => { const o = this.world.structures[t]; return (o?.type === 'house' && !o.ruined) === (this.drag?.onHouse ?? false); });
      if (fresh.length > 0) this.command({ type: 'build', structure: 'house', tiles: fresh, ruined: s.ruined, free: s.free, spec: this.menu.spec('house') });
    } else if (tool === 'tower') this.command({ type: 'build', structure: tool, tiles, ruined: s.ruined, free: s.free, spec: this.menu.spec(tool) });
    else if (tool === 'gate' || tool === 'bridge') this.command({ type: 'build', structure: tool, tiles, free: s.free, spec: this.menu.spec(tool) });
    else if (tool === 'erase') this.command({ type: 'erase', tiles, whole: s.eraseWhole, clutterOnly: s.eraseClutter });
    else if (tool === 'tree') this.plant(tiles);
    else if (tool === 'soil') this.command({ type: 'soil', tiles, soil: s.soil });
    else if (tool === 'fire') this.command({ type: this.alt || s.fire === 'out' ? 'quench' : 'ignite', tiles });
    else if (tool === 'road') {
      const known = this.world.laidMosaics().length;
      this.command({ type: 'road', tiles, road: s.road, mosaic: s.mosaic, quay: s.quay, quayLevel: s.quayLevel });
      if (this.world.laidMosaics().length !== known) this.menu.refreshOptions();
    }
    else {
      for (const tile of tiles) {
        if (tool === 'rock') this.command({ type: 'rock', tile, amount: 60 });
        else if (tool === 'source') this.command({ type: 'source', tile, rate: s.rate });
      }
    }
  }

  /** Místní nabídka věže nebo brány pod myší. Vrací false, když tam žádná není. */
  private openMenu(): boolean {
    const p = pick(this.world, this.ray(), true);
    if (!p) return false;
    const tile = this.world.tile(Math.floor(p.x), Math.floor(p.z));
    const s = this.world.structures[tile];
    if (s?.type !== 'tower' && s?.type !== 'gate' && !this.viaductUnder(p)) return false;
    const { world } = this;
    this.local.open(this.pointer.x, this.pointer.y, {
      world, tile, yaw: this.mapYaw(), icons: (r) => this.rules.resources[r]?.icon ?? r,
      free: () => this.s.free,
      command: (c) => this.command(c),
      toggleGate: () => this.toggleGate(tile),
      send: () => this.order(p),
    });
    return true;
  }

  /** Natočení kamery vůči světovým stranám mapy pod ní. */
  private mapYaw(): number { const { target, yaw } = this.rig; const at = zpet(target.x, target.z); return at ? otoc(...at, yaw, true) : yaw; }
  /** Postavy, které poslouchají příkazy: vybrané, jinak první na mapě. */
  private squad(): Unit[] { const l = this.world.units.filter((u) => this.unitIds.includes(u.id)); return l.length > 0 ? l : this.world.units.slice(0, 1); }
  /** Kde paprsek narazí na zem nebo na stavbu, střechy domů počítaje. */
  private aim(): THREE.Vector3 | null {
    const p = pick(this.world, this.ray(), true);
    const b = this.blockUnder(false);
    return b && (!p || b.t < p.distanceTo(this.ray().origin)) ? this.ray().at(b.t, new THREE.Vector3()) : p;
  }
  private pickUnits(ids: number[]): void { this.unitIds = ids; this.menu.refreshOptions(); this.troops.refresh(); }
  private readonly marquee = new Marquee();
  private readonly troops = new TroopBar<Unit>({
    army: () => this.world.army, people: () => this.world.units, units: () => this.world.rules.units, sides: () => this.rules.combat.sides, s: () => this.s,
    chosen: () => this.squad().map((u) => u.id), again: () => this.menu.refreshOptions(),
    pick: (ids) => { this.s.unitMode = 'lead'; this.unitIds = ids; if (this.s.tool === 'unit') this.menu.refreshOptions(); else this.menu.setTool('unit'); },
    order: (units, order) => this.command({ type: 'order', units, order }),
    rings: (ids) => this.view.shots.rings.show(ids.length > 0 ? this.world.army.outline(ids) : []),
    look: (ids) => { const l = this.world.units.filter((u) => ids.includes(u.id)); if (l.length === 0) return; const mid = (k: 'x' | 'y'): number => l.reduce((n, u) => n + u[k], 0) / l.length; const [x, z] = ven(mid('x'), mid('y')); this.rig.target.x = x; this.rig.target.z = z; },
  });
  /** Kde na obrazovce je kdo vidět. */
  private onScreen(): { u: Unit; x: number; y: number }[] {
    const r = this.canvas.getBoundingClientRect();
    return this.world.units.flatMap((u) => {
      if (this.world.army.brawls(u) || (u.home && !spotOf(this.world, u.home))) return [];
      const [x, z] = ven(u.x, u.y);
      const p = new THREE.Vector3(x, this.world.unitHeight(u) + 0.2, z).project(this.rig.camera);
      return p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 ? [] : [{ u, x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }];
    });
  }

  /** Kam klik míří: čtverec a jeho patro, nebo místo v domě. inside = na dům, ve kterém se tu nedá stát venku. */
  private standUnder(p = pick(this.world, this.ray(), true)): { x: number; y: number; floor: 0 | 1 | 2; spot?: number; inside?: boolean } | null {
    if (!p) return null;
    const { world } = this;
    // Dům zachytí paprsek i střechou, za kterou je ještě kus terénu.
    const b = this.blockUnder(false);
    const at = b && b.t < p.distanceTo(this.ray().origin) + 0.3 ? b : null;
    const hit = at ? this.ray().at(at.t, new THREE.Vector3()) : p;
    const [x, y] = [at?.x ?? Math.floor(p.x), at?.y ?? Math.floor(p.z)];
    if (!world.isLand(x, y)) return null;
    const place = placeAt(world, x, y, hit.x, hit.z, hit.y);
    if (place) return place;
    if (homeAt(world, x, y)) {
      // Průjezdem na nádvoří se dá projít po zemi, kliknutí na patro nebo střechu znamená dovnitř.
      const through = waysOf(world).at.has(world.tile(x, y)) && (at?.k ?? 0) === 0;
      return { x, y, floor: 0, ...(through ? {} : { inside: true }) };
    }
    const v = world.viaductAt(x, y);
    // Pilíř patří k mostu, jinak rozhodne, jestli myš míří na mostovku, nebo pod ni.
    if (v) return { x, y, floor: p.y > deckMiddle(v, x, y) - 0.35 || world.water.bed[world.cellAt(p.x, p.z)]! > world.ground(p.x, p.z) + 0.1 ? 1 : 0 };
    const s = world.structures[world.tile(x, y)];
    // Na bránu a horní most se dá vyjít, nebo pod nimi projít; rozhodne, kam míří myš.
    if (s && hasWalk(s)) return { x, y, floor: (s.type !== 'gate' && s.type !== 'bridge') || !s.open || p.y > world.ground(p.x, p.z) + 0.3 ? 1 : 0 };
    return { x, y, floor: 0 };
  }

  /** Pošle vybrané postavy tam, kam se kliklo. */
  private order(p = pick(this.world, this.ray(), true)): void { const at = this.standUnder(p); if (at) this.go(at); }
  /** Kam patro čtverce patří v cestách. */
  private nodeAt({ x, y, floor }: { x: number; y: number; floor: number }): number { return this.world.tile(x, y) + floor * this.world.w * this.world.h; }
  private go(at: NonNullable<ReturnType<Game['standUnder']>>, facing: number | null = null): void {
    const { x, y, floor, spot } = at;
    const { unitCharge: charge } = this.s;
    if (charge) { this.s.unitCharge = false; this.menu.refreshOptions(); this.troops.refresh(); }
    const tile = this.world.tile(x, y);
    const resource = floor === 0 && !at.inside && (this.world.rocks[tile]! > 0 || this.world.hasWood(tile));
    const squad = this.squad();
    const digs = squad.some((u) => gathers(this.rules.units[u.kind]!));
    if (charge) { this.command({ type: 'march', units: squad.map((u) => u.id), node: this.nodeAt(at), charge }); return; }
    const engines = squad.some((u) => this.world.army.engine(u) || this.world.army.ship(u) || this.world.army.aboard(u));
    if (engines || (!at.inside && spot === undefined && !resource && (squad.length > 1 || squad.some((u) => this.world.army.fights(u))))) {
      this.command({ type: 'march', units: squad.map((u) => u.id), node: this.nodeAt(at), ...(facing === null ? {} : { facing }) });
      return;
    }
    for (const u of squad) {
      const unit = u.id;
      if (at.inside || spot !== undefined) this.command({ type: 'enter', unit, tile, ...(spot === undefined ? {} : { spot }) });
      // Těžit jdou jen dělníci; vojáci ve skupině s nimi se postaví vedle.
      else if (resource && (gathers(this.rules.units[u.kind]!) || !digs)) this.command({ type: 'gather', unit, tile });
      else this.command({ type: 'move', unit, x, y, ...(floor > 0 ? { up: true } : {}), ...(floor === 2 ? { roof: true } : {}) });
    }
  }
  /** Všichni, kdo jsou na stejném čtverci nebo ve stejném domě. */
  private besides(u: Unit): Unit[] { const { world } = this; return world.units.filter((o) => (u.home ? o.home && world.homeOf(o) === world.homeOf(u) : !o.home && world.nodeOf(o) === world.nodeOf(u))); }
  private readonly taps = new Taps();
  /** Postaví novou postavu přímo na místo pod myší. */
  private station(): void {
    const at = this.standUnder();
    if (!at) return;
    if (at.inside) { this.menu.toast('Na šikmou střechu ani na zeď se postavit nedá. Zkus balkon, lodžii, arkádu nebo plochou střechu.'); return; }
    const { x, y, floor, spot } = at;
    const n = this.world.units.length;
    this.command({ type: 'recruit', kind: this.s.unitKind, side: this.s.unitSide, rank: this.s.unitRank, squad: this.s.unitSquad, x, y, place: { floor, ...(spot === undefined ? {} : { spot }) } });
    if (this.world.units.length > n) this.pickUnits(this.world.units.slice(n).map((u) => u.id));
  }

  /** Rozdělaný rozkaz k pochodu: kam se kliklo a kam se po tažení má oddíl dívat. */
  private aiming: { at: NonNullable<ReturnType<Game['standUnder']>>; from: THREE.Vector3; x: number; y: number; facing: number | null } | null = null;
  /** Tažením se otáčí čelo oddílu a na zemi se ukazuje, kde bude kdo stát. */
  private turnSquad(e: PointerEvent): void {
    const a = this.aiming!;
    if (a.facing === null && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 10) return;
    const p = this.target();
    if (!p || Math.hypot(p.x - a.from.x, p.z - a.from.z) < 0.15) return;
    a.facing = Math.atan2(p.z - a.from.z, p.x - a.from.x);
    this.view.shots.show(this.world.army.plan(this.squad().map((u) => u.id), this.nodeAt(a.at), a.facing).map((s) => s.at), a.facing);
  }
  private endAiming(send: boolean): void {
    const a = this.aiming;
    this.aiming = null;
    if (!a) return;
    this.view.shots.show([], null);
    if (send) this.go(a.at, a.facing);
  }

  private bindInput(): void {
    const c = this.canvas;
    const at = (e: PointerEvent): void => { this.shift = e.shiftKey; this.alt = e.altKey; this.pointer = { x: e.clientX, y: e.clientY, inside: true }; };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    // Prohlížeč pustí zamčenou myš na Esc nebo při přepnutí okna; tím procházka končí.
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) this.refreshWalkbar(); else this.setWalking(false); });
    addEventListener('mousemove', (e) => {
      if (this.walker && (document.pointerLockElement || e.buttons !== 0)) this.walker.look(e.movementX * 0.0024, e.movementY * 0.0024);
    });
    c.addEventListener('pointerdown', (e) => {
      if (this.walker) { if (!document.pointerLockElement) this.lockMouse(); return; }
      at(e);
      (document.activeElement as HTMLElement | null)?.blur();
      c.setPointerCapture(e.pointerId);
      if (this.drag) return;
      // U domů pravé tlačítko rovnou maže, se Shiftem posouvá mapu jako jinde.
      const right = e.button === 2 && this.s.tool === 'house' && !e.shiftKey;
      const rect = this.s.tool === 'house' && this.s.houseDrag === 'rect';
      if (e.button !== 0 && !right) { this.camDrag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 }; return; }
      if (right || (this.alt && WIPERS.has(this.s.tool))) {
        const p = this.target();
        if (p) { this.drag = { from: p.clone(), last: p.clone(), level: 0, done: new Set(), onHouse: false, wipe: true, right, rect }; this.hover(); }
        return;
      }
      if (this.s.tool === 'library') { const g = this.target(); if (g) { this.placeBuilding(g); this.hover(); } return; }
      if (this.s.tool === 'bridge' && this.s.bridgeTower) {
        // Kliknutí na věž stejné výšky ovládá její bránu, jiná výška ji přestaví.
        const g = this.target();
        if (!g) return;
        const [x, y] = [Math.floor(g.x), Math.floor(g.z)];
        const tile = this.world.tile(x, y);
        const v = this.viaductUnder(g);
        if (v && towerAt(v, x, y)?.high === this.s.bridgeTowerHigh) this.toggleGate(tile);
        else this.command({ type: 'bridgeTower', tile, on: true, high: this.s.bridgeTowerHigh, ...(this.s.bridgeTowerRoof === null ? {} : { roof: this.s.bridgeTowerRoof }), free: this.s.free });
        return;
      }
      if (this.s.tool === 'unit' || this.s.tool === 'gate' || this.s.tool === 'bridge') {
        const g = this.target();
        // Kdo stojí na bráně, má přednost před ní.
        const id = this.s.tool === 'unit' ? unitUnder(this.world, this.ray(), this.aim()) : null;
        const led = this.s.tool === 'unit' && this.s.unitMode === 'lead' ? this.squad() : [];
        if ((this.s.unitSpot || this.s.unitPlunder) && led.length > 0) {
          const what = this.s.unitPlunder ? 'plunder' : 'spot';
          this.s.unitSpot = this.s.unitPlunder = false;
          const on = this.standUnder();
          if (on) this.command({ type: 'order', units: led.map((u) => u.id), order: { do: what, node: this.nodeAt(on) } });
          this.menu.refreshOptions(); this.troops.refresh();
          return;
        }
        // Stroje bránu neotevírají, míří na ni.
        if (id === null && g && !led.some((u) => this.world.army.engine(u) || this.world.army.ship(u)) && (!this.world.viaductAt(Math.floor(g.x), Math.floor(g.z)) || this.viaductUnder(g)) && this.toggleGate(this.world.tile(Math.floor(g.x), Math.floor(g.z)))) return;
        if (this.s.tool === 'unit') {
          const { army, units } = this.world;
          const squad = this.squad();
          if (this.s.unitMode === 'place' && !(id !== null && e.shiftKey)) { this.station(); return; }
          const on = units.find((u) => u.id === id);
          if (on && !e.shiftKey && attacks(army, squad, on)) {
            const charge = this.s.unitCharge;
            this.s.unitCharge = false;
            this.command({ type: 'order', units: squad.map((u) => u.id), order: { do: charge ? 'charge' : 'target', unit: on.id } });
            this.menu.refreshOptions();
            return;
          }
          // Dvojklik loď vybere, i když jsou vybraní vojáci.
          if (on && !e.shiftKey && !this.taps.again(e, on.id) && embarks(army, squad, on)) {
            this.taps.hit(e, on.id);
            this.command({ type: 'order', units: squad.map((u) => u.id), order: { do: 'board', unit: on.id } });
            this.menu.refreshOptions();
            return;
          }
          const all = on && !e.shiftKey ? many(army, this.taps.hit(e, on.id), on, this.besides(on), this.onScreen()) : null;
          if (all) { this.pickUnits(all); return; }
          const next = on ? choose(army, squad.map((u) => u.id), on.id, e.shiftKey) : null;
          if (next) { this.pickUnits(next); return; }
          if (e.shiftKey && !on) { this.marquee.start(e); return; }
          const p = pick(this.world, this.ray(), true);
          const at = e.shiftKey && on ? null : this.standUnder(p);
          if (at && p) this.aiming = { at, from: this.target() ?? p, x: e.clientX, y: e.clientY, facing: null };
          return;
        }
      }
      if (this.s.tool === 'culvert') {
        const g = this.target();
        if (!g) return;
        const tile = this.world.tile(Math.floor(g.x), Math.floor(g.z));
        this.command({ type: 'culvert', tile, on: !this.world.structures[tile]?.culvert });
        return;
      }
      if (this.s.tool === 'lake') { const p = this.target(); if (p) this.pourAt(p); return; }
      if (this.s.tool === 'drain') { const p = this.target(); if (p) this.command({ type: 'drain', tile: this.world.tile(Math.floor(p.x), Math.floor(p.z)) }); return; }
      if (this.s.tool === 'measure') { const p = this.target(); if (p) this.gauges.toggle(p.x, p.z); return; }
      if (SHAPERS.includes(this.s.tool) && !['hill', 'terrace', 'massif'].includes(this.s.tool)) { const g = this.target(); if (g) this.carve(g); return; }
      const p = this.target();
      if (!p) return;
      const v = Math.round(p.z) * (this.world.w + 1) + Math.round(p.x);
      this.drag = { from: p.clone(), last: p.clone(), level: this.world.levels[v]!, done: new Set(), onHouse: this.world.structures[this.world.tile(Math.floor(p.x), Math.floor(p.z))]?.type === 'house', rect };
    });
    c.addEventListener('pointermove', (e) => {
      if (this.walker) return;
      at(e);
      if (this.aiming) { this.turnSquad(e); return; }
      if (this.marquee.active) { this.marquee.move(e); return; }
      const d = this.camDrag;
      if (!d) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (d.moved < 5) return;
      if (d.button === 1) { this.rig.yaw -= dx * 0.006; this.rig.pitch += dy * 0.005; } else {
        const k = (this.rig.distance * 0.58) / c.clientHeight;
        this.rig.pan(-dx * k, (dy * k) / Math.sin(this.rig.pitch));
      }
    });
    c.addEventListener('pointerup', (e) => {
      if (this.walker) return;
      at(e);
      if (this.camDrag) {
        if (this.camDrag.button === 2 && this.camDrag.moved < 5 && !this.openMenu()) this.order();
        this.camDrag = null;
        return;
      }
      if (this.aiming && e.button === 0) { this.endAiming(true); return; }
      if (this.marquee.active && e.button === 0) {
        const { army } = this.world;
        const first = this.squad()[0];
        const ids = this.marquee.end(e, army, first ? army.side(first) : null, this.onScreen());
        if (ids === null) this.order(); else if (ids.length > 0) this.pickUnits(ids);
        return;
      }
      const d = this.drag;
      if (!d || e.button !== (d.right ? 2 : 0)) return;
      if (d.rect) this.dropHouses(d);
      this.hover(); // rychlé kliknutí mezi dvěma snímky se nesmí ztratit
      if (d.wipe) { this.drag = null; this.finish(); return; }
      const p = this.target() ?? d.from;
      if (this.s.tool === 'terrace' || this.s.tool === 'massif') this.carve(p);
      this.drag = null;
      if (this.s.tool === 'bridge' && this.s.spanKind !== null) this.command({ type: 'span', kind: this.s.spanKind, x0: Math.floor(d.from.x), y0: Math.floor(d.from.z), x1: Math.floor(p.x), y1: Math.floor(p.z), free: this.s.free, ...(this.s.spanEnd ? { end: this.s.spanEnd } : {}) });
      if (this.s.tool === 'wall') this.drawWall(this.wallTiles(d.from, p));
      if (this.menu.layingRoad()) this.command({ type: 'road', tiles: this.wallTiles(d.from, p), road: this.s.road, quay: this.s.quay, quayLevel: this.s.quayLevel });
      if (this.s.tool === 'clutter' || this.s.tool === 'crop') this.dropClutter(d.from, p);
      if (this.s.tool === 'level') this.command({ type: 'level', ...this.levelRect(d.from, p), level: this.s.level ?? d.level });
    });
    addEventListener('pointerup', () => { if (!this.drag) this.finish(); this.sliderKey = ''; });
    c.addEventListener('pointercancel', () => { this.endAiming(false); this.marquee.cancel(); this.drag = null; this.finish(); this.camDrag = null; });
    c.addEventListener('pointerleave', () => { this.pointer.inside = false; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (!this.walker) this.rig.distance *= Math.exp(e.deltaY * 0.0011); }, { passive: false });
    for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (e) => { this.shift = e.shiftKey; this.alt = e.altKey; if (e.key === 'Alt') e.preventDefault(); });
    addEventListener('keydown', (e) => {
      if (!Menu.listens(e)) return;
      this.keys.add(e.code);
      if (this.walker && e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (e.code === 'KeyT' && e.shiftKey) { this.menu.setDrawings(!this.menu.drawings.checked); return; }
      if (this.walker) { this.walkKey(e); return; }
      if (this.troops.key(e) || this.menu.key(e)) return;
      if (e.code === 'Escape') { this.endAiming(false); this.marquee.cancel(); this.s.unitSpot = this.s.unitCharge = this.s.unitPlunder = false; this.troops.refresh(); this.drag = null; this.chosen = null; this.menu.setTool('inspect'); } else if (e.code === 'Delete' && this.s.tool === 'inspect') this.removeChosen();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  // ------------------------------------------------ panely

  private reset(): void {
    this.replace(this.fresh(this.world.map), false, 'Mapa začíná znovu.');
  }

  private unitOptions(box: HTMLElement): void {
    const { world } = this;
    box.append(...unitPanel({
      units: world.rules.units, combat: this.rules.combat, edit: (kind, rank, side) => this.menu.unitDialog(kind, rank, side), s: this.s, chosen: new Set(this.squad().map((u) => u.id)),
      all: world.units.map((u) => { const spot = u.home && spotOf(world, u.home); return { u, home: u.home !== undefined, where: spot ? SPOTS[spot.kind] : null }; }),
      army: world.army, goods: this.rules.resources, order: (units, order) => this.command({ type: 'order', units, order }),
      sides: this.rules.combat.sides, turn: (units, side) => { this.command({ type: 'side', units, side }); this.menu.refreshOptions(); },
      pick: (ids) => this.pickUnits(ids), again: () => this.menu.refreshOptions(),
      beside: (id) => this.besides(world.units.find((o) => o.id === id)!).map((o) => o.id),
      leave: (ids) => { for (const unit of ids) this.command({ type: 'leave', unit }); this.menu.refreshOptions(); },
      dismiss: (units) => { this.command({ type: 'dismiss', units }); this.menu.refreshOptions(); },
    }));
  }

  private fillMaps(): void {
    const list = (maps: MapFile[]): [string, string][] => maps.map((m) => [m.id, m.name]);
    // Nově vytvořená mapa mezi uloženými ještě není, ale její jméno má být vidět.
    const { map } = this.world;
    const nova = [...this.builtIn, ...this.custom].some((m) => m.id === map.id) ? [] : list([map]);
    this.menu.showMaps([['Otevřená mapa', nova], ['Zkušební mapy', list(this.builtIn)], ['Vlastní mapy', list(this.custom)]], this.world.map.id);
  }

  private leaveDialog(href = $<HTMLAnchorElement>('home').href, title = 'Odejít na úvodní stránku?'): void {
    const d = $<HTMLDialogElement>('dialog');
    d.replaceChildren(el('h2', {}, title), el('p', {}, 'Od posledního uložení se ve hře něco změnilo. Když odejdeš bez uložení, změny se ztratí.'),
      el('div', { className: 'row' }, el('button', { onclick: () => { d.close(); void saveDialog(this.files()); } }, 'Uložit hru'), el('button', { onclick: () => { location.href = href; } }, 'Odejít bez uložení'), el('button', { onclick: () => d.close() }, 'Zůstat')));
    d.showModal();
  }

  /** Co společné dialogy Uložit a Načíst potřebují od klasické hry. */
  private files(): FilesHost {
    const game = this;
    const map = (n: string): SKrivosti<MapFile> => this.withShape(this.world.toMap(`vlastni-${Date.now()}`, n, 'Vlastní mapa'));
    return {
      what: 'hru', get title() { return game.world.map.name; }, toast: (text) => this.menu.toast(text),
      list: async () => (await db.all<SavedGame>('games')).map((g) => ({ name: g.name, date: g.date, ...(g.krivost ? { note: 'křivá mapa' } : {}), load: () => this.openGame(g), remove: async () => { await db.remove('games', g.name); } })),
      save: async (name) => {
        const { world } = this;
        await db.put('games', { name, date: Date.now(), data: world.save(), ...(KRIVOST ? { krivost: zapisKrivost(KRIVOST) } : {}) } satisfies SavedGame);
        this.unsaved.delete(world);
      },
      download: (name) => { download(name, this.withShape(this.world.save())); this.unsaved.delete(this.world); },
      open: (text) => this.importFile(text),
      maps: {
        list: () => this.custom.map((m) => ({ name: m.name, load: () => this.start(m), remove: async () => { await db.remove('maps', m.id); this.custom = this.custom.filter((x) => x.id !== m.id); this.fillMaps(); } })),
        save: (name) => this.addMap(map(name)), download: (name) => download(name, map(name)),
      },
    };
  }

  private async addMap(m: MapFile): Promise<void> {
    await db.put('maps', m);
    this.custom = [...this.custom.filter((x) => x.id !== m.id), m];
    this.fillMaps();
  }

  private async importFile(text: string): Promise<void> {
    const file = readFile(text);
    if (file.kind === 'mesto') throw new Error('Tohle je město z křivé sítě. Otevři ho na stránce Město na křivé síti.');
    const data = file.data as SKrivosti<SaveFile> | SKrivosti<MapFile>;
    if (data.format === 'hradby-hra' && data.krivost && !KRIVOST) throw new Error('Tahle hra je z ohnuté mapy. V editoru křivostí otevři Celou hru na ohnuté mapě a načti ji tam.');
    if (data.format === 'hradby-hra') {
      this.replace(World.load(data, this.rules), true, 'Hra je načtená ze souboru.', data.krivost); return; }
    const errors = validateMap(data as MapFile);
    if (errors.length > 0) throw new Error(errors.slice(0, 3).join(' '));
    const m = data as MapFile;
    if (this.builtIn.some((b) => b.id === m.id)) m.id = `vlastni-${Date.now()}`;
    await this.addMap(m);
    this.start(m);
  }
}

/** Hodnoty uložené editorem povrchů nebo hradeb; poškozený zápis se ignoruje. */
function readStored<T>(key: string, validate: (v: Record<string, T>) => string[]): Record<string, T> | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, T> | null;
    return v && validate(v).length === 0 ? v : undefined;
  } catch { return undefined; }
}

try {
  const [rules, maps, custom] = await Promise.all([loadRules(), loadBuiltInMaps(), db.all<MapFile>('maps').catch(() => [])]);
  if (KRIVOST) { document.title = 'Mapa s křivostí · Hradby a voda'; zapni(); }
  const game = new Game(rules, maps, custom);
  const saved = PARAMS.get('hra');
  if (saved) { const g = (await db.all<SavedGame>('games')).find((x) => x.name === saved); if (g) game.openGame(g); else game.menu.toast(`Uložená hra „${saved}“ tu není.`); }
  // Přístup z konzole prohlížeče pro pokusy a ladění.
  (window as unknown as { hra: Game }).hra = game;
} catch (e) {
  document.body.append(el('div', { className: 'panel error' }, `Hru se nepodařilo spustit.\n\n${(e as Error).message}`));
  throw e;
}
