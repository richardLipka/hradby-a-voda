import type { FireRule } from './rules';
import { hash } from './hash';
import { Rng } from './rng';

/**
 * Požár jako buněčný automat.
 *
 * Buňkou je čtverec klasické mapy nebo dílek křivé sítě; automat zná jen jejich středy a sousedy, proto je pro obě varianty hry týž.
 * V každé buňce jsou nad sebou čtyři vrstvy paliva: zem (tráva, obilí, vybavení, ploty), stromy, stavba (vnitřek domu, dřevěná hradba, ochoz)
 * a střecha (domu, věže nebo brány). Co v které vrstvě hoří, jak snadno se vznítí a co z toho zbude, říká fuel.ts. Pravidla:
 *
 *  1. Hořící vrstva předává žár ostatním vrstvám ve své buňce a sousedním buňkám. Nahromadí-li se ho dost, vzplanou; jinak zase vychladne.
 *  2. Po větru a do kopce se žár šíří snáz, proti větru a z kopce hůř.
 *  3. Kde není co hořet (kámen, voda, dlažba, spáleniště), tam se oheň zastaví.
 *  4. Vítr odnáší jiskry, které přeletí i několik buněk a mohou zapálit, na co dopadnou.
 *  5. Déšť všechno pozvolna promáčí. Mokré se zapaluje hůř a po nějaké době oheň uhasne, zem dřív než krov pod střechou.
 *  6. Voda, která sahá až k hořící vrstvě, ji uhasí hned. Ochoz na vysoké zdi tedy záplavu přečká.
 *  7. Tráva má vlastní vlhkost podle období, tepla, půdy a blízké vody. Čím je vlhčí, tím hůř chytá, a nad mezí už vůbec.
 *  8. Kamenný dům zvenčí skoro nechytne, ale jeho střecha ano, hlavně od střech vedle a od toho, co hoří nad ní. Dohořelá střecha se propadne
 *     dovnitř a z domu zbudou doutnající trosky.
 *  9. Co dohoří, shoří. Tráva na spáleništi po čase zase vyroste.
 *
 * Používá jen + − × ÷ a odmocninu a zaokrouhluje na tisíciny, takže uložený požár pokračuje úplně stejně.
 */
export const LAYERS = 4;
export const [GROUND, TREES, BUILDING, ROOF] = [0, 1, 2, 3] as const;
/** Které vrstvy pálí toho, kdo je na zemi, na ochozu nebo mostě, na střeše, a které toho, kdo je v domě. */
export const REACHED = [[GROUND, TREES, BUILDING], [BUILDING, ROOF], [BUILDING, ROOF]] as const;
export const INSIDE = [BUILDING, ROOF] as const;
/** O kolik čtverců delší cesta se vyplatí, aby se nešlo ohněm. */
export const FIRE_TOLL = 12;
/** Jména vrstev ve fire.json. */
export const LAYER_NAMES = ['ground', 'trees', 'building', 'roof'] as const;
/** Kolik kroků hry trvá jeden krok ohně. */
export const FIRE_TICKS = 10;
/** Po kolika krocích ohně se ze hry odstraní, co mezitím dohořelo. */
const FLUSH = 6;
const REGROW = 30;
/** Kolik posledních jisker se pamatuje kvůli kreslení. */
const MAX_SPARKS = 160;

/** Palivo jedné vrstvy v buňce. */
export interface Fuel {
  /** Jak dlouho hoří, v sekundách. */
  burn: number;
  /** Jak snadno se vznítí; suchá tráva 1. */
  ignite: number;
  /** Kolik žáru vydává. */
  heat: number;
  /** Jak moc od něj létají jiskry. */
  embers: number;
  /** Spodek plamenů nad zemí v metrech. */
  y: number;
  /** Výška toho, co hoří; podle ní se kreslí plameny. */
  tall: number;
  /** Jak hluboká voda ho uhasí. */
  reach: number;
  /** Na spáleništi už znovu nechytne (tráva, trosky). */
  once?: boolean;
  /** Vnitřek domu: jak snadno se vznítí od vlastní hořící střechy; zvenčí platí ignite. */
  inner?: number;
  /** Vlastní vlhkost trávy a zeleného obilí 0 až 1; přičte se k ní vlhkost místa. Bez ní na vlhkosti nezáleží. */
  moist?: number;
}
/** Tvar mapy: středy buněk a jejich sousedé. */
export interface FireCells {
  n: number;
  x(i: number): number;
  z(i: number): number;
  /** Buňky se společnou hranou. */
  sides(i: number): number[];
  /** Buňky se společným rohem bez těch se společnou hranou. */
  corners(i: number): number[];
  /** Buňka v místě, −1 = mimo mapu. */
  at(x: number, z: number): number;
}
/** Co se na mapě děje; čte se až ve chvíli, kdy k buňce oheň dojde. */
export interface FireWorld {
  fuel(i: number): (Fuel | null)[];
  /** Výška země. */
  ground(i: number): number;
  /** Hloubka vody. */
  depth(i: number): number;
  /** Jak je půda nasáklá vodou, 0 až 1. */
  soil(i: number): number;
  /** Změní se, když se změní něco, co může hořet. */
  version(): string;
  /** Vrstvy, které shořely. */
  burnt(cells: { cell: number; layer: number }[]): void;
}
export interface FireWeather { rain: number; snowing: boolean; temperature: number; winter: boolean; /** Síla větru 0 až 1. */ wind: number; /** Kam fouká. */ to: readonly [number, number] }
/** Uložený požár: jen buňky, ve kterých se něco děje. */
export interface FireState { /** Buňky polité z kbelíku a na kolik sekund. */ wet?: [cell: number, seconds: number][]; /** Kolik vrstev má buňka v číslech v cells; starší požáry měly tři. */ layers?: number; damp?: number; clock?: number; rng?: number; cells?: [index: number, heat: number, flame: number, left: number][]; scorch?: [cell: number, much: number][] }
export interface Spark { from: readonly [number, number, number]; to: readonly [number, number, number]; /** Pořadí jiskry, aby se každá nakreslila jednou. */ id: number }

interface Link { j: number; /** Směr k sousedovi. */ dx: number; dz: number; d: number; /** Přes roh se oheň dostane, jen když hoří i něco vedle rohu. */ via: number[] | null }
const q = (v: number): number => Math.round(v * 1000) / 1000;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class Fire {
  /** Žár, který se ve vrstvě nahromadil; 1 = vzplane. */
  readonly heat: Float64Array;
  /** Síla plamene 0 až 1. */
  readonly flame: Float64Array;
  /** Kolik sekund ještě bude co hořet; platí, jen když hoří. */
  readonly left: Float64Array;
  /** Spáleniště: 1 = čerstvé, 0 = zarostlo. */
  readonly scorch: Float64Array;
  /** Jak je všechno promočené, 0 až 1. */
  damp = 0;
  private clock = 0;
  private readonly rng: Rng;
  private readonly active = new Set<number>();
  private readonly burned = new Set<number>();
  private readonly links = new Map<number, Link[]>();
  /** Jak dobře žár přechází z vrstvy do vrstvy. */
  private readonly pass: number[][];
  private readonly fuels = new Map<number, (Fuel | null)[]>();
  /** Polité buňky: kolik sekund ještě nechytnou. */
  private readonly wet = new Map<number, number>();
  private version = '';
  readonly sparks: Spark[] = [];
  private sparkId = 0;
  /** Roste s každou změnou, kterou je třeba nakreslit. */
  rev = 0;
  scorchRev = 0;

  constructor(private readonly cells: FireCells, private readonly world: FireWorld, private readonly rule: FireRule, seed = 1) {
    this.heat = new Float64Array(cells.n * LAYERS);
    this.flame = new Float64Array(cells.n * LAYERS);
    this.left = new Float64Array(cells.n * LAYERS);
    this.scorch = new Float64Array(cells.n);
    this.rng = new Rng(seed);
    this.pass = LAYER_NAMES.map((a) => LAYER_NAMES.map((b) => rule.pass[a][b]));
  }

  /** Kolik buněk hoří. */
  get burning(): number { const s = new Set<number>(); for (const k of this.active) if (this.flame[k]! > 0) s.add(Math.floor(k / LAYERS)); return s.size; }
  /** Hoří v buňce aspoň něco? */
  /** Je co počítat? Levnější než burning. */
  get lit(): boolean { return this.active.size > 0; }
  /** Jak silně hoří nejsilnější z vrstev buňky, 0 až 1. */
  blazeAt(i: number, layers: readonly number[]): number { let most = 0; for (const l of layers) most = Math.max(most, this.flame[i * LAYERS + l] ?? 0); return most; }
  alight(i: number): boolean { for (let l = 0; l < LAYERS; l++) if ((this.flame[i * LAYERS + l] ?? 0) > 0) return true; return false; }
  /** Kolik buněk je spálených. */
  get scorched(): number { return this.burned.size; }
  /** Děje se něco, co je třeba počítat? */
  get idle(): boolean { return this.active.size === 0 && this.burned.size === 0 && this.damp === 0; }
  /** Hořící vrstvy. */
  *flames(): Generator<{ cell: number; layer: number; flame: number; fuel: Fuel | null }> {
    for (const k of this.active) if (this.flame[k]! > 0) { const cell = Math.floor(k / LAYERS); yield { cell, layer: k % LAYERS, flame: this.flame[k]!, fuel: this.fuel(cell)[k % LAYERS]! }; }
  }
  get scorchedCells(): Iterable<number> { return this.burned; }

  /** Palivo v buňce. Na čerstvém spáleništi tráva neroste. */
  fuel(i: number): (Fuel | null)[] {
    const v = this.world.version();
    if (v !== this.version) { this.version = v; this.fuels.clear(); }
    let f = this.fuels.get(i);
    if (!f) { f = this.world.fuel(i); this.fuels.set(i, f); }
    return f;
  }

  /** Vlhkost trávy v buňce, 0 až 1; near = je hned vedle voda. */
  private moisture(i: number, own: number, near: boolean, temperature: number): number {
    const { moisture: r } = this.rule;
    const [x, z] = [this.cells.x(i), this.cells.z(i)];
    // Louka není všude stejná: skvrny o třech dílcích a drobné rozdíly mezi buňkami.
    const patch = 0.7 * hash(Math.floor(x / 3), Math.floor(z / 3), 611) + 0.3 * hash(i, 612) - 0.5;
    return clamp(own + r.soil * this.world.soil(i) + (near ? r.shore : 0) - r.warmth * (temperature - 20) + 2 * r.patchy * patch, 0, 1);
  }

  /** Zapálí všechno, co v buňce hořet může. Vrátí důvod, proč to nejde. */
  ignite(i: number): string | null {
    const water = this.world.depth(i);
    let [any, wet] = [false, false];
    this.fuel(i).forEach((f, l) => {
      if (!f || this.spent(i, l, f)) return;
      if (water > f.reach) { wet = true; return; }
      const k = i * LAYERS + l;
      if (this.flame[k]! === 0) this.light(k, f);
      any = true;
    });
    this.rev++;
    return any ? null : wet ? 'Pod vodou nic nehoří.' : this.scorch[i]! > 0.3 ? 'Tady už všechno shořelo.' : 'Tady není co zapálit.';
  }
  /** Uhasí buňky; vrátí, kolik jich hořelo. */
  quench(cells: Iterable<number>): number {
    let n = 0;
    for (const i of cells) {
      let on = false;
      for (let l = 0; l < LAYERS; l++) { const k = i * LAYERS + l; if (this.flame[k]! > 0) on = true; this.out(k); }
      if (on) n++;
    }
    this.rev++;
    return n;
  }
  /** Opravená stavba: spáleniště zmizí a může zase chytnout. */
  heal(cells: Iterable<number>): void {
    for (const i of cells) { this.scorch[i] = 0; this.burned.delete(i); }
    this.scorchRev++;
  }
  quenchAll(): number { return this.quench([...new Set([...this.active].map((k) => Math.floor(k / LAYERS)))]); }

  /** Hořící buňky. */
  get cellsAlight(): number[] { const s = new Set<number>(); for (const k of this.active) if (this.flame[k]! > 0) s.add(Math.floor(k / LAYERS)); return [...s]; }
  /** S jakou šancí buňku uhasí jeden kbelík: hořlavější věci hůř, promočené snáz. */
  chance(i: number): number {
    const b = this.rule.bucket;
    const ease = this.fuel(i).reduce((n, f, l) => (f && this.flame[i * LAYERS + l]! > 0 ? Math.max(n, l === BUILDING ? f.inner ?? f.ignite : f.ignite) : n), 0);
    return clamp(b.chance - b.spread * (ease - b.usual) + b.damp * this.damp, b.least, b.most);
  }
  /** Vychrstne na buňku kbelík vody; true = uhasil ji celou a chvíli znovu nechytne. */
  splash(i: number): boolean {
    if (!this.alight(i) || this.rng.next() >= this.chance(i)) return false;
    this.quench([i]);
    this.wet.set(i, this.rule.bucket.wet);
    return true;
  }
  /** Palivo se změnilo jinak, než pozná version(). */
  stale(): void { this.fuels.clear(); }

  /** Shořelo tu nedávno všechno, co mohlo? */
  private spent(i: number, l: number, f: Fuel): boolean { return this.scorch[i]! > 0.3 && (l === GROUND || f.once === true || (l === ROOF && this.flame[i * LAYERS + BUILDING]! > 0)); }
  private light(k: number, f: Fuel): void {
    this.heat[k] = 1; this.flame[k] = 0.25;
    if (this.left[k]! <= 0) this.left[k] = q(f.burn * (0.8 + 0.4 * this.rng.next()));
    this.active.add(k);
  }
  /** Zhasne; co zbylo z paliva, se příště počítá odznova. */
  private out(k: number): void { this.heat[k] = this.flame[k] = this.left[k] = 0; this.active.delete(k); }

  private linksOf(i: number): Link[] {
    let l = this.links.get(i);
    if (l) return l;
    const { cells } = this;
    const [x, z] = [cells.x(i), cells.z(i)];
    const sides = cells.sides(i);
    const link = (j: number, via: number[] | null): Link => { const [dx, dz] = [cells.x(j) - x, cells.z(j) - z]; const d = Math.sqrt(dx * dx + dz * dz) || 1; return { j, dx: dx / d, dz: dz / d, d, via }; };
    l = [...sides.map((j) => link(j, null)), ...cells.corners(i).map((j) => link(j, sides.filter((s) => cells.sides(s).includes(j))))];
    this.links.set(i, l);
    return l;
  }

  /** Jeden krok ohně; seconds je, kolik času mezitím ve hře uběhlo. */
  step(seconds: number, w: FireWeather): void {
    this.soak(seconds, w);
    for (const [i, left] of this.wet) if (left <= seconds) this.wet.delete(i); else this.wet.set(i, q(left - seconds));
    if (this.active.size === 0 && this.burned.size === 0) return;
    this.clock++;
    if (this.active.size > 0) { this.spread(seconds, w); this.rev++; }
    if (this.clock % REGROW === 0) this.regrow(seconds * REGROW, w);
  }

  /** Promočení deštěm a vysychání. */
  private soak(seconds: number, w: FireWeather): void {
    const { wetting, soakSeconds, drySeconds } = this.rule;
    const wish = clamp((w.snowing ? w.rain * 0.6 : w.rain) / wetting, 0, 1);
    // Liják promáčí rychleji než mrholení.
    if (wish > this.damp) this.damp = q(Math.min(wish, this.damp + (seconds / soakSeconds) * clamp(w.rain / wetting, 0.4, 3)));
    else if (this.damp > 0) this.damp = q(Math.max(wish, this.damp - (seconds / drySeconds) * clamp(0.4 + w.temperature / 30, 0.2, 2)));
  }
  /** Déšť, který už padal, než oheň vznikl. */
  presoak(rain: number): void { this.damp = q(clamp(rain / this.rule.wetting, 0, 1)); }

  private spread(seconds: number, w: FireWeather): void {
    const { rule, world, heat, flame, left, damp } = this;
    const order = [...this.active].sort((a, b) => a - b);
    const gain = new Map<number, number>();
    const dry = (1 - damp) * clamp(0.6 + w.temperature / 50, 0.3, 1.6);
    const wet = new Map<number, number>();
    const depth = (i: number): number => { let d = wet.get(i); if (d === undefined) { d = world.depth(i); wet.set(i, d); } return d; };
    const dryness = new Map<number, number>();
    /** Kolik ze své hořlavosti tráva při téhle vlhkosti má. */
    const drier = (j: number, own: number): number => {
      let v = dryness.get(j);
      if (v === undefined) { v = clamp(1 - this.moisture(j, own, this.linksOf(j).some((o) => !o.via && depth(o.j) > 0.05), w.temperature) / rule.moisture.limit, 0, 1); dryness.set(j, v); }
      return v;
    };
    /** Jak snadno teď vrstva chytne; 0 = vůbec. */
    const ready = (j: number, m: number, inside = false): number => {
      const f = this.fuel(j)[m];
      if (!f || this.wet.has(j) || this.flame[j * LAYERS + m]! > 0 || this.spent(j, m, f) || depth(j) > f.reach) return 0;
      const ease = (inside ? f.inner : undefined) ?? f.ignite;
      // V zimě tráva pod sněhem nehoří.
      return ease * dry * (f.moist === undefined ? 1 : drier(j, f.moist)) * (m === GROUND && w.winter && w.temperature <= 0 ? 0.1 : 1);
    };
    const add = (k: number, much: number): void => { if (much > 0) gain.set(k, (gain.get(k) ?? 0) + much); };
    for (const k of order) {
      if (flame[k]! <= 0) continue;
      const [i, l] = [Math.floor(k / LAYERS), k % LAYERS];
      const f = this.fuel(i)[l];
      if (!f) continue;
      const power = f.heat * flame[k]! * rule.spread * seconds;
      const [high, here] = [world.ground(i), this.fuel(i)];
      for (let m = 0; m < LAYERS; m++) if (m !== l && here[m]) add(i * LAYERS + m, power * this.pass[l]![m]! * rule.sameCell * ready(i, m, l === ROOF) * lift(here[m]!, f));
      for (const { j, dx, dz, d, via } of this.linksOf(i)) {
        // Úhlopříčně přes cestu nebo zeď oheň neproklouzne.
        if (via && via.length > 0 && !via.some((s) => this.fuel(s).some((o) => o !== null) || this.scorch[s]! > 0)) continue;
        const c = w.wind * rule.wind * (dx * w.to[0] + dz * w.to[1]);
        const s = clamp((world.ground(j) - high) / d, -2, 2);
        const way = ((c >= 0 ? 1 + c : 1 / (1 - c)) * (s >= 0 ? 1 + 1.2 * s : 1 / (1 - 0.8 * s))) / (d * Math.max(1, d)) / (via ? 1.6 : 1);
        const there = this.fuel(j);
        for (let m = 0; m < LAYERS; m++) if (there[m]) add(j * LAYERS + m, power * this.pass[l]![m]! * way * ready(j, m) * lift(there[m]!, f, world.ground(j) - high) * (m === ROOF && high + f.y > world.ground(j) + there[m]!.y + 0.2 ? rule.above : 1));
      }
      if (w.wind > 0.05 && f.embers > 0 && this.rng.next() < rule.embers.chance * f.embers * flame[k]! * w.wind * (1 - damp) * seconds) this.ember(i, f, w, ready, add);
    }
    for (const [k, much] of [...gain].sort((a, b) => a[0] - b[0])) {
      heat[k] = heat[k]! + much;
      this.active.add(k);
    }
    const flush = this.clock % FLUSH === 0;
    const burnt: { cell: number; layer: number }[] = [];
    for (const k of [...this.active].sort((a, b) => a - b)) {
      const [i, l] = [Math.floor(k / LAYERS), k % LAYERS];
      const f = this.fuel(i)[l];
      // Palivo mezitím někdo odnesl, nebo ho zalila voda.
      if (!f || depth(i) > f.reach) {
        const falls = !f && l === ROOF && flame[k]! > 0;
        this.out(k);
        if (falls) this.collapse(i, depth(i));
        continue;
      }
      if (flame[k]! === 0) {
        if (heat[k]! >= 1) { this.light(k, f); continue; }
        heat[k] = q(heat[k]! - rule.cooling[LAYER_NAMES[l]!] * seconds * (1 + damp * 3));
        if (heat[k]! <= 0) this.out(k);
        continue;
      }
      const resist = rule.resist[LAYER_NAMES[l]!];
      const target = left[k]! > 0 ? clamp((resist - damp) / resist, 0, 1) : 0.3;
      flame[k] = q(flame[k]! + clamp(target - flame[k]!, -0.18 * seconds, 0.4 * seconds));
      if (flame[k]! < 0.04) { this.out(k); continue; }
      left[k] = q(Math.max(0, left[k]! - seconds * (0.4 + 0.6 * flame[k]!)));
      if (left[k]! === 0 && flush) { burnt.push({ cell: i, layer: l }); this.out(k); }
    }
    if (burnt.length === 0) return;
    for (const { cell } of burnt) { this.scorch[cell] = 1; this.burned.add(cell); }
    this.scorchRev++;
    world.burnt(burnt);
    for (const { cell, layer } of burnt) if (layer === ROOF) this.collapse(cell, depth(cell));
  }

  /** Dohořelá střecha se propadla: co je pod ní, chytne taky. */
  private collapse(i: number, water: number): void {
    const [k, f] = [i * LAYERS + BUILDING, this.fuel(i)[BUILDING]];
    if (f?.once && !this.wet.has(i) && this.flame[k] === 0 && water <= f.reach) this.light(k, f);
  }

  /** Jiskra letí po větru přes několik buněk a předá žár tomu, na co dopadne. */
  private ember(i: number, f: Fuel, w: FireWeather, ready: (j: number, m: number) => number, add: (k: number, much: number) => void): void {
    const { cells, rule, rng, world } = this;
    const far = 1.2 + rng.next() * rule.embers.reach * w.wind;
    const side = (rng.next() - 0.5) * 0.6 * far;
    const much = rule.embers.heat * (0.5 + rng.next());
    const [x, z] = [cells.x(i), cells.z(i)];
    const [tx, tz] = [x + w.to[0] * far - w.to[1] * side, z + w.to[1] * far + w.to[0] * side];
    const j = cells.at(tx, tz);
    const land = j >= 0 ? world.ground(j) : world.ground(i);
    this.sparks.push({ from: [x, world.ground(i) + f.y + 0.3, z], to: [tx, land, tz], id: this.sparkId++ });
    if (this.sparks.length > MAX_SPARKS) this.sparks.splice(0, this.sparks.length - MAX_SPARKS);
    if (j < 0 || j === i) return;
    let [best, m] = [0, 0];
    for (let l = 0; l < LAYERS; l++) { const r = ready(j, l); if (r > best) [best, m] = [r, l]; }
    add(j * LAYERS + m, much * best);
  }

  private regrow(seconds: number, w: FireWeather): void {
    if (this.burned.size === 0) return;
    // V zimě nic neroste.
    const much = w.winter ? 0 : seconds / this.rule.regrowSeconds;
    if (much === 0) return;
    for (const i of this.burned) { this.scorch[i] = q(Math.max(0, this.scorch[i]! - much)); if (this.scorch[i] === 0) this.burned.delete(i); }
    this.scorchRev++;
    this.rev++;
  }

  // ---------------------------------------------------------------- ukládání

  save(): FireState | null {
    if (this.idle) return null;
    const cells = [...this.active].sort((a, b) => a - b).map((k): [number, number, number, number] => [k, q(this.heat[k]!), this.flame[k]!, this.left[k]!]);
    const scorch = [...this.burned].sort((a, b) => a - b).map((i): [number, number] => [i, this.scorch[i]!]);
    return { layers: LAYERS, rng: this.rng.state, clock: this.clock, ...(this.damp > 0 ? { damp: this.damp } : {}), ...(cells.length > 0 ? { cells } : {}), ...(scorch.length > 0 ? { scorch } : {}), ...(this.wet.size > 0 ? { wet: [...this.wet] } : {}) };
  }
  /** Nahradí stav uloženým; co na mapu nepatří, vynechá. */
  load(x: FireState | null | undefined): void {
    for (const k of [...this.active]) this.out(k);
    this.scorch.fill(0);
    this.burned.clear();
    this.fuels.clear();
    this.wet.clear();
    const num = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : lo);
    const ok = (i: unknown, n: number): i is number => Number.isInteger(i) && (i as number) >= 0 && (i as number) < n;
    this.damp = num(x?.damp, 0, 1);
    this.clock = Math.round(num(x?.clock, 0, 1e9));
    if (Number.isInteger(x?.rng)) this.rng.state = x!.rng!;
    const cells = x?.layers === LAYERS || !Array.isArray(x?.cells) ? x?.cells : x.cells.map((e) => (Array.isArray(e) ? relayer(e, x.layers ?? 3) : e));
    for (const e of Array.isArray(cells) ? cells : []) {
      if (!Array.isArray(e) || !ok(e[0], this.heat.length)) continue;
      [this.heat[e[0]], this.flame[e[0]], this.left[e[0]]] = [num(e[1], 0, 1e4), num(e[2], 0, 1), num(e[3], 0, 1e4)];
      this.active.add(e[0]);
    }
    for (const e of Array.isArray(x?.scorch) ? x.scorch : []) if (Array.isArray(e) && ok(e[0], this.cells.n) && num(e[1], 0, 1) > 0) { this.scorch[e[0]] = num(e[1], 0, 1); this.burned.add(e[0]); }
    for (const e of Array.isArray(x?.wet) ? x.wet : []) if (Array.isArray(e) && ok(e[0], this.cells.n) && num(e[1], 0, 600) > 0) this.wet.set(e[0], num(e[1], 0, 600));
    this.rev++;
    this.scorchRev++;
  }
}

type Saved = NonNullable<FireState['cells']>[number];
const relayer = ([k, ...v]: Saved, layers: number): Saved => [Math.floor(k / layers) * LAYERS + (k % layers), ...v];
/** Co je výš, než kam sahají plameny, chytá mnohem hůř; z výšky na výšku a dolů je to jedno. rise = o kolik výš je země vedle. */
const lift = (to: Fuel, from: Fuel, rise = 0): number => { const up = to.y + rise - from.y - 0.6 * from.tall - 0.4; return up > 0 ? 1 / (1 + 1.5 * up) : 1; };
/** Přečísluje buňky uloženého požáru, když se mapa zvětší; −1 buňku vynechá. */
export function remapFire(x: FireState, to: (cell: number) => number): FireState {
  const cells = x.cells?.map((e) => relayer(e, x.layers ?? 3)).map(([k, ...v]): Saved => [to(Math.floor(k / LAYERS)) * LAYERS + (k % LAYERS), ...v]).filter((e) => e[0] >= 0);
  const scorch = x.scorch?.map(([i, v]): [number, number] => [to(i), v]).filter((e) => e[0] >= 0);
  const wet = x.wet?.map(([i, v]): [number, number] => [to(i), v]).filter((e) => e[0] >= 0);
  return { ...x, layers: LAYERS, ...(wet ? { wet } : {}), ...(cells ? { cells } : {}), ...(scorch ? { scorch } : {}) };
}
