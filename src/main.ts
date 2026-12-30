import * as THREE from 'three';
import { CameraRig, Overlay, pick, pickLevels, View } from './render/view';
import { survey } from './render/survey';
import { clutterUnder, type Thing, thingKey, thingLives, thingMark, thingTile, thingUnder } from './render/things';
import { removal, selectionPanel } from './ui/selection';
import type { QuayWish } from './sim/quays';
import { addMound, fillShape, trimShape, type Trim, gullyShape, moatShape, type MoatSide, type Mound, type MoundForm, moundShape, sealingSoil, type Shape, type Shaped, type Terraces, terraceShape } from './sim/shaping';
import { EYE, Walker } from './render/walker';
import { LEVEL_H, MAX_LEVEL, MAX_WALK_STEP, MIN_LEVEL, TICKS_PER_SECOND } from './sim/constants';
import { ANGLES, DEFAULT_MOSAIC, type Mosaic, mosaicImage, mosaicOf, mosaicPeriod, type Net, NETS, randomMosaic, sameMosaic, type Tint, TINTS } from './sim/mosaic';
import { roadAt, SQUARE, townGround } from './sim/roads';
import { evaporationAt, hasForestShape, type Rules, SEASONS, type SoilRule, type StructureType, validateSoils, validateWalls, type WallRule } from './sim/rules';
import { type BuildSpec, type Command, type MapFile, type SaveFile, validateMap, World } from './sim/world';
import { db, download, loadBuiltInMaps, loadRules, type SavedGame } from './storage';
import { clock, skyAt } from './sim/day';
import { fillGap } from './sim/stairs';
import { edgeAbove, edgeOf, floatingHit, pierAt } from './sim/edges';
import { CENTER, clutterProblem, edgeAt, edgeKey, fenceProblem, fieldProblem, isWicket, slotKey, SLOTS } from './sim/clutter';
import { FIELDS } from './sim/furnish';
import type { Land } from './sim/rules';
import { ghostGeometry } from './render/clutterView';
import { badges, clutterCatalog, CROP, picture } from './ui/clutterCatalog';
import { craftText, NO_CRAFT } from './sim/crafts';
import { rampartSide } from './sim/ramparts';
import { doorAt, doorProblem, floorCost, floorsText, houseCovers, houseStyle, NO_PLASTER, SIDES, unitBase, wayThrough, CUT_EXTRAS, CUT_LOOKS, cutAt, cutProblem, type CutExtra, type CutLook, isMasonry, lookFits } from './sim/houses';
import { MeshBuilder } from './render/meshBuilder';
import { BATTLEMENT, DOOR_AUTO, DOOR_NONE, isFort, costOf, footprint, GATES, hasWalk, HEIGHTS, strengthOf, THICKNESS, TOWERS, WATER_GATE, canRoof } from './sim/walls';
import { bridgeTowerCost, deckMiddle, planSpan, sliceOf, spanTiles, towerAt, TOWER_HEIGHTS, type Viaduct } from './sim/viaducts';
import { el } from './ui/dom';
import { auto, check, chips, pair, range, segments, select } from './ui/fields';
import { toolIcon } from './ui/icons';
import { StructureMenu } from './ui/structureMenu';
import { soilEditor } from './ui/soilEditor';
import { wallEditor } from './ui/wallEditor';
import { straighten, brushOffsets, line, type ToolId, TOOL_GROUPS, toolInfo, TOOLS, type ToolSettings } from './ui/tools';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const num = (v: number, digits = 1): string => (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toLocaleString('cs-CZ', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
const MAX_GAUGES = 12;
const SOILS_KEY = 'hradby-povrchy';
const WALLS_KEY = 'hradby-druhy';
const ARROWS_KEY = 'hradby-sipky';

/** Volba mostní věže v seznamu druhů mostů. */
const TOWER = '#vez';

const PANELS_KEY = 'hradby-panely';

/** Pravidlo, které není potřeba mít pořád na očích; skládá se pod Tipy. */
const tip = (text: string): HTMLElement => el('p', { className: 'tip' }, text);
/** Cena nebo pevnost; drží se dole na kraji panelu. */
const costLine = (text: string): HTMLElement => el('p', { className: 'cost' }, text);

const levelsText = (v: number): string => `${v} ${v === 1 ? 'úroveň' : v < 5 ? 'úrovně' : 'úrovní'}`;
const signed = (v: number): string => String(v).replace('-', '−');
const roof = (byItself: string, value: boolean | null, set: (v: boolean | null) => void): HTMLElement => segments<boolean | null>('Střecha', value, [[null, byItself], [true, 'ano'], [false, 'ne']], set);

/** Nástroje, které před provedením ukazují budoucí tvar terénu. */
const SHAPERS: ToolId[] = ['hill', 'gully', 'moat', 'trim', 'fill', 'terrace'];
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

class Game {
  world!: World;
  private view!: View;
  private speed = 1;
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
  private readonly s: ToolSettings = {
    hill: { radius: 6, height: 4, flat: 0, form: 'cone', valley: false },
    gully: { depth: 2, width: 2, wild: 0.4, branches: 1, seed: 1, spring: true },
    moat: { depth: 2, width: 1, gap: 0, side: 'outer', even: true, dam: true, lining: 'ubity_jil' },
    trim: { reach: 4, side: 'low', whole: true },
    fill: { level: null, keep: true, all: true },
    terraceHigh: 1,
    terrace: { level: null, steps: 3, axis: 'auto', rise: null, walls: 'need', ramp: true },
    eraseClutter: false, wholePart: true, quay: 'auto', quayLevel: null,
    tool: 'inspect', road: 'pesina', mosaic: DEFAULT_MOSAIC, clutterMode: 'one', clutterKind: 'lavicka', clutterTags: [], clutterLand: null, clutterTurn: 0, clutterDensity: 0.7, clutterGroups: [], cutLook: null, cutExtras: null, houseBig: false, housePlaster: null, housePaint: false, spanEnd: null, houseCraft: null, houseQuoins: null, houseTall: null, doorKind: 'dvere', brush: 1, level: null, step: 1, species: [], treeKind: 'broadleaf', treeWater: false, treeSize: null, treeShrink: 0.2, treeForest: false, treeState: 'alive', ruined: false, houseStyle: '', houseMaterial: 'hrazdeni', eraseWhole: false, rate: 0.6, soil: '', free: true, wallKind: 'kamen', fortAuto: true, fortKind: 'kamen', thick: 1, high: 1, towerSize: 0, towerRound: true, towerDoor: DOOR_AUTO, spanKind: 'kamenny', bridgeTower: false, bridgeTowerHigh: 0, bridgeSize: 0, bridgeDir: null, gateSize: 1, gateThick: 1, gateHigh: 1, gateWalkway: false, towerRoof: null, gateRoof: null, bridgeTowerRoof: null, gateDir: null };
  private pointer = { x: 0, y: 0, inside: false };
  private clock: { text: HTMLElement; hour: HTMLInputElement } | null = null;
  /** Naposledy položená věc a kde přitom byla myš. */
  private placed: { key: number; x: number; y: number } | null = null;
  /** Rozdělané tažení nástrojem. */
  private drag: { from: THREE.Vector3; last: THREE.Vector3; level: number; /** Mažou se jen drobnosti. */ item?: boolean; done: Set<number>; /** Dům: tažení začalo na domě, takže jen přidává podlaží. */ onHouse: boolean; /** Klik věc otočil, tažení už nic nepokládá. */ turned?: boolean; /** Klik vyřízl blok domu, tažení už nemaže. */ cut?: boolean; /** Kopec: terén na začátku tahu a co k němu tah přidává. */ mound?: { base: Int8Array; stroke: Map<number, number>; sent: string } } | null = null;
  /** Poslední spočítaný tvar terénu; platí, dokud se nezmění zadání ani svět. */
  private lastShape: { key: string; shape: Shaped } | null = null;
  /** Věc vybraná nástrojem Vybrat a stav světa, pro který je popis spočítaný. */
  private chosen: { thing: Thing; rev: string; tiles: number[] } | null = null;
  /** Vodočty položené nástrojem Měřit. */
  private gauges: { x: number; y: number; box: HTMLElement }[] = [];
  private readonly arrows = el('input', { type: 'checkbox', checked: readArrows(), onchange: () => this.setArrows(this.arrows.checked) });
  private readonly probeBox = el('div', { className: 'gauge follow', hidden: true });
  /** Povrchy upravené v editoru; platí pro každou mapu, která nemá vlastní. */
  private mySoils: Record<string, SoilRule> | undefined;
  private myWalls: Record<string, WallRule> | undefined;
  private shift = false;
  private readonly panels = { sky: true, water: false, tips: false, more: false, tune: false, ...readPanels() };
  private readonly menu = new StructureMenu();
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
    this.s.clutterGroups = [...Object.keys(rules.clutter.groups), FIELDS];
    this.mySoils = readStored(SOILS_KEY, validateSoils);
    this.myWalls = readStored(WALLS_KEY, validateWalls);
    document.body.append(this.probeBox);
    this.s.soil = Object.keys(rules.soils)[1] ?? Object.keys(rules.soils)[0]!;
    this.s.species = Object.keys(rules.trees).slice(0, 1);
    this.buildUi();
    this.bindInput();
    const wanted = new URLSearchParams(location.search).get('mapa');
    this.start(this.maps().find((m) => m.id === wanted) ?? builtIn[0]!);
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private maps(): MapFile[] { return [...this.builtIn, ...this.custom]; }

  // ------------------------------------------------ svět

  private fresh(map: MapFile): World { return new World(structuredClone(map), this.rules, { soils: map.soilRules ?? this.mySoils, walls: map.wallRules ?? this.myWalls }); }

  private start(map: MapFile): void { this.replace(this.fresh(map), true, `Mapa: ${map.name}`); }

  /** Vymění svět a chvíli nabízí návrat k tomu, který tu byl; jinak by jeden stisk zahodil celou stavbu. */
  private replace(world: World, recenter: boolean, text: string): void {
    const before = this.world as World | undefined;
    this.show(world, recenter);
    if (before) this.toast(text, { name: 'Vrátit zpět', run: () => { if (this.world === world) this.show(before, recenter); } });
  }

  private show(world: World, recenter: boolean): void {
    this.setWalking(false);
    if (this.view) { this.scene.remove(this.view.group); this.view.dispose(); }
    this.gauges.forEach((g) => g.box.remove());
    this.gauges = [];
    this.menu.close();
    this.chosen = null;
    this.world = world;
    this.view = new View(world);
    this.view.showArrows = this.arrows.checked;
    this.scene.add(this.view.group);
    this.drag = null;
    this.debt = 0;
    if (recenter) {
      this.rig.target.set(world.w / 2, 0.8, world.h / 2);
      this.rig.distance = Math.max(world.w, world.h) * 1.45;
    }
    this.fillMaps();
    this.refreshHint();
    this.refreshWeather();
    this.refreshOptions();
  }

  command(c: Command): void { this.world.apply(c); this.flushEvents(); }

  private flushEvents(): void {
    const texts = new Set(this.world.events.map((e) => e.text));
    this.world.events = [];
    for (const t of texts) this.toast(t);
  }

  toast(text: string, action?: { name: string; run: () => void }): void {
    const t = el('div', { className: 'toast' }, text, ...(action ? [el('button', { onclick: () => { t.remove(); action.run(); } }, action.name)] : []));
    const box = $('toasts');
    box.append(t);
    while (box.children.length > 4) box.firstElementChild!.remove();
    setTimeout(() => t.remove(), action ? 10_000 : 3500);
  }

  // ------------------------------------------------ procházka

  setWalking(on: boolean): void {
    if (on === (this.walker !== null)) return;
    const { rig } = this;
    this.keys.clear();
    this.drag = this.camDrag = null;
    this.menu.close();
    this.pointer.inside = false;
    if (on) {
      this.walker = new Walker(this.world, () => this.view.solid);
      this.walker.place(rig.target.x, rig.target.z, rig.yaw);
      this.lockMouse();
    } else {
      rig.target.set(this.walker!.pos.x, rig.target.y, this.walker!.pos.z);
      rig.yaw = this.walker!.yaw;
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
    const key = (k: string, what: string): (Node | string)[] => [el('b', {}, k), ` ${what}   `];
    $('walkbar').replaceChildren(...(document.pointerLockElement ? [] : [...key('klikni', 'a rozhlížej se myší')]), ...key('WASD', this.walker.flying ? 'let' : 'chůze'), ...key('Shift', 'rychleji'),
      ...(this.walker.flying ? [...key('mezerník', 'nahoru'), ...key('C', 'dolů'), ...key('F', 'přestat létat')] : [...key('mezerník', 'skok'), ...key('F', 'létat')]),
      ...key('E', 'brána'), ...key('V', 'zpět'));
  }

  private setFlying(on: boolean): void { this.walker!.setFlying(on); this.refreshWalkbar(); }

  private walk(dt: number): void {
    const k = (...codes: string[]): number => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    const { flying } = this.walker!;
    this.walker!.update(dt, {
      ahead: k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), aside: k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'),
      rise: flying ? k('Space') - k('KeyC') : 0, jump: k('Space') === 1, fast: this.shift,
    });
    this.rig.target.copy(this.walker!.pos);
    this.walker!.aim(this.rig.camera);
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
    this.toast('Žádná brána není na dosah.');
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
    this.debt += dt * this.speed * TICKS_PER_SECOND;
    const limit = performance.now() + 24;
    while (this.debt >= 1) {
      this.world.step();
      this.debt--;
      if (performance.now() > limit) { this.debt = Math.min(this.debt, 1); break; }
    }
    this.flushEvents();
    if (!this.walker) this.moveCamera(dt);
    this.hover();
    this.view.update(dt, this.time, this.rig.target);
    (this.scene.background as THREE.Color).copy(this.view.backdrop);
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
    this.updateGauges();
    if (this.frames++ % 10 === 0) this.refreshStats();
    // Přestavěná budova má hned nový popis.
    if (this.s.tool === 'inspect' && this.chosen && this.chosen.rev !== this.surveyRev() && !this.sliding()) this.refreshOptions();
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

  private describe(x: number, y: number): HTMLElement[] {
    const p = this.world.probe(x, y);
    const rows = [el('strong', {}, p.depth > 0.004 ? `${p.sea ? 'Moře' : 'Hloubka'} ${num(p.depth, 2)}` : 'Sucho'), el('span', {}, `${p.depth > 0.004 ? 'dno' : 'země'} ${num(p.ground)}${p.depth > 0.004 ? ` · hladina ${num(p.surface, 2)}` : ''}`)];
    if (p.speed > 0.05 && p.depth > 0.004) rows.push(el('span', {}, `proud ${num(p.speed)} čtverce za s`));
    const [tx, ty] = [Math.floor(x), Math.floor(y)];
    const road = roadAt(this.world, tx, ty);
    if (road) rows.push(el('span', {}, road.half !== null ? road.name : `${road.name.split(': ')[1] ?? road.name}, ${townGround(this.world)[this.world.tile(tx, ty)] === SQUARE ? 'náměstí' : 'ulice'}`));
    if (!p.sea) rows.push(el('span', {}, `${p.soil.name}${p.soil.capacity > 0 ? `, vlhkost ${Math.round(p.wet * 100)} %` : ''}`));
    return rows;
  }

  private toggleGauge(): void {
    const p = this.target();
    if (!p) return;
    const near = this.gauges.findIndex((g) => Math.hypot(g.x - p.x, g.y - p.z) < 0.6);
    if (near >= 0) { this.gauges.splice(near, 1)[0]!.box.remove(); this.refreshOptions(); return; }
    if (this.gauges.length >= MAX_GAUGES) { this.toast(`Vodočtů může být nejvýš ${MAX_GAUGES}.`); return; }
    const box = el('div', { className: 'gauge' });
    document.body.append(box);
    this.gauges.push({ x: p.x, y: p.z, box });
    this.refreshOptions();
  }

  /** Popisky drží nad svým místem na mapě, údaje se obnovují šestkrát za sekundu. */
  private updateGauges(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const refresh = this.frames % 10 === 0;
    for (const g of this.gauges) {
      const at = new THREE.Vector3(g.x, Math.max(this.world.ground(g.x, g.y), this.world.water.surface(this.world.cellAt(g.x, g.y))), g.y).project(this.rig.camera);
      g.box.style.transform = `translate(${((at.x + 1) / 2) * w}px, ${((1 - at.y) / 2) * h}px) translate(-50%, -100%)`;
      g.box.hidden = at.z > 1;
      if (refresh || !g.box.hasChildNodes()) g.box.replaceChildren(...this.describe(g.x, g.y));
    }
    const p = this.s.tool === 'measure' && this.pointer.inside && !this.camDrag ? this.target() : null;
    this.probeBox.hidden = !p;
    if (!p) return;
    this.probeBox.style.transform = `translate(${this.pointer.x + 18}px, ${this.pointer.y + 14}px)`;
    this.probeBox.replaceChildren(...this.describe(p.x, p.z));
  }

  // ------------------------------------------------ nástroje

  private ray(): THREE.Ray {
    const r = new THREE.Raycaster();
    const { clientWidth: w, clientHeight: h } = this.canvas;
    r.setFromCamera(new THREE.Vector2((this.pointer.x / w) * 2 - 1, 1 - (this.pointer.y / h) * 2), this.rig.camera);
    return r.ray;
  }

  private target(): THREE.Vector3 | null {
    if (this.drag?.mound) return pickLevels(this.world, this.drag.mound.base, this.ray());
    const terrain = ['raise', 'lower', 'level', 'hill', 'gully', 'fill', 'terrace'].includes(this.s.tool);
    // Při tažení hradby se míří na terén, jinak by paprsek zachytávala právě stavěná zeď.
    const rising = this.s.tool === 'wall' || this.s.tool === 'bridge' || (this.s.tool === 'house' && !this.drag?.onHouse);
    const ray = this.ray();
    const p = pick(this.world, ray, !terrain && !(rising && this.drag), this.s.tool === 'house');
    if (!p || this.s.tool !== 'clutter' || this.s.clutterMode !== 'one' || this.s.clutterKind.startsWith(CROP)) return p;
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

  /** Cesta se táhne jako hradba od místa k místu; dlažba a odstraňování jsou štětec. */
  private layingRoad(): boolean { return this.s.tool === 'road' && this.s.road !== null && this.world.rules.roads[this.s.road]!.half !== null; }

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

  /** Zvýrazní, co nástroj zasáhne, a při tažení štětcem ho rovnou použije. */
  private hover(): void {
    const p = this.pointer.inside && !this.camDrag ? this.target() : null;
    if (!['clutter', 'door', 'loggia', 'erase', 'inspect'].includes(this.s.tool) || !p) this.showGhost([], []);
    if (!p || !SHAPERS.includes(this.s.tool)) this.overlay.preview(this.world, null);
    if (!p) { this.overlay.set(this.world, this.s.tool === 'inspect' ? this.chosen?.tiles ?? [] : [], []); return; }
    const { tool } = this.s;
    if (tool === 'inspect') { this.hoverInspect(p); return; }
    if (tool === 'clutter') { this.hoverClutter(p); return; }
    if (tool === 'door') { this.hoverDoor(p); return; }
    if (tool === 'loggia') { this.hoverLoggia(p); return; }
    if (tool === 'hill') { this.hoverHill(p); return; }
    if (SHAPERS.includes(tool)) { this.hoverShape(p); return; }
    if (tool === 'erase' && (this.eraseItem(p) || (!this.s.eraseClutter && this.eraseBlock()))) return;
    if (tool === 'raise' || tool === 'lower') {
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
    } else if (tool === 'wall' || this.layingRoad()) {
      this.overlay.set(this.world, this.wallTiles(this.drag?.from ?? p, p), []);
    } else if (tool === 'bridge' && this.s.bridgeTower) this.showBridgeTower(p);
    else if (tool === 'bridge' && this.s.spanKind !== null && this.drag) {
      const { span, tiles } = this.plan(this.drag.from, p);
      this.overlay.set(this.world, tiles.filter(([x, y]) => this.world.isLand(x, y)).map(([x, y]) => this.world.tile(x, y)), [], span !== null, span ? Math.max(span.ha, span.hb) : undefined);
    } else {
      const tiles = this.tilesAround(p);
      if (this.drag && tool !== 'unit') {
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
      } else if (tool === 'house') {
        const free = tiles.filter((t) => this.world.houseProblem(t, this.spec('house'), this.s.ruined) === null);
        const over = this.world.viaductAt(Math.floor(p.x), Math.floor(p.z));
        const deck = over && p.y > deckMiddle(over, Math.floor(p.x), Math.floor(p.z)) - 0.35 ? over : null;
        this.overlay.set(this.world, free.length > 0 ? free : tiles, [], free.length > 0, deck ? Math.max(deck.ha, deck.hb) + 0.02 : undefined);
      } else this.overlay.set(this.world, tiles, []);
    }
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
  private sideOf(p: THREE.Vector3): number {
    const [u, v] = [p.x - Math.floor(p.x) - 0.5, p.z - Math.floor(p.z) - 0.5];
    return Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3;
  }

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
    const same = doorAt(world, x, y, d, k) === s.doorKind;
    this.command({ type: 'houseDoor', tile: world.tile(x, y), side: d, floor: k, kind: same ? null : s.doorKind });
    if (why === null && s.doorKind === 'vrata' && k === 0 && wayThrough(world, x, y, d)) this.toast('Tudy teď vede průjezd na nádvoří.');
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
      const { inset, floorHeight } = houseStyle(world, world.structureAt(at.x, at.y)!);
      const [dx, dy] = SIDES[at.d]!;
      const off = 0.5 - inset + 0.03;
      const y0 = unitBase(world, at.x, at.y) + at.k * floorHeight;
      const wide = this.s.doorKind === 'vrata' ? 0.42 : this.s.doorKind === 'dvirka' ? 0.16 : 0.24;
      m.box(at.x + 0.5 + dx * off, at.y + 0.5 + dy * off, dx ? 0.06 : wide, dy ? 0.06 : wide, y0 + 0.02, y0 + floorHeight * 0.8, new THREE.Color('#ffd34d'));
    }
    this.ghost.geometry = m.build();
    this.ghost.material.color.set(ok ? '#ffffff' : '#ff5a4a');
  }

  /** Blok domu, do kterého míří myš; s through paprsek vyříznutými bloky proletí na zeď za nimi. */
  private blockUnder(through: boolean): { x: number; y: number; k: number; t: number } | null {
    const { world } = this;
    const ray = this.ray();
    const p = new THREE.Vector3();
    if (ray.direction.y >= -0.01) return null;
    for (let t = Math.max(0, (MAX_LEVEL * LEVEL_H + 8 - ray.origin.y) / ray.direction.y), i = 0; i < 12000; i++, t += 0.02) {
      ray.at(t, p);
      const [x, y] = [Math.floor(p.x), Math.floor(p.z)];
      if (!world.isLand(x, y)) { if (p.y < MIN_LEVEL * LEVEL_H) return null; continue; }
      const s = world.structureAt(x, y);
      if (s?.type !== 'house' || s.ruined) { if (p.y <= world.ground(p.x, p.z)) return null; continue; }
      const { floorHeight, inset } = houseStyle(world, s);
      const n = s.house!.floors.length;
      const k = Math.floor((p.y - unitBase(world, x, y)) / floorHeight);
      if (k < 0) return null;
      if (p.y > unitBase(world, x, y) + n * floorHeight + 0.25) continue;
      const cell = (v: number): number => (v < inset ? -1 : v > 1 - inset ? 1 : 0);
      const floor = Math.min(k, n - 1);
      if (!houseCovers(world, x, y, cell(p.x - x), cell(p.z - y), floor) || (through && cutAt(world, x, y, floor))) continue;
      return { x, y, k: floor, t };
    }
    return null;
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
    this.refreshOptions();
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

  /** Smaže vybranou věc klávesou. */
  private removeChosen(): void {
    const c = this.chosen && thingLives(this.world, this.chosen.thing) ? removal(this.world, this.chosen.thing) : null;
    if (!c) return;
    this.command(c);
    this.choose(null);
  }

  private surveyRev(): string { return Object.values(this.world.rev).join(); }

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
      world, thing, yaw: this.rig.yaw, whole: s.wholePart, setWhole: (v) => { s.wholePart = v; },
      icons: (r) => this.rules.resources[r]?.icon ?? r, free: () => s.free,
      // Posuvník se nesmí pod rukou překreslit, proto se změna bere jako už zobrazená.
      command: (c) => { this.command(c); chosen.rev = this.surveyRev(); },
      again: (next) => { if (next) this.choose(next); else this.refreshOptions(); },
      toggleGate: (tile) => this.toggleGate(tile),
      send: (x, y) => { const u = world.units[0]; if (u) this.command({ type: 'move', unit: u.id, x, y, up: true }); },
    }));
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
    this.overlay.set(world, tiles, shape?.way ?? [], !why || (s.tool === 'terrace' && !this.drag));
  }

  /** Tvar, který by nástroj na tomhle místě vytvořil. */
  private shapeAt(p: THREE.Vector3): Shape | null {
    const { world, s } = this;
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
    if (!shape) { this.toast(this.lastShape!.shape as string); return; }
    const was = shape.verts.map((v) => world.levels[v]!);
    const soils = new Map<string, number[]>();
    for (const t of shape.soil?.tiles ?? []) { const id = world.soilIds[world.soils[t]!]!; soils.set(id, [...(soils.get(id) ?? []), t]); }
    const fresh = (shape.walls ?? []).filter((t) => !world.structures[t]);
    const spring = shape.spring !== undefined && !world.sources.some((q) => world.tile(q.x, q.y) === shape.spring) ? shape.spring : undefined;
    this.command({ type: 'sculpt', verts: shape.verts, levels: shape.levels });
    if (shape.soil) this.command({ type: 'soil', ...shape.soil });
    const highs = (shape.highs ?? []).map((h) => ({ ...h, was: world.structures[h.tile]!.high }));
    for (const h of highs) this.command({ type: 'wallHigh', tiles: [h.tile], high: h.high });
    if (shape.walls) this.command({ type: 'build', structure: 'wall', tiles: shape.walls, free: s.free, spec: { ...this.spec('wall'), high: s.terraceHigh } });
    if (spring !== undefined) this.command({ type: 'source', tile: spring, rate: s.rate });
    if (s.tool === 'gully') s.gully.seed++;
    const name = toolInfo(s.tool).name;
    this.toast(shape.note ?? `${name}: hotovo.`, { name: 'Vrátit zpět', run: () => {
      if (this.world !== world) return;
      const built = fresh.filter((t) => world.structures[t]?.type === 'wall');
      if (built.length > 0) this.command({ type: 'erase', tiles: built });
      if (spring !== undefined) this.command({ type: 'dry', tile: spring });
      this.command({ type: 'sculpt', verts: shape.verts, levels: was });
      for (const h of highs) this.command({ type: 'wallHigh', tiles: [h.tile], high: h.was });
      for (const [soil, tiles] of soils) this.command({ type: 'soil', tiles, soil });
    } });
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
    if (!same && s.cutLook && !lookFits(s.cutLook, masonry)) this.toast(masonry ? 'Trámy patří k dřevěným a hrázděným domům, zděný si vybere tvar sám.' : 'Oblouky potřebují zdivo, dřevo si vybere tvar samo.');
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
    // Tah začatý na drobnosti maže dál jen drobnosti.
    if (!thing && !this.drag?.item) return false;
    this.overlay.set(world, [], []);
    this.showThing(this.ghost, thing, true);
    if (!this.drag || !thing) return true;
    this.drag.item = true;
    this.command(removal(world, thing)!);
    this.showGhost([], []);
    return true;
  }

  /** Mazání míří na zeď pod horním patrem: vyřízne se jen ten blok. Vrací false, když se maže po čtvercích. */
  private eraseBlock(): boolean {
    const { world, s } = this;
    if (this.drag?.cut) { this.showGhost([], []); this.overlay.set(world, [], []); return true; }
    const at = s.eraseWhole || s.brush > 1 || (this.drag && this.drag.done.size > 0) ? null : this.blockUnder(true);
    if (!at || cutProblem(world, at.x, at.y, at.k) !== null) { this.showGhost([], []); return false; }
    this.overlay.set(world, [], []);
    this.showBlock(at, true);
    if (this.drag) { this.drag.cut = true; this.command({ type: 'cut', tile: world.tile(at.x, at.y), floor: at.k, on: true }); }
    return true;
  }

  /** Klik na věc stejného druhu ji otočí o čtvrt kruhu; věc u strany se přestaví k další volné straně. */
  private turnItem(x: number, y: number, slot: number): boolean {
    const { world, s, placed } = this;
    if (!world.isLand(x, y)) return false;
    const t = world.tile(x, y);
    const slots = slot >= CENTER ? [4, 5, 6, 7] : [0, 1, 2, 3];
    const has = (k: number): boolean => world.clutter.get(slotKey(world, x, y, k)) === s.clutterKind;
    // Myš zůstala po minulém kliku na místě: otáčí se to, co právě přibylo.
    const again = placed && Math.hypot(this.pointer.x - placed.x, this.pointer.y - placed.y) < 5 && Math.floor(placed.key / SLOTS) === t ? placed.key % SLOTS : -1;
    const from = slot >= CENTER ? slots.find(has) : again >= 0 && again < CENTER && has(again) ? again : has(slot) ? slot : undefined;
    if (from === undefined) return false;
    const first = slots[0]!;
    const to = [1, 2, 3].map((k) => first + ((from - first + k) % 4)).find((k) => slot >= CENTER || (!world.clutter.has(slotKey(world, x, y, k)) && clutterProblem(world, s.clutterKind, x, y, k) === null));
    if (to === undefined) return true;
    this.command({ type: 'clutter', tile: t, slot: from, kind: null });
    this.command({ type: 'clutter', tile: t, slot: to, kind: s.clutterKind });
    this.placed = { key: slotKey(world, x, y, to), x: this.pointer.x, y: this.pointer.y };
    if (slot >= CENTER) { s.clutterTurn = to - CENTER; this.refreshOptions(); }
    return true;
  }

  /** Strana čtverce nejblíž myši; na šikmém nábřeží je jen jedna, na dlažbě u hrany a na vodě pod ní. */
  private edgeSide(q: THREE.Vector3, water: boolean): number {
    const [x, y] = [Math.floor(q.x), Math.floor(q.z)];
    const bevel = this.world.isLand(x, y) ? this.world.bevels[this.world.tile(x, y)]! : 0;
    if (bevel && edgeOf(this.world, x, y, bevel - 1)) return water ? (bevel + 1) % 4 : bevel - 1;
    return this.sideOf(q);
  }

  private hoverClutter(p: THREE.Vector3): void {
    const { world, s } = this;
    const from = this.drag?.from ?? p;
    if (s.clutterMode !== 'one' || s.clutterKind.startsWith(CROP)) {
      this.showGhost([], []);
      const tiles = this.areaTiles(from, p);
      const free = s.clutterMode === 'one' ? tiles.filter((t) => world.fields[t]! > 0 || fieldProblem(world, t % world.w, Math.floor(t / world.w)) === null) : tiles;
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
    const at = (q: THREE.Vector3): { x: number; y: number; slot: number } => ({ x: Math.floor(q.x), y: Math.floor(q.z), slot: rule.place === 'center' ? CENTER + s.clutterTurn : rule.rampart && world.isLand(Math.floor(q.x), Math.floor(q.z)) && world.structureAt(Math.floor(q.x), Math.floor(q.z)) ? rampartSide(world, Math.floor(q.x), Math.floor(q.z), q.x - Math.floor(q.x) - 0.5, q.z - Math.floor(q.z) - 0.5) : this.edgeSide(q, rule.water === true) });
    let { x, y, slot } = at(p);
    // Schodům stačí ukázat i na vodu těsně pod hranou.
    const above = rule.edge !== undefined && world.isLand(x, y) && !edgeOf(world, x, y, slot) ? edgeAbove(world, x, y, slot) : null;
    if (above) ({ x, y, slot } = above);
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
    if (s.clutterMode === 'area') {
      if (s.clutterGroups.length === 0) { this.toast('Zaškrtni aspoň jednu skupinu.'); return; }
      const before = [world.clutter.size, world.fences.size, world.fields.reduce((n, k) => n + (k > 0 ? 1 : 0), 0)];
      this.command({ type: 'furnish', ...this.areaRect(from, p), groups: [...s.clutterGroups], density: s.clutterDensity, land: s.clutterLand });
      const now = [world.clutter.size, world.fences.size, world.fields.reduce((n, k) => n + (k > 0 ? 1 : 0), 0)].map((n, i) => n - before[i]!);
      this.toast(now.every((n) => n === 0) ? 'Tady nebylo co přidat. Vybavení potřebuje poblízku domy, náměstí nebo volnou zem pro pole.' : `Přibylo: věcí ${now[0]}, dílů plotu ${now[1]}, čtverců pole ${now[2]}.`);
    } else if (s.clutterMode === 'clear') this.command({ type: 'tidy', ...this.areaRect(from, p) });
    else if (s.clutterKind.startsWith(CROP)) this.command({ type: 'field', tiles: this.areaTiles(from, p), crop: s.clutterKind.slice(CROP.length) });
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
    const spec = world.completeSpec(tool, x, y, this.spec(tool));
    const ok = world.placement(tool, spec, x, y, tool === 'tower' && this.s.ruined);
    const all = footprint(tool, spec.size, spec.dir).map(([ox, oy]) => [x + ox, y + oy] as const).filter(([px, py]) => world.isLand(px, py)).map(([px, py]) => world.tile(px, py));
    this.overlay.set(world, ok ?? all, [], ok !== null);
  }

  /** Volby stavby z panelu nástroje. */
  private spec(type: StructureType): BuildSpec {
    const { s } = this;
    if (type === 'house') return { style: s.houseStyle, material: s.houseMaterial, big: s.houseBig, plaster: s.housePlaster ?? undefined, quoins: s.houseQuoins ?? undefined, tall: s.houseTall ?? undefined, craft: s.houseCraft ?? undefined };
    if (type === 'bridge') return s.bridgeDir === null ? { size: s.bridgeSize } : { size: s.bridgeSize, dir: s.bridgeDir };
    const spec: BuildSpec = { kind: type === 'wall' || s.fortAuto ? s.wallKind : s.fortKind, auto: s.fortAuto, ...this.gateShape(type), size: type === 'tower' ? s.towerSize : s.gateSize };
    if (type === 'gate' && !s.fortAuto && s.gateDir !== null) spec.dir = s.gateDir;
    if (type === 'gate' && s.gateSize >= WATER_GATE) spec.walkway = s.gateWalkway;
    if (type === 'tower') { spec.round = s.towerRound; spec.door = s.towerDoor; }
    const roof = type === 'tower' ? s.towerRoof : type === 'gate' ? s.gateRoof : null;
    if (roof !== null) spec.roof = roof;
    return spec;
  }

  /** Tloušťka a výška z panelu; brána má vlastní, jen když je nepřebírá z hradby. */
  private gateShape(type: StructureType): { thick: number; high: number } {
    const { s } = this;
    return type === 'gate' && !s.fortAuto ? { thick: s.gateThick, high: s.gateHigh } : { thick: s.thick, high: s.high };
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
    if (s.species.length === 0) { this.toast('Zaškrtni aspoň jeden druh rostliny.'); return; }
    let planted = 0;
    for (const tile of tiles) {
      const ids = this.plantable(tile);
      if (ids.length === 0) continue;
      planted++;
      this.command({ type: 'tree', tile, species: ids[Math.floor(Math.random() * ids.length)]!, size: s.treeSize, state: s.treeState, forest: s.treeForest, water: s.treeWater, shrink: s.treeShrink });
    }
    // Při tažení by hlášky jen rušily, důvod se řekne, když celé kliknutí nic nezasadilo.
    const why = planted === 0 && tiles.length > 0 && this.drag?.done.size === tiles.length ? this.world.cannotPlant(tiles[0]!, s.species[0]!, s.treeWater) : null;
    if (why) this.toast(why);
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
        ...(NETS[m.net].n >= 8 ? [segments('Propletení', m.depth, [[1, 'prosté'], [2, 'dvojité'], [3, 'husté']], (depth) => set({ depth }))] : []),
      ),
    ];
  }

  private useOnTiles(tool: ToolId, tiles: number[]): void {
    const { s } = this;
    if (tool === 'house' && this.repainting()) {
      this.command({ type: 'plaster', tiles, plaster: s.housePlaster });
      this.command({ type: 'dress', tiles, quoins: s.houseQuoins, tall: s.houseTall, craft: s.houseCraft });
    }
    else if (tool === 'house') {
      // Jedno tažení buď staví nové domy, nebo přidává podlaží; při přejetí hotového domu se nic navíc nestane.
      const fresh = s.ruined ? tiles : tiles.filter((t) => { const o = this.world.structures[t]; return (o?.type === 'house' && !o.ruined) === (this.drag?.onHouse ?? false); });
      if (fresh.length > 0) this.command({ type: 'build', structure: 'house', tiles: fresh, ruined: s.ruined, free: s.free, spec: this.spec('house') });
    } else if (tool === 'tower') this.command({ type: 'build', structure: tool, tiles, ruined: s.ruined, free: s.free, spec: this.spec(tool) });
    else if (tool === 'gate' || tool === 'bridge') this.command({ type: 'build', structure: tool, tiles, free: s.free, spec: this.spec(tool) });
    else if (tool === 'erase') this.command({ type: 'erase', tiles, whole: s.eraseWhole, clutterOnly: s.eraseClutter });
    else if (tool === 'tree') this.plant(tiles);
    else if (tool === 'soil') this.command({ type: 'soil', tiles, soil: s.soil });
    else if (tool === 'road') {
      const known = this.world.laidMosaics().length;
      this.command({ type: 'road', tiles, road: s.road, mosaic: s.mosaic, quay: s.quay, quayLevel: s.quayLevel });
      if (this.world.laidMosaics().length !== known) this.refreshOptions();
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
    this.menu.open(this.pointer.x, this.pointer.y, {
      world, tile, yaw: this.rig.yaw, icons: (r) => this.rules.resources[r]?.icon ?? r,
      free: () => this.s.free,
      command: (c) => this.command(c),
      toggleGate: () => this.toggleGate(tile),
      send: () => this.order(p),
    });
    return true;
  }

  private order(p = pick(this.world, this.ray(), true)): void {
    const u = this.world.units[0];
    if (!p || !u) return;
    const x = Math.floor(p.x);
    const y = Math.floor(p.z);
    if (!this.world.isLand(x, y)) return;
    const t = this.world.tile(x, y);
    const v = this.world.viaductAt(x, y);
    if (v) {
      // Pilíř patří k mostu, jinak rozhodne, jestli myš míří na mostovku, nebo pod ni.
      const { world } = this;
      const up = p.y > deckMiddle(v, x, y) - 0.35 || world.water.bed[world.cellAt(p.x, p.z)]! > world.ground(p.x, p.z) + 0.1;
      this.command({ type: 'move', unit: u.id, x, y, up });
      return;
    }
    if (hasWalk(this.world.structures[t]!)) {
      // Na bránu a horní most se dá vyjít, nebo pod nimi projít; rozhodne, kam míří myš.
      const s = this.world.structures[t]!;
      const up = (s.type !== 'gate' && s.type !== 'bridge') || !s.open || p.y > this.world.ground(p.x, p.z) + 0.3;
      this.command({ type: 'move', unit: u.id, x, y, up });
      return;
    }
    const resource = this.world.rocks[t]! > 0 || this.world.hasWood(t);
    this.command(resource ? { type: 'gather', unit: u.id, tile: t } : { type: 'move', unit: u.id, x, y });
  }

  private bindInput(): void {
    const c = this.canvas;
    const at = (e: PointerEvent): void => { this.shift = e.shiftKey; this.pointer = { x: e.clientX, y: e.clientY, inside: true }; };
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
      if (e.button !== 0) { this.camDrag = { button: e.button, x: e.clientX, y: e.clientY, moved: 0 }; return; }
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
        if (g && (!this.world.viaductAt(Math.floor(g.x), Math.floor(g.z)) || this.viaductUnder(g)) && this.toggleGate(this.world.tile(Math.floor(g.x), Math.floor(g.z)))) return;
        if (this.s.tool === 'unit') { this.order(); return; }
      }
      if (this.s.tool === 'culvert') {
        const g = this.target();
        if (!g) return;
        const tile = this.world.tile(Math.floor(g.x), Math.floor(g.z));
        this.command({ type: 'culvert', tile, on: !this.world.structures[tile]?.culvert });
        return;
      }
      if (this.s.tool === 'measure') { this.toggleGauge(); return; }
      if (SHAPERS.includes(this.s.tool) && this.s.tool !== 'hill' && this.s.tool !== 'terrace') { const g = this.target(); if (g) this.carve(g); return; }
      const p = this.target();
      if (!p) return;
      const v = Math.round(p.z) * (this.world.w + 1) + Math.round(p.x);
      this.drag = { from: p.clone(), last: p.clone(), level: this.world.levels[v]!, done: new Set(), onHouse: this.world.structures[this.world.tile(Math.floor(p.x), Math.floor(p.z))]?.type === 'house' };
    });
    c.addEventListener('pointermove', (e) => {
      if (this.walker) return;
      at(e);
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
      const d = this.drag;
      if (!d || e.button !== 0) return;
      this.hover(); // rychlé kliknutí mezi dvěma snímky se nesmí ztratit
      const p = this.target() ?? d.from;
      if (this.s.tool === 'terrace') this.carve(p);
      this.drag = null;
      if (this.s.tool === 'bridge' && this.s.spanKind !== null) this.command({ type: 'span', kind: this.s.spanKind, x0: Math.floor(d.from.x), y0: Math.floor(d.from.z), x1: Math.floor(p.x), y1: Math.floor(p.z), free: this.s.free, ...(this.s.spanEnd ? { end: this.s.spanEnd } : {}) });
      if (this.s.tool === 'wall') this.command({ type: 'build', structure: 'wall', tiles: this.wallTiles(d.from, p), free: this.s.free, spec: this.spec('wall') });
      if (this.layingRoad()) this.command({ type: 'road', tiles: this.wallTiles(d.from, p), road: this.s.road, quay: this.s.quay, quayLevel: this.s.quayLevel });
      if (this.s.tool === 'clutter') this.dropClutter(d.from, p);
      if (this.s.tool === 'level') this.command({ type: 'level', ...this.levelRect(d.from, p), level: this.s.level ?? d.level });
    });
    c.addEventListener('pointercancel', () => { this.drag = null; this.camDrag = null; });
    c.addEventListener('pointerleave', () => { this.pointer.inside = false; });
    c.addEventListener('wheel', (e) => { e.preventDefault(); if (!this.walker) this.rig.distance *= Math.exp(e.deltaY * 0.0011); }, { passive: false });
    for (const type of ['keydown', 'keyup'] as const) addEventListener(type, (e) => { this.shift = e.shiftKey; });
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || $<HTMLDialogElement>('dialog').open || (e.target as HTMLElement).matches?.('select, input:not([type="range"]):not([type="checkbox"])')) return;
      // Posuvník si nechá šipky a políčko mezerník, ostatní zkratky platí i po kliknutí do panelu.
      if ((e.target as HTMLElement).matches?.('input') && /^(Arrow|Home|End|Page|Space|Enter)/.test(e.code)) return;
      this.keys.add(e.code);
      if (this.walker && e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (this.walker) { this.walkKey(e); return; }
      if (e.code === 'KeyV') { this.setWalking(true); return; }
      // Y a Z jsou na české klávesnici prohozené, platí písmeno na klávese.
      const code = /^[yz]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code;
      const tool = TOOLS.find((t) => (code === `Digit${t.key}` || code === `Key${t.key}`));
      if (tool) this.setTool(tool.id);
      else if (e.code === 'Space') { e.preventDefault(); this.setSpeed(this.speed === 0 ? 1 : 0); } else if (e.code === 'KeyR') this.reset(); else if (e.code === 'KeyT') this.setArrows(!this.arrows.checked);
      else if (e.code === 'Escape') { this.drag = null; this.chosen = null; this.setTool('inspect'); } else if (e.code === 'Delete' && this.s.tool === 'inspect') this.removeChosen(); else if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        const by = e.code === 'BracketRight' ? 1 : -1;
        if (this.s.tool === 'hill') this.s.hill.radius = Math.min(MAX_RADIUS, Math.max(1, this.s.hill.radius + by));
        else this.s.brush = Math.min(7, Math.max(1, this.s.brush + by));
        this.refreshOptions();
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  // ------------------------------------------------ panely

  private buildUi(): void {
    for (const { name, tools } of TOOL_GROUPS) {
      const group = el('div', { role: 'group', ariaLabel: name }, el('h2', {}, name), ...tools.map((id) => {
        const t = toolInfo(id);
        const b = el('button', { title: `${t.name} (klávesa ${t.key})`, onclick: () => this.setTool(id) }, toolIcon(id), el('span', {}, t.name), el('kbd', {}, t.key));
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
    $('reset').onclick = () => this.reset();
    $<HTMLSelectElement>('map').onchange = (e) => {
      const m = this.maps().find((x) => x.id === (e.target as HTMLSelectElement).value);
      if (m) this.start(m);
      (e.target as HTMLElement).blur();
    };
    $('walk').onclick = () => { $('walk').blur(); this.setWalking(true); };
    $('files').onclick = () => void this.filesDialog();
    $('help').onclick = () => this.helpDialog();

    $('water').append(el('label', { title: 'Zapnout nebo vypnout šipky (T)' }, this.arrows, ' Šipky toku (klávesa T)'), el('dl', { id: 'ledger' }));
    for (const name of ['sky', 'water'] as const) {
      const d = $<HTMLDetailsElement>(name);
      d.open = this.panels[name];
      d.ontoggle = () => this.keepPanel(name, d.open);
    }
    const free = $<HTMLInputElement>('free');
    const showFree = (): void => { document.body.classList.toggle('free', this.s.free); };
    free.checked = this.s.free;
    free.onchange = () => { this.s.free = free.checked; showFree(); free.blur(); };
    showFree();
    $('hintClose').onclick = () => { $('hint').hidden = true; };
    $('about').onclick = () => { $('about').blur(); $('hint').hidden = !$('hint').hidden; };
    // Horní lišta se v úzkém okně zalomí a panely pod ní uhnou.
    new ResizeObserver(() => document.documentElement.style.setProperty('--top', `${$('top').offsetHeight + 18}px`)).observe($('top'));
    this.setTool('inspect');
    this.setSpeed(1);
  }

  private setArrows(on: boolean): void {
    this.arrows.checked = on;
    this.view.showArrows = on;
    try { localStorage.setItem(ARROWS_KEY, on ? '1' : '0'); } catch { /* bez úložiště volba platí do zavření stránky */ }
  }

  private setTool(id: ToolId): void {
    this.s.tool = id;
    this.drag = null;
    for (const b of $('tools').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tool === id));
    this.refreshOptions();
  }

  setSpeed(v: number): void {
    this.speed = v;
    for (const b of $('speed').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.speed === String(v)));
  }

  private reset(): void {
    this.replace(this.fresh(this.world.map), false, 'Mapa začíná znovu.');
  }

  private refreshOptions(): void {
    // Při startu se nástroj vybírá dřív, než je načtená mapa.
    if (!this.world) return;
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
  private fold(name: keyof Game['panels'], title: string, ...parts: HTMLElement[]): HTMLElement {
    const d = el('details', { open: this.panels[name], ontoggle: () => { if (d.open !== this.panels[name]) this.keepPanel(name, d.open); } }, el('summary', {}, title), ...parts);
    return d;
  }

  /** Ceny jako ikony surovin s počtem. */
  private price(list: [string, number][]): string { return list.map(([r, n]) => `${this.rules.resources[r]?.icon ?? r} ${n}`).join('  ') || 'nic'; }

  /** Rozbalené části panelů; pamatuje si je prohlížeč. */
  private keepPanel(name: keyof Game['panels'], open: boolean): void {
    this.panels[name] = open;
    try { localStorage.setItem(PANELS_KEY, JSON.stringify(this.panels)); } catch { /* bez úložiště platí do zavření stránky */ }
  }

  private fillOptions(box: HTMLElement): void {
    const { s } = this;
    const { rules } = this.world;
    const t = toolInfo(s.tool);
    const again = (): void => this.refreshOptions();
    const kind = s.road === null ? null : rules.roads[s.road]!;
    const hint = s.tool === 'road' ? (kind === null ? 'Táhni přes cestu nebo dlažbu a zmizí.' : kind.half === null ? 'Maluj štětcem. Dlažba vyplní celý čtverec a dojde až ke zdem domů.' : t.hint)
      : s.tool === 'bridge' ? (s.bridgeTower ? 'Klikni na kterýkoli dílek hotového mostu. Dalším kliknutím bránu ve věži zavřeš nebo otevřeš.' : s.spanKind === null ? 'Klikni na příkop nebo mezi ochoz a věž. Dalším kliknutím most zvedneš nebo spustíš.' : 'Táhni z jednoho břehu na druhý.')
        : s.tool === 'house' && this.repainting() ? 'Klikni na stojící domy nebo přes ně táhni. Změní se jen vzhled, podlaží nepřibude.' : t.hint;
    box.replaceChildren(el('h2', {}, toolIcon(t.id), t.name, el('kbd', { title: 'Klávesa nástroje' }, t.key)), ...(s.tool === 'inspect' && this.chosen ? [] : [el('p', {}, hint)]), tip(t.more ?? ''));
    if (s.tool === 'road') {
      const list = Object.entries(rules.roads);
      const set = (v: string): void => { s.road = v; again(); };
      const short = (n: string): string => { const v = n.replace(/^Náměstí: /, ''); return v[0]!.toUpperCase() + v.slice(1); };
      box.append(
        chips<string | null>('Cesty', s.road, list.filter(([, r]) => r.half !== null).map(([id, r]) => [id, short(r.name), r.color] as const), (v) => set(v!)),
        chips<string | null>('Náměstí a ulice', s.road, list.filter(([, r]) => r.half === null).map(([id, r]) => [id, short(r.name), r.color] as const), (v) => set(v!)),
        segments<string | null>('', s.road, [[null, 'Odstranit cestu']], (v) => { s.road = v; again(); }),
        ...(kind?.quay ? [segments<QuayWish>('U vody', s.quay, [['auto', 'nábřeží'], ['on', 'i na suchu'], ['off', 'podle terénu']], (v) => { s.quay = v; again(); }),
          ...(s.quay === 'off' ? [] : [auto('Výška nábřeží', 'podle břehu', s.quayLevel, 1, signed, MIN_LEVEL, MAX_LEVEL, (v) => { s.quayLevel = v; }), tip('Dlažba u vody se srovná a k vodě spadne kolmou zdí, prkna dřevěnou na kůlech. Kamenné věci na prkna nepatří. Od hotového nábřeží jde dláždit i dál do vody. Na šikmém břehu se rohy samy doplní do rovného kraje.')])] : []),
        tip('Dveře domů se obracejí k cestě a nejraději k náměstí. Velký městský dům s kamenným přízemím tam dostane podloubí.'));
    }
    if (s.tool === 'erase') box.append(segments('Mazat', s.eraseClutter, [[false, 'všechno'], [true, 'jen vybavení']], (v) => { s.eraseClutter = v; again(); }));
    if (s.tool === 'erase' && !s.eraseClutter) box.append(segments('Domy bourat', s.eraseWhole, [[false, 'po částech'], [true, 'celé']], (v) => { s.eraseWhole = v; again(); }));
    if (t.brush && !this.layingRoad()) box.append(range((v) => `Štětec: ${v === 1 ? '1 čtverec' : `šířka ${v}`}`, s.brush, 1, 7, 1, (v) => { s.brush = v; }, '[ ]'));
    if (kind?.look === 'mosaic' && s.tool === 'road') box.append(...this.mosaicOptions());
    if (s.tool === 'raise' || s.tool === 'lower') box.append(range((v) => `O kolik: ${levelsText(v)}`, s.step, 1, 5, 1, (v) => { s.step = v; }));
    if (s.tool === 'inspect') this.inspectOptions(box);
    if (SHAPERS.includes(s.tool)) this.shapeOptions(box);
    if (s.tool === 'clutter') this.clutterOptions(box);
    if (s.tool === 'measure') {
      const n = this.gauges.length;
      box.append(tip('Výšky i hloubky jsou v úrovních terénu, 0 je těsně nad mořem.'),
        el('button', { disabled: n === 0, onclick: () => { this.gauges.forEach((g) => g.box.remove()); this.gauges = []; again(); } }, n === 0 ? 'Žádný vodočet zatím nestojí' : `Sebrat všechny vodočty (${n})`));
    }
    if (s.tool === 'level') box.append(auto('Úroveň', 'podle místa, kde začneš táhnout', s.level, 1, signed, MIN_LEVEL, MAX_LEVEL, (v) => { s.level = v; }));
    if (s.tool === 'tree') box.append(
      ...this.speciesPicker(check('Lesní tvar: holý kmen, malá koruna', s.treeForest, (v) => { s.treeForest = v; })),
      range((v) => `Velikost: ${['náhodná', 'nejmenší', 'menší', 'větší', 'největší'][v]!}`, s.treeSize === null ? 0 : s.treeSize + 1, 0, 4, 1, (v) => { s.treeSize = v === 0 ? null : v - 1; }),
      segments<ToolSettings['treeState']>('Stav', s.treeState, [['alive', 'živá'], ['dead', 'suchá'], ['stump', 'pařez']], (v) => { s.treeState = v; }),
      this.fold('more', 'Další možnosti',
        range((v) => `Některé menší: ${v === 0 ? 'ne' : `až o ${v} %`}`, Math.round(s.treeShrink * 100), 0, 60, 5, (v) => { s.treeShrink = v / 100; }),
        check('Sázet i do vody', s.treeWater, (v) => { s.treeWater = v; })),
    );
    if (s.tool === 'soil') {
      const soils = Object.entries(rules.soils);
      if (!rules.soils[s.soil]) s.soil = soils[0]![0];
      const r = rules.soils[s.soil]!;
      box.append(
        chips('Druh', s.soil, soils.map(([id, o]) => [id, o.name.replace(' (nepropustný)', ''), o.color ?? '#86a251'] as const), (v) => { s.soil = v; again(); }),
        el('p', {}, r.soak === 0 ? 'Nepropustný: voda po něm jen stéká.' : `Vsákne ${num((r.soak * 60) / LEVEL_H, 2)} úrovně za minutu, pojme ${num(r.capacity / LEVEL_H, 2)}.`),
        ...(this.world.climate.soaking ? [] : [el('p', { className: 'warn' }, 'Vsakování je teď vypnuté, zapneš ho v panelu Počasí.')]),
        el('button', { onclick: () => this.soilDialog() }, 'Upravit druhy povrchu…'));
    }
    if (s.tool === 'source') box.append(range((v) => `Vydatnost: ${num(v)} za sekundu`, s.rate, 0.1, 3, 0.1, (v) => { s.rate = v; }));
    if (s.tool === 'erase') box.append(el('p', {}, s.eraseClutter ? 'Klik smaže jednu lavičku, plot, člun nebo pole, tažením i víc. Stavby, stromy a dlažba zůstanou.' : s.eraseWhole ? 'Jeden klik zbourá celý dům.' : s.brush > 1 ? 'Širší štětec strhává z domů jen horní patra.' : 'Klik na horní patro nebo střechu strhne podlaží, klik na zeď níž vyřízne lodžii.'));
    if (s.tool === 'door') box.append(
      segments<ToolSettings['doorKind']>('Co na zeď přijde', s.doorKind, [['dvere', 'Dveře'], ['dvirka', 'Malá dvířka'], ['vrata', 'Vrata'], ['zadne', 'Zazdít'], [null, 'Vrátit podle domu']], (v) => { s.doorKind = v; again(); }, 2),
      ...(s.doorKind === 'zadne' ? [el('p', {}, 'Na téhle zdi dveře nikdy nevzniknou, ani samy.')] : s.doorKind === null ? [el('p', {}, 'Zruší tvou volbu a dům si o dveřích zase rozhodne sám.')] : []),
      tip('Klikni přímo na zeď v tom podlaží, kde mají dveře být. V patře k nim přibude balkon, u vrat trám s kladkou.'),
      tip('Uzavřené nádvoří hradu dostane průjezd samo. Když na zeď hradu dáš vrata, povede průjezd právě tudy.'));
    if (s.tool === 'loggia') box.append(
      select<CutLook | null>('Tvar', s.cutLook, [[null, 'podle zástavby domu'], ...(Object.entries(CUT_LOOKS) as [CutLook, string][])], (v) => { s.cutLook = v; }),
      check('Doplňky vybrat podle domu', s.cutExtras === null, (v) => { s.cutExtras = v ? null : []; again(); }),
      ...(s.cutExtras === null ? [] : [el('fieldset', {}, el('legend', {}, 'Doplňky'), ...(Object.entries(CUT_EXTRAS) as [CutExtra, string][]).map(([id, name]) => check(name, s.cutExtras!.includes(id), (on) => { s.cutExtras = on ? [...s.cutExtras!, id] : s.cutExtras!.filter((e) => e !== id); })))]),
      tip('Oblouky a kružby jsou ze zdiva, trámy se vzpěrami ze dřeva. Sloupky a mříž umí obojí. Balkon a truhlíky dostane jen patro, přízemí se otevře až na ulici.'),
      tip('Podpěry sílí podle toho, kolik pater nesou. Vyříznout jde od kraje dovnitř a několik bloků vedle sebe se spojí.'),
    );
    if (s.tool === 'house') this.houseOptions(box);
    if (s.tool === 'bridge') this.bridgeOptions(box);
    if (s.tool === 'tower' || s.tool === 'wall' || s.tool === 'gate') this.fortOptions(box, s.tool);
  }

  private bridgeOptions(box: HTMLElement): void {
    const { s } = this;
    const { spans } = this.world.rules;
    if (s.spanKind !== null && !spans[s.spanKind]) s.spanKind = Object.keys(spans)[0]!;
    box.append(select<string | null>('Druh', s.bridgeTower ? TOWER : s.spanKind, [...Object.entries(spans).map(([id, r]): [string, string] => [id, r.name]), [null, 'Padací most, 1 dílek'], [TOWER, 'Mostní věž s bránou']], (v) => { s.bridgeTower = v === TOWER; if (!s.bridgeTower) s.spanKind = v; this.refreshOptions(); }));
    const kind = s.spanKind === null ? null : spans[s.spanKind]!;
    if (s.bridgeTower) {
      box.append(
        segments('Výška', s.bridgeTowerHigh, TOWER_HEIGHTS.map((n, i): [number, string] => [i, n]), (v) => { s.bridgeTowerHigh = v; this.refreshOptions(); }),
        roof('podle mostu', s.bridgeTowerRoof, (v) => { s.bridgeTowerRoof = v; }),
        tip('Podoba věže se řídí mostem a pilíř pod ní se sám zesílí.'),
        ...Object.values(spans).map((r) => costLine(`${r.name}: ${this.price(bridgeTowerCost(r, s.bridgeTowerHigh))}`)),
      );
      return;
    }
    if (!kind) {
      box.append(
        segments('Výška', s.bridgeSize, [[0, 'na zemi'], [1, 'na ochozu']], (v) => { s.bridgeSize = v; }),
        segments<number | null>('Natočení', s.bridgeDir, [[null, 'samo'], [1, 'S–J'], [0, 'V–Z']], (v) => { s.bridgeDir = v; }),
        costLine(`Cena: ${this.price(costOf(this.world.rules, 'bridge', this.world.completeSpec('bridge', 0, 0, { dir: 0 })))}`),
      );
      return;
    }
    const stone = kind.material === 'stone';
    box.append(
      segments<ToolSettings['spanEnd']>('Kde most skončí', s.spanEnd, [[null, 'na břehu'], ['molo', 'molem'], ['stavba', 'rozestavěný']], (v) => { s.spanEnd = v; this.refreshOptions(); }),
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
      const spec = { kind: s[own], ...this.gateShape(tool), size: tool === 'tower' ? s.towerSize : s.gateSize, dir: 0, walkway: tool === 'gate' && s.gateSize >= WATER_GATE && s.gateWalkway };
      info.textContent = `Pevnost ${strengthOf(walls[s[own]]!, tool, spec)}. Cena: ${this.price(costOf(this.world.rules, tool, spec))}`;
    };
    const numbered = (names: readonly string[]): [number, string][] => names.map((n, i) => [i, n]);
    if (tool === 'gate') box.append(
      select('Velikost', s.gateSize, numbered(GATES), (v) => { s.gateSize = v; this.refreshOptions(); }),
      ...(s.gateSize >= WATER_GATE ? [check('Dřevěná lávka na vratech', s.gateWalkway, (v) => { s.gateWalkway = v; describe(); })] : []));
    if (tool === 'tower') box.append(segments('Velikost', s.towerSize, numbered(TOWERS), (v) => { s.towerSize = v; describe(); }));
    if (fort) {
      const wall = walls[s.wallKind]!.name.toLowerCase();
      box.append(check(tool === 'gate' ? 'Převzít tvar i materiál z hradby' : 'Převzít materiál z hradby', s.fortAuto, (v) => {
        s.fortAuto = v;
        if (!v) { s.fortKind = s.wallKind; s.gateThick = s.thick; s.gateHigh = s.high === BATTLEMENT ? 0 : s.high; }
        this.refreshOptions();
      }), ...(taken ? [el('p', {}, tool === 'gate' ? `Převezme materiál, tloušťku, výšku i natočení. Mimo hradbu bude jako v nástroji Hradba: ${wall}, ${THICKNESS[s.thick]}, ${HEIGHTS[s.high === BATTLEMENT ? 0 : s.high]}.` : `Mimo hradbu bude jako v nástroji Hradba: ${wall}.`)] : []));
    }
    if (!taken) box.append(chips('Materiál', s[own], Object.entries(walls).map(([id, r]) => [id, r.name, r.color] as const), (v) => { s[own] = v; this.refreshOptions(); }));
    if (tool === 'tower') {
      if (s.fortAuto || walls[s.fortKind]!.style !== 'wood') box.append(segments('Tvar', s.towerRound, [[true, 'kulatá'], [false, 'hranatá']], (v) => { s.towerRound = v; }));
      box.append(
        ...(s.fortAuto ? [tip('Dřevěná věž je vždycky hranatá.')] : []),
        roof('podle materiálu', s.towerRoof, (v) => { s.towerRoof = v; }),
        this.fold('more', 'Další možnosti',
          select('Vchod u paty', s.towerDoor, [[DOOR_AUTO, 'sám podle okolí'], [1, 'jih'], [0, 'východ'], [3, 'sever'], [2, 'západ'], [DOOR_NONE, 'žádný']], (v) => { s.towerDoor = v; }),
          check('Postavit rovnou jako trosky', s.ruined, (v) => { s.ruined = v; })));
    } else if (!taken) {
      const [thick, high] = tool === 'gate' ? (['gateThick', 'gateHigh'] as const) : (['thick', 'high'] as const);
      box.append(
        segments('Tloušťka', s[thick], numbered(THICKNESS), (v) => { s[thick] = v; describe(); }),
        segments('Výška', s[high], (tool === 'gate' ? [0, 1] : [BATTLEMENT, 0, 1]).map((i): [number, string] => [i, i === BATTLEMENT ? HEIGHTS[i]! : `${HEIGHTS[i]}, ${num(walls[s[own]]!.heights[i]!)} úr.`]), (v) => { s[high] = v; describe(); }));
    }
    if (tool === 'gate') box.append(
      ...(taken ? [] : [segments<number | null>('Průchod', s.gateDir, [[null, 'sám'], [0, 'S–J'], [1, 'V–Z']], (v) => { s.gateDir = v; })]),
      ...(canRoof('gate', s.gateSize) ? [roof('podle materiálu', s.gateRoof, (v) => { s.gateRoof = v; })] : []));
    describe();
    box.append(info, el('button', { onclick: () => this.wallDialog() }, 'Upravit druhy hradeb…'));
  }

  private shapeOptions(box: HTMLElement): void {
    const { hill, gully, moat, terrace, tool } = this.s;
    if (tool === 'hill') {
      const steep = el('p');
      const describe = (): void => { const run = hill.radius * (1 - hill.flat); const k = hill.height / run; steep.textContent = `Svah stoupá průměrně o ${num(k)} úrovně na čtverec${k > MAX_WALK_STEP ? ', dělník ho nevyjde.' : '.'}`; };
      describe();
      box.append(
        segments('', hill.valley, [[false, 'Kopec'], [true, 'Údolí']], (v) => { hill.valley = v; this.refreshOptions(); }),
        range((v) => `Poloměr: ${v} čtv.`, hill.radius, 1, MAX_RADIUS, 1, (v) => { hill.radius = v; describe(); }, '[ ]'),
        range((v) => `${hill.valley ? 'Hloubka' : 'Výška'}: ${levelsText(v)}`, hill.height, 1, 15, 1, (v) => { hill.height = v; describe(); }),
        range((v) => (v === 0 ? `Rovné ${hill.valley ? 'dno' : 'temeno'}: žádné` : `Rovné ${hill.valley ? 'dno' : 'temeno'}: ${v} % poloměru`), Math.round(hill.flat * 100), 0, 90, 10, (v) => { hill.flat = v / 100; describe(); }),
        segments<MoundForm>('Tvar svahů', hill.form, [['cone', 'kužel'], ['dome', 'oblý'], ['peak', 'špičatý']], (v) => { hill.form = v; }),
        steep,
      );
    }
    if (tool === 'gully') box.append(
      range((v) => `Hloubka: ${levelsText(v)}`, gully.depth, 1, 5, 1, (v) => { gully.depth = v; }),
      segments('Šířka', gully.width, [[1, 'úzké'], [2, 'střední'], [3, 'široké']], (v) => { gully.width = v; }),
      range((v) => (v === 0 ? 'Klikatost: žádná' : `Klikatost: ${v} %`), Math.round(gully.wild * 100), 0, 100, 10, (v) => { gully.wild = v / 100; }),
      range((v) => (v === 0 ? 'Přítoky: žádné' : `Přítoky: až ${v}`), gully.branches, 0, 5, 1, (v) => { gully.branches = v; }),
      check('Na začátku nechat pramen', gully.spring, (v) => { gully.spring = v; }),
      el('button', { type: 'button', title: 'Náhled na stejném místě povede jinudy', onclick: () => { gully.seed++; } }, '🎲 Jiná varianta'),
    );
    if (tool === 'moat') {
      const soils = Object.entries(this.world.rules.soils);
      if (moat.lining !== null && !this.world.rules.soils[moat.lining]) moat.lining = sealingSoil(this.world.rules);
      box.append(
        range((v) => `Hloubka: ${levelsText(v)}`, moat.depth, 1, 8, 1, (v) => { moat.depth = v; }),
        range((v) => (v === 0 ? 'Rovné dno: zářez do V' : `Rovné dno: ${v} čtv.`), moat.width, 0, 4, 1, (v) => { moat.width = v; }),
        range((v) => (v === 0 ? 'Odstup od hradby: žádný, kolmá stěna' : `Odstup od hradby: ${v} čtv.`), moat.gap, 0, 3, 1, (v) => { moat.gap = v; }),
        segments<MoatSide>('Strana hradby', moat.side, [['outer', 'vnější'], ['inner', 'vnitřní'], ['both', 'obě']], (v) => { moat.side = v; }),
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
        segments('Kde', trim.whole, [[true, 'celá hradba'], [false, 'rovný úsek']], (v) => { trim.whole = v; }),
        segments<Trim['side']>('Která strana', trim.side, [['low', 'kde je svah'], ['click', 'pod myší']], (v) => { trim.side = v; }),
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
        segments<Terraces['axis']>('Směr stupňů', terrace.axis, [['auto', 'po svahu'], ['x', 'V–Z'], ['y', 'S–J']], (v) => { terrace.axis = v; }),
        segments<Terraces['walls']>('Hradba', terrace.walls, [['need', 'kde je schod'], ['all', 'dokola'], ['none', 'žádná']], (v) => { terrace.walls = v; this.refreshOptions(); }),
      );
      if (terrace.walls !== 'none') box.append(
        segments('Výška hradby', this.s.terraceHigh, [[BATTLEMENT, 'jen cimbuří'], [0, 'nízká'], [1, 'vysoká']], (v) => { this.s.terraceHigh = v; price(); }),
        check('Uprostřed nechat průchod', terrace.ramp, (v) => { terrace.ramp = v; }),
        el('p', {}, `Hradba: ${kind.name.toLowerCase()}, ${THICKNESS[this.s.thick]}.`),
        el('button', { type: 'button', onclick: () => this.setTool('wall') }, 'Změnit materiál a tloušťku…'),
        tip('Průchod vznikne jen u schodu do dvou úrovní, vyšší by dělník nevyšel.'),
        cost,
      );
    }
  }

  private clutterOptions(box: HTMLElement): void {
    const { s } = this;
    const { items, crops, groups } = this.world.rules.clutter;
    box.append(segments<ToolSettings['clutterMode']>('', s.clutterMode, [['one', 'Po kusu'], ['area', 'Náhodně'], ['clear', 'Vyklidit']], (v) => { s.clutterMode = v; this.refreshOptions(); }));
    if (s.clutterMode === 'clear') { box.append(el('p', {}, 'Táhni přes oblast. Zmizí z ní drobnosti, ploty i pole, stavby a stromy zůstanou.')); return; }
    if (s.clutterMode === 'one') {
      const crop = s.clutterKind.startsWith(CROP) ? crops[s.clutterKind.slice(CROP.length)] : undefined;
      const rule = items[s.clutterKind];
      const how = crop ? 'Táhni přes oblast a zaseje se. Vzhled se mění s ročním obdobím.' : rule!.place === 'edge' ? (isWicket(rule!) ? 'Klikni na hranu čtverce, třeba do hotového plotu. Brankou se projde.' : 'Klikni na hranu čtverce, nebo táhni a plot povede po mřížce. Shift drží rovný směr. Dělník ho přeleze, ale radši jde brankou.')
        : rule!.rampart ? 'Klikni na ochoz hradby, na bránu nebo na věž bez střechy, u tenké zdi není kde stát. Tažením po hradbě přibudou další. Po celých hradbách je rozestaví režim Náhodně.' : rule!.edge !== undefined ? `${rule!.cut === 'gap' ? 'Klikni do mezery mezi dvěma nábřežími, široké nejvýš tři čtverce.' : rule!.cut ? 'Klikni na dlažbu u rovné hrany nábřeží, schodiště se do ní zařízne.' : 'Klikni na dlažbu u hrany nábřeží nebo na kraj mola.'}${rule!.fills ? ' V mezeře v nábřeží se místo něj postaví schodiště přes celou její šířku.' : ''} Dolů dosáhne samo až pod hladinu. Pod hranou nesmí být uvázaná loď.` : rule!.place === 'side' ? 'Postaví se zády k té straně čtverce, ke které je myš nejblíž. Dalším klikem ji přestavíš k další straně.' : rule!.water && rule!.joins ? 'Patří na vodu. Táhni přes víc čtverců a mola na sebe naváží; na břeh povede lávka.' : rule!.water ? 'Patří na vodu hlubokou aspoň 12 cm. Dalším klikem ji otočíš o čtvrt kruhu.' : rule!.joins && rule!.group === 'tabor' ? (s.clutterKind === 'stan_arab' ? 'Klikej nebo táhni: stany vedle sebe se spojí do jednoho velkého a čtyři do čtverce udělají kulatou jurtu.' : 'Klikej nebo táhni přes víc čtverců: stany vedle sebe se spojí do jednoho velkého.') : rule!.joins ? 'Klikej nebo táhni přes víc čtverců: stejné nádrže vedle sebe se spojí do jedné. Ve větší je uprostřed i větší kašna.' : 'Stojí uprostřed čtverce. Dalším klikem ji otočíš o čtvrt kruhu.';
      box.append(
        el('div', { className: 'chosen' }, el('img', { src: picture(this.world.rules, s.clutterKind, this.world.climate.season), alt: '' }), el('strong', {}, crop?.name ?? rule!.name)), badges(this.world.rules, (crop ?? rule!).tags),
        el('button', { type: 'button', onclick: () => this.openCatalog() }, 'Vybrat jinou věc z katalogu…'), el('p', {}, how),
        ...(rule?.place === 'center' && !rule.joins ? [segments('Natočení', s.clutterTurn, [[0, '0°'], [1, '90°'], [2, '180°'], [3, '270°']], (v) => { s.clutterTurn = v; })] : []));
      return;
    }
    box.append(
      el('p', {}, 'Táhni přes oblast. Kolem vesnických a městských domů vzniknou zahrady s ploty, ke zdem přijdou lavičky a sudy, na náměstí kašna a stánky, do volného terénu pole.'),
      select<Land | null>('Kraj', s.clutterLand, [[null, 'podle domů v okolí'], ['evropa', 'Evropa'], ['poust', 'Poušť a oáza']], (v) => { s.clutterLand = v; }),
      range((v) => `Hustota: ${Math.round(v * 100)} %`, s.clutterDensity, 0.1, 1, 0.1, (v) => { s.clutterDensity = v; }),
      el('fieldset', {}, el('legend', {}, 'Co přidat'), ...[...Object.entries(groups).filter(([id]) => Object.values(items).some((r) => r.group === id && (r.find || r.rampart))), [FIELDS, 'Pole a záhony'] as const].map(([id, name]) => check(name, s.clutterGroups.includes(id), (on) => { s.clutterGroups = on ? [...s.clutterGroups, id] : s.clutterGroups.filter((g) => g !== id); }))),
      el('button', { type: 'button', onclick: () => this.openCatalog() }, 'Prohlédnout katalog…'),
    );
  }

  private openCatalog(): void {
    const { s } = this;
    clutterCatalog($<HTMLDialogElement>('dialog'), {
      rules: this.world.rules, season: this.world.climate.season, tags: s.clutterTags, selected: s.clutterKind,
      pick: (id) => { s.clutterKind = id; s.clutterMode = 'one'; this.refreshOptions(); },
      filter: (tags) => { s.clutterTags = tags; },
    });
  }

  /** Mění nástroj Dům jen vzhled? Zástavba bez omítek a nároží nemá co měnit. */
  private repainting(): boolean {
    const style = this.world.rules.houses.styles[this.s.houseStyle];
    return this.s.housePaint && !!style && (style.plaster || style.rank === 'castle');
  }

  private houseOptions(box: HTMLElement): void {
    const { s } = this;
    const { styles, materials } = this.world.rules.houses;
    if (!styles[s.houseStyle]) s.houseStyle = Object.keys(styles)[0]!;
    if (!materials[s.houseMaterial]) s.houseMaterial = Object.keys(materials)[0]!;
    const style = styles[s.houseStyle]!;
    const { crafts } = this.world.rules.houses;
    if (s.houseCraft !== null && s.houseCraft !== NO_CRAFT && crafts[s.houseCraft]?.rank !== style.rank) s.houseCraft = null;
    const craft = s.houseCraft === null ? null : crafts[s.houseCraft];
    const material = materials[s.houseMaterial]!;
    const paints = style.plaster || style.rank === 'castle';
    const paint = this.repainting();
    const choice = (label: string, value: boolean | null, set: (v: boolean | null) => void): HTMLElement => segments<boolean | null>(label, value, [[null, 'podle domu'], [true, 'ano'], [false, 'ne']], set);
    const names = (list: [string, { name: string }][]): [string, string][] => list.map(([id, r]) => [id, r.name]);
    const above = Object.entries(materials).filter(([id, r]) => id !== s.houseMaterial && r.weight <= material.weight).map(([, r]) => r.name.toLowerCase());
    const size = style.row ? `Domy se dotýkají, každý má 1 až ${style.tiles} čtverců${style.bends ? ' a může se zalomit' : ' v řadě'}.${style.leans ? ' K rovné hradbě se přilepí.' : ''}` : `Sousední čtverce se spojí v jeden dům, nejvýš ${style.tiles}.`;
    const { plasters } = this.world.rules.houses;
    box.append(
      ...(paints ? [segments('', paint, [[false, 'Stavět'], [true, 'Změnit vzhled']], (v) => { s.housePaint = v; this.refreshOptions(); })] : []),
      select('Zástavba', s.houseStyle, names(Object.entries(styles)), (v) => { s.houseStyle = v; this.refreshOptions(); }),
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
      ...(style.rank === 'town' || style.rank === 'village' ? [
        select(style.rank === 'town' ? 'Vývěsní štít a řemeslo' : 'Řemeslo', s.houseCraft ?? '', [['', 'podle domu a okolí'], ...names(Object.entries(crafts).filter(([, r]) => r.rank === style.rank)), [NO_CRAFT, 'žádné']], (v) => { s.houseCraft = v || null; this.refreshOptions(); }),
        tip(craft ? `Samo vznikne: ${craftText(this.world.rules, craft)}. Pozná se podle toho: ${craft.look}.` : s.houseCraft === null ? `${style.rank === 'town' ? 'Dům u vody dostane molo a vchod z vody. ' : ''}Řemeslo vznikne samo, když mu dům a okolí odpovídá.` : ''),
        el('button', { onclick: () => this.craftDialog() }, 'Přehled řemesel…'),
      ] : []),
      ...(!paint && material.style === 'wood' && (style.rank === 'town' || style.rank === 'village') ? [tip(style.rank === 'town' ? 'Přízemní dřevěná stavba je ve městě kůlna: má vrata, žádná okna a opře se o hradbu nebo o dům.' : 'Přízemní dřevěný dům přilepený k hradbě nebo ke zděnému domu se změní v kůlnu.')] : []),
    );
    const extra = [
      ...(style.rank === 'town' || style.rank === 'castle' ? [choice('Nárožní kameny', s.houseQuoins, (v) => { s.houseQuoins = v; }), choice('Okna přes dvě patra', s.houseTall, (v) => { s.houseTall = v; }),
        tip('Vysoká okna potřebují zděný dům aspoň o třech podlažích. Sám si je pořídí jen velký palác, který je všude stejně vysoký.')] : []),
      ...(paint ? [] : [check('Postavit rovnou jako trosky', s.ruined, (v) => { s.ruined = v; })]),
    ];
    if (extra.length > 0) box.append(this.fold('more', 'Další možnosti', ...extra));
    if (!paint) box.append(costLine(`Cena podlaží na čtverec: ${this.price(floorCost(this.world.rules, s.houseMaterial))}`));
  }

  /** Vzorky omítek; klepnutím se barva vybere. */
  private swatches(): HTMLElement {
    const { s } = this;
    return el('div', { className: 'swatches' }, ...Object.entries(this.world.rules.houses.plasters).map(([id, p]) => {
      const b = el('button', { type: 'button', title: p.name, onclick: () => { s.housePlaster = s.housePlaster === id ? null : id; this.refreshOptions(); } });
      b.style.background = p.color;
      b.setAttribute('aria-label', p.name);
      b.setAttribute('aria-pressed', String(s.housePlaster === id));
      return b;
    }));
  }

  private fillMaps(): void {
    const e = $<HTMLSelectElement>('map');
    const group = (label: string, maps: MapFile[]): HTMLElement => {
      const g = el('optgroup', { label });
      g.append(...maps.map((m) => el('option', { value: m.id }, m.name)));
      return g;
    };
    e.replaceChildren(group('Zkušební mapy', this.builtIn));
    if (this.custom.length > 0) e.append(group('Vlastní mapy', this.custom));
    e.value = this.world.map.id;
  }

  /** Skupiny rostlin, zaškrtávací seznam druhů a lesní tvar. Výběr drží i při přepnutí skupiny, takže jde míchat všechno. */
  private speciesPicker(forest: HTMLElement): HTMLElement[] {
    const { s } = this;
    const rules = this.rules.trees;
    const kinds = [['broadleaf', 'Listnaté'], ['conifer', 'Jehličnaté'], ['shrub', 'Křoviny'], ['reed', 'Rákosiny'], ['palm', 'Palmy'], ['cactus', 'Kaktusy']] as const;
    const of = (kind: string): string[] => Object.keys(rules).filter((id) => rules[id]!.kind === kind);
    const tabs = kinds.map(([kind, label]) => el('button', { type: 'button', onclick: () => { s.treeKind = kind; list(); sync(); } }, label));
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
        tabs[i]!.textContent = n > 0 ? `${label} (${n})` : label;
        tabs[i]!.setAttribute('aria-pressed', String(s.treeKind === kind));
      });
      const names = s.species.map((id) => rules[id]!.name.toLowerCase());
      sum.textContent = names.length === 0 ? 'Nic není zaškrtnuté.' : `Sází se: ${names.join(', ')}.`;
      forest.querySelector('input')!.disabled = !s.species.some((id) => hasForestShape(rules[id]));
    };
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
    return [el('div', { className: 'kinds' }, ...tabs), box, sum, forest];
  }

  /** Panel počasí podle světa; volá se i po načtení hry nebo mapy. */
  private refreshWeather(): void {
    const { climate } = this.world;
    const set = (change: Partial<World['climate']>): void => { this.command({ type: 'climate', change }); this.refreshOptions(); };
    const { rain } = this.rules.weather;
    const near = rain.reduce((b, r, i) => (Math.abs(r.rate - climate.rain) < Math.abs(rain[b]!.rate - climate.rain) ? i : b), 0);
    const sel = el('select', { onchange: () => { set({ rain: rain[sel.selectedIndex]!.rate }); sel.blur(); } }, ...rain.map((r) => el('option', {}, r.name)));
    sel.selectedIndex = near;
    const { seasons } = this.rules.weather;
    const time = el('select', { onchange: () => {
      const season = SEASONS[time.selectedIndex]!;
      set({ season, temperature: seasons[season].temperature });
      this.refreshWeather();
    } }, ...SEASONS.map((id) => el('option', {}, seasons[id].name)));
    time.selectedIndex = SEASONS.indexOf(climate.season);
    const label = el('span');
    const note = el('small');
    const describe = (): void => {
      const c = this.world.climate;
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
    const hour = el('input', { type: 'range', min: '0', max: '23.75', step: '0.25', oninput: () => { this.command({ type: 'climate', change: { time: Number(hour.value) } }); this.showTime(); } });
    this.clock = { text: el('span'), hour };
    this.showTime();
    const flow = el('input', { type: 'checkbox', checked: climate.flows, onchange: () => { this.command({ type: 'climate', change: { flows: flow.checked } }); flow.blur(); } });
    $('weather').replaceChildren(el('label', {}, this.clock.text, hour), el('label', { className: 'check' }, flow, ` Čas plyne (den trvá ${num(this.rules.weather.dayLength / 60)} min)`), el('div', { className: 'pair' }, el('label', {}, 'Období', time), el('label', {}, 'Srážky', sel)), el('label', {}, label, temp), el('div', { className: 'pair' }, check('Odpařování', 'evaporation'), check('Vsakování', 'soaking')), note);
  }

  private showTime(): void {
    if (!this.clock) return;
    const { climate, rules } = this.world;
    const { night, low } = skyAt(rules.weather, climate);
    const part = low > 0.45 ? (climate.time < 12 ? 'svítá' : 'stmívá se') : night ? 'noc' : 'den';
    this.clock.text.textContent = `Čas: ${clock(climate.time)}, ${part}`;
    $('skyNow').textContent = `${clock(climate.time)}, ${climate.temperature} °C`;
    if (document.activeElement !== this.clock.hour) this.clock.hour.value = String(climate.time);
  }

  private refreshHint(): void { $('hintText').textContent = this.world.map.description || this.world.map.name; $('hint').hidden = false; }

  private refreshStats(): void {
    const { world } = this;
    if (world.climate.flows) this.showTime();
    $('stock').replaceChildren(...Object.entries(this.rules.resources).map(([id, r]) => el('span', { title: r.name }, `${r.icon} ${Math.floor(world.stock[id] ?? 0)}`)));
    const w = world.water;
    const f = (v: number): string => v.toLocaleString('cs-CZ', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const err = Math.abs(w.balanceError());
    const calm = 1 - w.awakeBlocks / w.asleep.length;
    $('waterNow').textContent = f(w.volume());
    $('waterNow').title = 'Voda na povrchu';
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

  private soilDialog(): void {
    soilEditor($<HTMLDialogElement>('dialog'), {
      soils: structuredClone(this.world.rules.soils),
      defaults: this.rules.soils,
      selected: this.s.soil,
      used: (id) => { const k = this.world.soilIds.indexOf(id); return k < 0 ? 0 : this.world.soils.reduce((n, s) => n + (s === k ? 1 : 0), 0); },
      change: (soils) => {
        this.command({ type: 'soilRules', soils });
        this.mySoils = structuredClone(soils);
        try { localStorage.setItem(SOILS_KEY, JSON.stringify(soils)); } catch { this.toast('Povrchy se nepodařilo uložit do prohlížeče.'); }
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
        this.myWalls = structuredClone(walls);
        try { localStorage.setItem(WALLS_KEY, JSON.stringify(walls)); } catch { this.toast('Druhy hradeb se nepodařilo uložit do prohlížeče.'); }
      },
      select: (id) => { this.s[this.kindKey()] = id; },
      download: (walls) => download('walls', walls),
      closed: () => this.refreshOptions(),
    });
  }

  private helpDialog(): void {
    const d = $<HTMLDialogElement>('dialog');
    const part = (title: string, rows: [string, string][]): HTMLElement[] => [el('h3', {}, title), el('dl', { className: 'keys' }, ...rows.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))];
    const keys = [
      ...part('Myš', [['Levé tlačítko', 'použít vybraný nástroj'], ['Pravé tlačítko', 'klik pošle dělníka, na věži, bráně nebo mostu otevře nabídku; tažení posune mapu'], ['Prostřední tlačítko', 'otočit a naklonit kameru'], ['Kolečko', 'přiblížit']]),
      ...part('Klávesy', [['W A S D, šipky', 'posun mapy'], ['Q a E', 'otáčení'], ['PageUp, PageDown', 'náklon'], ['Nástroje', 'klávesa je napsaná v rohu každého tlačítka'], ['Esc, Delete', 'nástroj Vybrat, smazat vybranou věc'], ['[ a ]', 'velikost štětce'], ['Mezerník', 'pauza'], ['T', 'šipky toku'], ['R', 'mapa znovu']]),
      ...part('Procházka (V)', [['Myš, W A S D', 'rozhlížení a chůze'], ['Shift', 'běh'], ['Mezerník', 'skok, dvakrát létání'], ['F', 'létání: mezerník nahoru, C dolů'], ['E', 'otevřít bránu'], ['V nebo Esc', 'zpět k pohledu shora']]),
    ];
    d.replaceChildren(el('h2', {}, 'Ovládání'), ...keys, el('h3', {}, 'Jak to funguje'), el('p', {}, 'Dělník přejde převýšení nejvýš 2 úrovně na čtverec a mělkou vodu. Hradbou projde jen otevřenou bránou, na ochoz vyjde věží. Přes příkop a vodu ho převede spuštěný padací most, přes údolí velký most; pod vysokým mostem projde i dole. Dům voda zboří, jakmile vystoupá nad podezdívku. Moře kolem mapy vodu pohlcuje.'), el('h3', {}, 'Kolmá stěna v terénu'), el('ol', {},
      el('li', {}, 'Nástrojem Srovnat (9) nastav cílovou úroveň a tažením vyrovnej vyšší plošinu. Kolem ní vznikne svah široký jeden čtverec.'),
      el('li', {}, 'Nástrojem Hradba (4) táhni po tomhle svahu podél hrany a drž Shift, ať je řada rovná. Pod zdí se svah kolmo uřízne: za ní je rovina nahoře, před ní rovina dole.'),
      el('li', {}, 'V rozích plošiny zeď zahni. Kde zeď skončí nebo vede šikmo, zůstane pod ní svah.')), el('button', { onclick: () => d.close() }, 'Zavřít'));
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

  private async filesDialog(): Promise<void> {
    const d = $<HTMLDialogElement>('dialog');
    const again = (): void => void this.filesDialog();
    const guard = (f: () => Promise<void>) => (): void => void f().catch((e: unknown) => this.toast(`Nepovedlo se: ${(e as Error).message}`));
    const games = (await db.all<SavedGame>('games')).sort((a, b) => b.date - a.date);
    const name = el('input', { value: `${this.world.map.name} ${new Date().toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}`, ariaLabel: 'Název uložené hry' });
    const mapName = el('input', { placeholder: 'Název mapy', ariaLabel: 'Název mapy' });
    const file = el('input', { type: 'file', accept: '.json,application/json', ariaLabel: 'Soubor JSON', onchange: guard(async () => { if (file.files?.[0]) { await this.importFile(await file.files[0].text()); d.close(); } }) });
    d.replaceChildren(
      el('h2', {}, 'Uložit a načíst'),
      el('h3', {}, 'Rozehraná hra'),
      el('div', { className: 'row' }, name, el('button', { onclick: guard(async () => {
        await db.put('games', { name: name.value.trim() || 'Hra', date: Date.now(), data: this.world.save() } satisfies SavedGame);
        this.toast('Hra je uložená v prohlížeči.');
        again();
      }) }, 'Uložit'), el('button', { onclick: () => download(name.value || 'hra', this.world.save()) }, 'Do souboru')),
      ...games.map((g) => el('div', { className: 'row' }, el('span', {}, g.name), el('button', { onclick: () => { this.replace(World.load(g.data, this.rules), true, `Načtená hra: ${g.name}`); d.close(); } }, 'Načíst'), el('button', { onclick: guard(async () => { await db.remove('games', g.name); again(); }) }, 'Smazat'))),
      el('h3', {}, 'Vlastní mapa'),
      el('small', {}, 'Uloží současný terén, stavby, vybavení, porost, prameny i vodu jako novou mapu do seznamu.'),
      el('div', { className: 'row' }, mapName, el('button', { onclick: guard(async () => {
        const n = mapName.value.trim() || 'Moje mapa';
        await this.addMap(this.world.toMap(`vlastni-${Date.now()}`, n, 'Vlastní mapa'));
        this.toast(`Mapa „${n}“ je v seznamu.`);
        again();
      }) }, 'Uložit mapu'), el('button', { onclick: () => download(mapName.value || 'mapa', this.world.toMap(`vlastni-${Date.now()}`, mapName.value || 'Moje mapa', 'Vlastní mapa')) }, 'Do souboru')),
      ...this.custom.map((m) => el('div', { className: 'row' }, el('span', {}, m.name), el('button', { onclick: guard(async () => { await db.remove('maps', m.id); this.custom = this.custom.filter((x) => x.id !== m.id); this.fillMaps(); again(); }) }, 'Smazat'))),
      el('h3', {}, 'Ze souboru'),
      el('div', { className: 'row' }, file),
      el('button', { onclick: () => d.close() }, 'Zavřít'),
    );
    if (!d.open) d.showModal();
  }

  private async addMap(m: MapFile): Promise<void> {
    await db.put('maps', m);
    this.custom = [...this.custom.filter((x) => x.id !== m.id), m];
    this.fillMaps();
  }

  private async importFile(text: string): Promise<void> {
    const data = JSON.parse(text) as SaveFile | MapFile;
    if (data.format === 'hradby-hra') { this.replace(World.load(data, this.rules), true, 'Hra je načtená ze souboru.'); return; }
    const errors = validateMap(data as MapFile);
    if (errors.length > 0) throw new Error(errors.slice(0, 3).join(' '));
    const m = data as MapFile;
    if (this.builtIn.some((b) => b.id === m.id)) m.id = `vlastni-${Date.now()}`;
    await this.addMap(m);
    this.start(m);
  }
}

function readPanels(): Partial<Record<'sky' | 'water' | 'tips', boolean>> {
  try {
    const v = JSON.parse(localStorage.getItem(PANELS_KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries(Object.entries(v ?? {}).filter(([, open]) => typeof open === 'boolean'));
  } catch { return {}; }
}

function readArrows(): boolean {
  try { return localStorage.getItem(ARROWS_KEY) !== '0'; } catch { return true; }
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
  const game = new Game(rules, maps, custom);
  // Přístup z konzole prohlížeče pro pokusy a ladění.
  (window as unknown as { hra: Game }).hra = game;
} catch (e) {
  document.body.append(el('div', { className: 'panel error' }, `Hru se nepodařilo spustit.\n\n${(e as Error).message}`));
  throw e;
}
