import { DX, SEA_LEVEL } from './constants';

/**
 * Voda jako buněčný automat na jemné mřížce.
 *
 * Každá buňka má dno (terén + případná stavba) a hloubku. Na každé hraně mezi dvěma buňkami je průtok.
 * Průtok zrychluje rozdíl hladin a brzdí tření (zjednodušené rovnice mělké vody). Pravidla:
 *
 *  1. Co z jedné buňky odteče, přesně to samé přiteče do sousední. Objem se tedy zachovává.
 *  2. Voda teče jen od vyšší hladiny k nižší. Setrvačnost ji proti spádu nepřenese, takže nikdy neteče do kopce.
 *  3. Z buňky nemůže odtéct víc vody, než v ní je.
 *  4. Přibývá jen z pramenů, deště a z moře do míst pod jeho hladinou, ubývá jen v moři na okraji mapy, výparem a prosáknutím do hloubky.
 *     Voda vsáklá v půdě se počítá dál. Všechno je v bilanci.
 *
 * Ustálené části se uspávají po blocích (viz níže u step), aby klidné jezero ani stálá řeka nestály výpočetní čas.
 *
 * Používá jen + − × ÷ a odmocninu, proto dává na všech počítačích bitově stejný výsledek.
 */

const MIN_FLOW_DEPTH = 1e-4;
/** Světlá výška propustku; víc vody se jím najednou neprotlačí. */
export const PIPE_HEIGHT = 0.16;
/** Podíl vlastního průtoku; zbytek je průměr sousedních hran (θ-schéma, de Almeida a kol. 2012). */
const SMOOTH = 0.7;
/** Lineární útlum hybnosti za sekundu; uklidní dlouhé vlny v hlubokých nádržích. */
const CALMING = 0.15;
/** Hlubší voda přenáší vlny stejně rychle jako takto hluboká; jinak by krok pro hluboká jezera nebyl stabilní. */
const MAX_WAVE_DEPTH = 8;

/** Hrana bloku v buňkách (2 čtverce mapy). */
const B = 10;
const RING = B + 2;
/** Po kolika krocích se posuzuje ustálení. Lichý počet odhalí i kmitání ob krok. */
const WINDOW = 15;
/** Kolik klidných oken za sebou stačí k uspání. */
const CALM_WINDOWS = 2;
/** Co se za okno změní méně, je klid: hloubka o DEPTH_STILL + 0,5 %, průtok o FLOW_STILL + 3 %. */
const DEPTH_STILL = 2e-4;
const FLOW_STILL = 2e-5;
/** O kolik se smí hladina spícího bloku posunout, než se probudí (k tomu 2 % hloubky). */
const MOVED = 1e-3;
/** Na kolik kroků dopředu se ověřuje spící blok, kolem kterého se nic neděje. */
const AHEAD = 8;
/** Slabší průtok se při uspání vynuluje. */
const TINY_FLOW = 1e-6;

export class Water {
  readonly n: number;
  /** Výška dna: terén, nebo vršek stavby. */
  readonly bed: Float64Array;
  readonly depth: Float64Array;
  /** Skutečný průtok na šířku hrany mezi buňkou i a i+1 (kladný doprava). */
  readonly qx: Float64Array;
  /** Skutečný průtok na šířku hrany mezi buňkou i a i+nx (kladný dolů, na jih). */
  readonly qy: Float64Array;
  /** Hybnost na týchž hranách. Od průtoku se liší jen tam, kde by voda tekla do kopce: tam je průtok nula. */
  readonly px: Float64Array;
  readonly py: Float64Array;
  /** 1 = moře (stok). */
  readonly sea: Uint8Array;
  /** Voda vsáklá v půdě pod buňkou (výška sloupce). */
  readonly moisture: Float64Array;
  /** Vlastnosti půdy v buňce: rychlost vsaku, kapacita a odtok do hloubky. Pod stavbou se nevsakuje. */
  readonly soak: Float64Array;
  readonly capacity: Float64Array;
  readonly deep: Float64Array;
  /** 1 = propustek pod zdí. */
  readonly pipe: Float32Array;
  private readonly scale: Float64Array;
  private readonly oldX: Float64Array;
  private readonly oldY: Float64Array;

  // uspávání
  /** Vypnutím se počítá vždy všechno (pro srovnávací testy). */
  sleeping = true;
  readonly blocksX: number;
  readonly blocksY: number;
  /** 1 = blok spí a jeho průtoky se jen opakují. */
  readonly asleep: Uint8Array;
  /** Kolik bloků se v posledním kroku opravdu počítalo. */
  awakeBlocks = 0;
  private readonly flowing: Uint8Array;
  private readonly calm: Uint8Array;
  /** Změna hloubky spící buňky za krok. */
  private readonly net: Float64Array;
  private readonly toSea: Float64Array;
  private readonly outOfSea: Float64Array;
  /** Hladina bloku a jeho okolí v okamžiku usnutí. */
  private readonly ref: Float64Array;
  private readonly snapD: Float64Array;
  private readonly snapX: Float64Array;
  private readonly snapY: Float64Array;
  /** Do kterého kroku je opakování průtoků bloku předem ověřené. */
  private readonly safeUntil: Float64Array;
  /** Souvislé vodorovné pruhy bdících bloků (první a poslední blok pruhu). */
  private readonly runFrom: Int32Array;
  private readonly runTo: Int32Array;
  private runs = 0;
  private weatherStep = -99;
  private snapped = false;
  private stepNo = 0;
  private lastDt = 0;

  /** Bilance v krychlových jednotkách (1 = čtverec zalitý do výšky 1). */
  initial = 0;
  added = 0;
  drained = 0;
  /** Voda, která z moře natekla do terénu pod jeho hladinou. */
  fromSea = 0;
  rained = 0;
  evaporated = 0;
  percolated = 0;

  constructor(readonly nx: number, readonly ny: number, public gravity: number, public friction: number) {
    this.n = nx * ny;
    this.bed = new Float64Array(this.n);
    this.depth = new Float64Array(this.n);
    this.qx = new Float64Array(this.n);
    this.qy = new Float64Array(this.n);
    this.px = new Float64Array(this.n);
    this.py = new Float64Array(this.n);
    this.sea = new Uint8Array(this.n);
    this.moisture = new Float64Array(this.n);
    this.soak = new Float64Array(this.n);
    this.capacity = new Float64Array(this.n);
    this.deep = new Float64Array(this.n);
    this.pipe = new Float32Array(this.n);
    this.scale = new Float64Array(this.n).fill(1);
    this.oldX = new Float64Array(this.n);
    this.oldY = new Float64Array(this.n);
    this.blocksX = Math.ceil(nx / B);
    this.blocksY = Math.ceil(ny / B);
    const blocks = this.blocksX * this.blocksY;
    this.asleep = new Uint8Array(blocks);
    this.flowing = new Uint8Array(blocks);
    this.calm = new Uint8Array(blocks);
    this.safeUntil = new Float64Array(blocks);
    this.runFrom = new Int32Array(blocks);
    this.runTo = new Int32Array(blocks);
    this.net = new Float64Array(this.n);
    this.toSea = new Float64Array(blocks);
    this.outOfSea = new Float64Array(blocks);
    this.ref = new Float64Array(blocks * RING * RING);
    this.snapD = new Float64Array(this.n);
    this.snapX = new Float64Array(this.n);
    this.snapY = new Float64Array(this.n);
  }

  /** Nastaví dno buňky. Voda v ní zůstává, takže ji zvednutý terén či stavba zvedne a ona odteče. */
  setBed(i: number, bed: number, isSea: boolean): void {
    if (this.bed[i] !== bed || (this.sea[i] === 1) !== isSea) this.wakeAround(i);
    this.bed[i] = bed;
    if (isSea) {
      if (!this.sea[i]) this.drained += (this.depth[i]! + this.moisture[i]!) * DX * DX;
      this.moisture[i] = 0;
      this.sea[i] = 1;
      this.depth[i] = SEA_LEVEL - bed;
    } else {
      if (this.sea[i]) this.depth[i] = 0;
      this.sea[i] = 0;
    }
  }

  /** Otvor u dna: jaký podíl plného propustku pustí (netěsná vrata, zúžený propustek). 0 = volná buňka bez otvoru. */
  setPipe(i: number, flow: number): void {
    const f = Math.fround(flow);
    if (this.pipe[i] === f) return;
    this.pipe[i] = f;
    this.wakeAround(i);
  }

  surface(i: number): number {
    return this.bed[i]! + this.depth[i]!;
  }

  /** Přidá do buňky objem vody (pramen). */
  add(i: number, volume: number): void {
    if (this.sea[i]) return;
    this.depth[i]! += volume / (DX * DX);
    this.safeUntil[Math.floor(i / this.nx / B) * this.blocksX + Math.floor((i % this.nx) / B)] = 0;
    this.added += volume;
  }

  /** Objem vody na pevnině (moře se nepočítá). */
  volume(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) if (!this.sea[i]) s += this.depth[i]!;
    return s * DX * DX;
  }

  /** Objem vody vsáklé v půdě. */
  soilVolume(): number {
    let s = 0;
    for (let i = 0; i < this.n; i++) s += this.moisture[i]!;
    return s * DX * DX;
  }

  /** O kolik se skutečný objem liší od bilance; má být nula až na zaokrouhlení. */
  balanceError(): number {
    return this.volume() + this.soilVolume()
      - (this.initial + this.added + this.rained + this.fromSea - this.drained - this.evaporated - this.percolated);
  }

  /**
   * Svislý pohyb vody: déšť → hladina → půda → hloubka a výpar zpět do vzduchu. Rychlosti jsou ve výšce za sekundu.
   * Z každé zásoby se bere nejvýš tolik, kolik v ní je, a stejné množství se připíše jinam nebo do bilance.
   */
  weather(dt: number, rain: number, evaporation: number, soilEvaporation: number, soaking: boolean): void {
    const { n, depth, moisture, soak, capacity, deep, sea } = this;
    const drop = rain * dt;
    this.weatherStep = this.stepNo;
    const dry = evaporation * dt;
    let rained = 0;
    let evaporated = 0;
    let percolated = 0;
    for (let i = 0; i < n; i++) {
      if (sea[i]) continue;
      let d = depth[i]! + drop;
      let m = moisture[i]!;
      if (d === 0 && m === 0) continue;
      rained += drop;
      if (soaking) {
        const room = capacity[i]! - m;
        if (d > 0 && room > 0) {
          const x = Math.min(d, soak[i]! * dt, room);
          d -= x;
          m += x;
        }
        const x = Math.min(m, deep[i]! * dt);
        m -= x;
        percolated += x;
      }
      if (dry > 0) {
        if (d > 0) {
          const x = Math.min(d, dry);
          d -= x;
          evaporated += x;
        } else {
          // Teprve suchý povrch vysouší půdu pod sebou.
          const x = Math.min(m, dry * soilEvaporation);
          m -= x;
          evaporated += x;
        }
      }
      depth[i] = d;
      moisture[i] = m;
    }
    this.rained += rained * DX * DX;
    this.evaporated += evaporated * DX * DX;
    this.percolated += percolated * DX * DX;
  }

  /**
   * Jeden krok. Mapa je rozdělená na bloky a každý buď bdí (počítá se), nebo spí.
   *
   * Blok usne, když se v něm hloubky ani průtoky půl sekundy znatelně nemění. Voda v něm teče dál, jen se
   * průtoky nepočítají znovu, ale opakují. Průtok na hranici se sousedem je společný pro oba, takže objem
   * sedí přesně, i když jeden spí a druhý bdí. Blok se probudí, když se pohne hladina v něm nebo těsně
   * vedle něj, když by opakovaný průtok vedl do kopce nebo když by v buňce došla voda.
   */
  step(dt: number): void {
    if (dt !== this.lastDt) { this.wakeAll(); this.lastDt = dt; }
    const { asleep, flowing } = this;
    const blocks = asleep.length;
    const k = dt / DX;
    this.stepNo++;

    this.awakeBlocks = 0;
    for (let b = 0; b < blocks; b++) {
      if (asleep[b] && !this.staysAsleep(b, k)) this.wake(b);
      if (!asleep[b]) this.awakeBlocks++;
    }
    this.findRuns();
    const { runs } = this;

    for (let r = 0; r < runs; r++) this.remember(r);
    for (let r = 0; r < runs; r++) this.accelerateRun(r, dt);
    for (let r = 0; r < runs; r++) this.exchangeWithSleeping(r, k);
    for (let r = 0; r < runs; r++) this.limitOutflow(r, k);
    for (let r = 0; r < runs; r++) this.moveRun(r, k);
    for (let b = 0; b < blocks; b++) if (asleep[b] && flowing[b]) this.replay(b);

    if (this.sleeping && this.stepNo % WINDOW === 0) this.assess(k);
  }

  // ---------------------------------------------------------------- bloky

  private x0(b: number): number { return (b % this.blocksX) * B; }
  private y0(b: number): number { return Math.floor(b / this.blocksX) * B; }
  private x1(b: number): number { return Math.min(this.nx, this.x0(b) + B); }
  private y1(b: number): number { return Math.min(this.ny, this.y0(b) + B); }

  private findRuns(): void {
    const { asleep, blocksX, runFrom, runTo } = this;
    let n = 0;
    for (let b = 0; b < asleep.length; b++) {
      if (asleep[b]) continue;
      if (n > 0 && runTo[n - 1] === b - 1 && b % blocksX !== 0) runTo[n - 1] = b;
      else { runFrom[n] = b; runTo[n] = b; n++; }
    }
    this.runs = n;
  }

  wakeAll(): void {
    this.asleep.fill(0);
    this.calm.fill(0);
    this.snapped = false;
    this.stepNo = 0;
  }

  private wake(b: number): void {
    this.asleep[b] = 0;
    this.calm[b] = 0;
  }

  /** Změna dna probudí blok i jeho sousedy. */
  private wakeAround(i: number): void {
    const bx = Math.floor((i % this.nx) / B);
    const by = Math.floor(i / this.nx / B);
    for (let y = Math.max(0, by - 1); y <= Math.min(this.blocksY - 1, by + 1); y++) {
      for (let x = Math.max(0, bx - 1); x <= Math.min(this.blocksX - 1, bx + 1); x++) this.wake(y * this.blocksX + x);
    }
  }

  /** Posunula se hladina od usnutí o víc než 2 % hloubky? */
  private moved(b: number, i: number, r: number): boolean {
    const d = this.depth[i]!;
    const change = this.bed[i]! + d - this.ref[b * RING * RING + r]!;
    return (change < 0 ? -change : change) > MOVED + 0.02 * d;
  }

  private staysAsleep(b: number, k: number): boolean {
    const { nx, ny, blocksX, asleep } = this;
    const x0 = this.x0(b); const x1 = this.x1(b); const y0 = this.y0(b); const y1 = this.y1(b);
    const quiet = (x0 === 0 || asleep[b - 1] === 1) && (x1 >= nx || asleep[b + 1] === 1)
      && (y0 === 0 || asleep[b - blocksX] === 1) && (y1 >= ny || asleep[b + blocksX] === 1) && this.stepNo - this.weatherStep > 4;
    if (quiet && this.stepNo < this.safeUntil[b]!) return true;
    // Soused, který bdí, může přinést změnu.
    if (x0 > 0 && !asleep[b - 1]) for (let y = y0; y < y1; y++) if (this.moved(b, y * nx + x0 - 1, (y - y0 + 1) * RING)) return false;
    if (x1 < nx && !asleep[b + 1]) for (let y = y0; y < y1; y++) if (this.moved(b, y * nx + x1, (y - y0 + 1) * RING + x1 - x0 + 1)) return false;
    if (y0 > 0 && !asleep[b - blocksX]) for (let x = x0; x < x1; x++) if (this.moved(b, (y0 - 1) * nx + x, x - x0 + 1)) return false;
    if (y1 < ny && !asleep[b + blocksX]) for (let x = x0; x < x1; x++) if (this.moved(b, y1 * nx + x, (y1 - y0 + 1) * RING + x - x0 + 1)) return false;
    // Déšť, výpar nebo pramen mění i spící vodu; stačí se podívat občas.
    if (quiet || (this.stepNo + b) % AHEAD === 0) {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (this.moved(b, y * nx + x, (y - y0 + 1) * RING + x - x0 + 1)) return false;
    }
    if (!this.flowing[b]) { if (quiet) this.safeUntil[b] = this.stepNo + AHEAD; return true; }
    if (!this.canReplay(x0, x1, y0, y1, k, 0)) return false;
    // Když všichni kolem spí, mění se hladiny rovnoměrně: co platí teď i za AHEAD kroků, platí i mezitím.
    if (quiet && this.canReplay(x0, x1, y0, y1, k, AHEAD)) this.safeUntil[b] = this.stepNo + AHEAD;
    return true;
  }

  /** Smí se průtoky bloku opakovat i za daný počet kroků? */
  private canReplay(x0: number, x1: number, y0: number, y1: number, k: number, ahead: number): boolean {
    const { nx, ny, bed, depth, qx, qy, net, sea } = this;
    const deep = (i: number): number => (ahead === 0 ? depth[i]! : depth[i]! + ahead * net[i]!);
    for (let y = y0; y < y1; y++) {
      const row = y * nx;
      for (let i = row + x0, end = row + x1; i < end; i++) {
        const d = deep(i);
        if (d + net[i]! < 0) return false;
        const right = qx[i]!;
        const down = qy[i]!;
        if (right !== 0 && right * (bed[i]! + d - bed[i + 1]! - deep(i + 1)) <= 0) return false;
        if (down !== 0 && down * (bed[i]! + d - bed[i + nx]! - deep(i + nx)) <= 0) return false;
      }
    }
    // Hrany přes hranici: směr a dost vody u souseda. Buňka má nejvýš dvě takové hrany, proto polovina hloubky.
    const enough = (i: number, q: number): boolean => q <= 0 || sea[i] === 1 || q * k <= 0.5 * deep(i);
    for (let y = y0; y < y1; y++) {
      if (x0 > 0) {
        const i = y * nx + x0 - 1;
        const q = qx[i]!;
        if (q !== 0 && (q * (bed[i]! + deep(i) - bed[i + 1]! - deep(i + 1)) <= 0 || !enough(i, q))) return false;
      }
      if (x1 < nx && !enough(y * nx + x1, -qx[y * nx + x1 - 1]!)) return false;
    }
    for (let x = x0; x < x1; x++) {
      if (y0 > 0) {
        const i = (y0 - 1) * nx + x;
        const q = qy[i]!;
        if (q !== 0 && (q * (bed[i]! + deep(i) - bed[i + nx]! - deep(i + nx)) <= 0 || !enough(i, q))) return false;
      }
      if (y1 < ny && !enough(y1 * nx + x, -qy[(y1 - 1) * nx + x]!)) return false;
    }
    return true;
  }

  private replay(b: number): void {
    const { nx, depth, net } = this;
    const x0 = this.x0(b); const x1 = this.x1(b); const y1 = this.y1(b);
    for (let y = this.y0(b); y < y1; y++) for (let i = y * nx + x0, end = y * nx + x1; i < end; i++) depth[i]! += net[i]!;
    this.drained += this.toSea[b]!;
    this.fromSea += this.outOfSea[b]!;
  }

  /** Porovná bdící bloky se stavem před oknem a ustálené uspí. */
  private assess(k: number): void {
    const { nx, depth, qx, qy, snapD, snapX, snapY, asleep, calm } = this;
    const still = (now: number, was: number, small: number, part: number): boolean => Math.abs(now - was) <= small + part * Math.abs(now);
    for (let b = 0; b < asleep.length; b++) {
      if (asleep[b]) continue;
      const x0 = this.x0(b); const x1 = this.x1(b); const y1 = this.y1(b);
      let ok = this.snapped;
      for (let y = this.y0(b); y < y1; y++) {
        for (let i = y * nx + x0, end = y * nx + x1; i < end; i++) {
          if (ok && !(still(depth[i]!, snapD[i]!, DEPTH_STILL, 0.005) && still(qx[i]!, snapX[i]!, FLOW_STILL, 0.03) && still(qy[i]!, snapY[i]!, FLOW_STILL, 0.03))) ok = false;
          snapD[i] = depth[i]!;
          snapX[i] = qx[i]!;
          snapY[i] = qy[i]!;
        }
      }
      calm[b] = ok ? calm[b]! + 1 : 0;
    }
    this.snapped = true;
    for (let b = 0; b < asleep.length; b++) if (!asleep[b] && calm[b]! >= CALM_WINDOWS) this.sleep(b, k);
  }

  private sleep(b: number, k: number): void {
    const { nx, ny, qx, qy, px, py, oldX, oldY, sea, net, asleep, blocksX, bed, depth, ref } = this;
    const x0 = this.x0(b); const x1 = this.x1(b); const y0 = this.y0(b); const y1 = this.y1(b);
    let flowing = false;
    // Hranu společnou se spícím sousedem už měnit nejde, soused s ní počítá.
    const settle = (q: Float64Array, p: Float64Array, old: Float64Array, i: number, fixed: boolean): void => {
      if (!fixed && Math.abs(q[i]!) < TINY_FLOW) { q[i] = 0; p[i] = 0; }
      old[i] = p[i]!;
      if (q[i] !== 0) flowing = true;
    };
    const left = x0 > 0 && asleep[b - 1] === 1;
    const right = x1 < nx && asleep[b + 1] === 1;
    const up = y0 > 0 && asleep[b - blocksX] === 1;
    const down = y1 < ny && asleep[b + blocksX] === 1;
    for (let y = y0; y < y1; y++) {
      if (x0 > 0) settle(qx, px, oldX, y * nx + x0 - 1, left);
      for (let x = x0; x < x1; x++) {
        settle(qx, px, oldX, y * nx + x, right && x === x1 - 1);
        settle(qy, py, oldY, y * nx + x, down && y === y1 - 1);
      }
    }
    if (y0 > 0) for (let x = x0; x < x1; x++) settle(qy, py, oldY, (y0 - 1) * nx + x, up);

    let toSea = 0;
    let outOfSea = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * nx + x;
        net[i] = 0;
        if (sea[i]) continue;
        let sum = 0;
        const edge = (out: number, j: number): void => {
          sum -= out;
          if (out !== 0 && sea[j]) { if (out > 0) toSea += out; else outOfSea -= out; }
        };
        if (x + 1 < nx) edge(qx[i]!, i + 1);
        if (x > 0) edge(-qx[i - 1]!, i - 1);
        if (y + 1 < ny) edge(qy[i]!, i + nx);
        if (y > 0) edge(-qy[i - nx]!, i - nx);
        net[i] = sum * k;
      }
    }
    this.toSea[b] = toSea * k * DX * DX;
    this.outOfSea[b] = outOfSea * k * DX * DX;
    for (let y = Math.max(0, y0 - 1); y < Math.min(ny, y1 + 1); y++) {
      for (let x = Math.max(0, x0 - 1); x < Math.min(nx, x1 + 1); x++) {
        const i = y * nx + x;
        ref[b * RING * RING + (y - y0 + 1) * RING + x - x0 + 1] = bed[i]! + depth[i]!;
      }
    }
    asleep[b] = 1;
    this.safeUntil[b] = 0;
    this.flowing[b] = flowing ? 1 : 0;
  }

  // ---------------------------------------------------------------- výpočet bdících pruhů
  // Vlevo i vpravo od pruhu je spící blok nebo kraj mapy; pod ním a nad ním se to může blok od bloku lišit.

  private remember(r: number): void {
    const { nx, px, py, oldX, oldY } = this;
    const x0 = this.x0(this.runFrom[r]!); const x1 = this.x1(this.runTo[r]!); const y1 = this.y1(this.runFrom[r]!);
    for (let y = this.y0(this.runFrom[r]!); y < y1; y++) {
      for (let i = y * nx + x0, end = y * nx + x1; i < end; i++) { oldX[i] = px[i]!; oldY[i] = py[i]!; }
    }
  }

  private accelerateRun(r: number, dt: number): void {
    const from = this.runFrom[r]!; const to = this.runTo[r]!;
    const x0 = this.x0(from); const x1 = this.x1(to); const y0 = this.y0(from); const y1 = this.y1(from);
    this.accelerate(this.qx, this.px, this.oldX, 1, x0, x1 - 1, y0, y1, dt);
    this.accelerate(this.qy, this.py, this.oldY, this.nx, x0, x1, y0, y1 - 1, dt);
    for (let b = from; b <= to; b++) if (this.openBelow(b)) this.accelerate(this.qy, this.py, this.oldY, this.nx, this.x0(b), this.x1(b), y1 - 1, y1, dt);
  }

  private openBelow(b: number): boolean {
    return b + this.blocksX < this.asleep.length && this.asleep[b + this.blocksX] === 0;
  }

  /** Nové průtoky přes hrany jednoho směru; a a b = a + stride jsou sousední buňky. */
  private accelerate(q: Float64Array, p: Float64Array, old: Float64Array, stride: number, x0: number, x1: number, y0: number, y1: number, dt: number): void {
    const { nx, bed, depth, n, pipe } = this;
    const push = (this.gravity * dt) / DX;
    const drag = dt * this.friction;
    const calm = 1 - CALMING * dt;
    for (let y = y0; y < y1; y++) {
      for (let a = y * nx + x0, end = y * nx + x1; a < end; a++) {
        const b = a + stride;
        q[a] = 0;
        p[a] = 0;
        const da = depth[a]!;
        const db = depth[b]!;
        if (da <= 0 && db <= 0) continue;
        const ba = bed[a]!;
        const bb = bed[b]!;
        const drop = ba + da - (bb + db);
        // Výška vody nad vyšším z obou den: přes hradbu či hráz teče jen to, co přesahuje její vršek.
        let flowDepth = (drop > 0 ? ba + da : bb + db) - (ba > bb ? ba : bb);
        if (flowDepth <= MIN_FLOW_DEPTH) continue;
        const tight = pipe[a]! || pipe[b]!;
        if (tight !== 0 && flowDepth > PIPE_HEIGHT) flowDepth = PIPE_HEIGHT;
        // Vyhlazení se sousedními hranami ve směru toku tlumí kmity na mřížce. Krajní buňky mapy jsou moře,
        // takže přesah do vedlejšího řádku čte vždy nulu.
        // Kde soused neproudí (břeh, zeď, čelo vody), bere se vlastní hodnota; jinak by břehy vodu brzdily.
        const own = old[a]!;
        const before = (a >= stride ? old[a - stride]! : 0) || own;
        const after = (b < n ? old[b]! : 0) || own;
        let v = SMOOTH * own + (1 - SMOOTH) * 0.5 * (before + after);
        // Zúženým otvorem teče jen díl spočteného proudu; v paměti zůstal také jen díl, proto se vrací zpět na celek.
        if (tight !== 0) v /= tight;
        v = v * calm + push * (flowDepth < MAX_WAVE_DEPTH ? flowDepth : MAX_WAVE_DEPTH) * drop;
        v /= 1 + (drag * (v < 0 ? -v : v)) / (flowDepth * flowDepth);
        p[a] = v;
        if (v * drop > 0) q[a] = tight !== 0 ? v * tight : v; // proti spádu voda neteče ani setrvačností
      }
    }
  }

  /** Průtok přes hranu ke spícímu sousedovi je daný; bdící buňka si odečte nebo přičte svou stranu. */
  private exchangeWithSleeping(r: number, k: number): void {
    this.sleepingEdges(r, (i, other, q) => {
      const out = q * k;
      if (out === 0 || this.sea[i]) return; // tok do moře si účtuje blok, kterému patří pevnina
      this.depth[i]! -= out;
      if (this.sea[other]) { if (out > 0) this.drained += out * DX * DX; else this.fromSea -= out * DX * DX; }
    });
  }

  /** Projde hrany pruhu se spícími bloky: bdící buňka, spící buňka a průtok směrem ven. */
  private sleepingEdges(r: number, f: (i: number, other: number, out: number) => void): void {
    const { nx, ny, qx, qy, asleep, blocksX } = this;
    const from = this.runFrom[r]!; const to = this.runTo[r]!;
    const x0 = this.x0(from); const x1 = this.x1(to); const y0 = this.y0(from); const y1 = this.y1(from);
    if (x0 > 0) for (let y = y0; y < y1; y++) f(y * nx + x0, y * nx + x0 - 1, -qx[y * nx + x0 - 1]!);
    if (x1 < nx) for (let y = y0; y < y1; y++) f(y * nx + x1 - 1, y * nx + x1, qx[y * nx + x1 - 1]!);
    for (let b = from; b <= to; b++) {
      const end = this.x1(b);
      if (y0 > 0 && asleep[b - blocksX]) for (let x = this.x0(b); x < end; x++) f(y0 * nx + x, (y0 - 1) * nx + x, -qy[(y0 - 1) * nx + x]!);
      if (y1 < ny && asleep[b + blocksX]) for (let x = this.x0(b); x < end; x++) f((y1 - 1) * nx + x, y1 * nx + x, qy[(y1 - 1) * nx + x]!);
    }
  }

  /** Když by z buňky odteklo víc, než v ní je, zmenší se všechny její odtoky stejným poměrem. */
  private limitOutflow(r: number, k: number): void {
    const { nx, depth, scale, sea, qx, qy } = this;
    const x0 = this.x0(this.runFrom[r]!); const x1 = this.x1(this.runTo[r]!); const y1 = this.y1(this.runFrom[r]!);
    // Řádek 0 je vždy moře a jeho poměr je stále 1.
    for (let y = Math.max(1, this.y0(this.runFrom[r]!)); y < y1; y++) {
      const row = y * nx;
      for (let i = row + x0, end = row + x1; i < end; i++) {
        scale[i] = 1;
        const d = depth[i]!;
        if (d <= 0 || sea[i]) continue;
        let out = 0;
        if (qx[i]! > 0) out += qx[i]!;
        if (qy[i]! > 0) out += qy[i]!;
        if (qx[i - 1]! < 0) out -= qx[i - 1]!;
        if (qy[i - nx]! < 0) out -= qy[i - nx]!;
        out *= k;
        if (out > d) scale[i] = d / out;
      }
    }
    // Odtok ke spícím blokům je už odečtený, do poměru nepatří.
    this.sleepingEdges(r, (i) => { if (scale[i] !== 1) scale[i] = this.scaleOf(i, k); });
  }

  /** Poměr pro buňku na hranici se spícím blokem: počítají se jen odtoky k bdícím sousedům. */
  private scaleOf(i: number, k: number): number {
    const { nx, qx, qy, asleep, blocksX } = this;
    const x = i % nx;
    const y = (i - x) / nx;
    const at = (cx: number, cy: number): boolean => asleep[Math.floor(cy / B) * blocksX + Math.floor(cx / B)] === 0;
    let out = 0;
    if (qx[i]! > 0 && at(x + 1, y)) out += qx[i]!;
    if (qy[i]! > 0 && at(x, y + 1)) out += qy[i]!;
    if (qx[i - 1]! < 0 && at(x - 1, y)) out -= qx[i - 1]!;
    if (qy[i - nx]! < 0 && at(x, y - 1)) out -= qy[i - nx]!;
    out *= k;
    return out > this.depth[i]! ? this.depth[i]! / out : 1;
  }

  private moveRun(r: number, k: number): void {
    const from = this.runFrom[r]!; const to = this.runTo[r]!;
    const x0 = this.x0(from); const x1 = this.x1(to); const y1 = this.y1(from);
    for (let y = this.y0(from); y < y1; y++) {
      this.moveRow(this.qx, this.px, 1, y, x0, x1 - 1, k);
      if (y < y1 - 1) this.moveRow(this.qy, this.py, this.nx, y, x0, x1, k);
    }
    for (let b = from; b <= to; b++) if (this.openBelow(b)) this.moveRow(this.qy, this.py, this.nx, y1 - 1, this.x0(b), this.x1(b), k);
  }

  private moveRow(q: Float64Array, p: Float64Array, stride: number, y: number, x0: number, x1: number, k: number): void {
    const row = y * this.nx;
    for (let i = row + x0, end = row + x1; i < end; i++) if (q[i] !== 0) this.move(q, p, i, i + stride, k);
  }

  private move(q: Float64Array, p: Float64Array, a: number, b: number, k: number): void {
    const up = q[a]! > 0 ? a : b;
    const down = up === a ? b : a;
    q[a]! *= this.scale[up]!;
    p[a] = q[a]!;
    const amount = (q[a]! > 0 ? q[a]! : -q[a]!) * k;
    if (this.sea[up]) {
      if (!this.sea[down]) { this.fromSea += amount * DX * DX; this.depth[down]! += amount; }
      return;
    }
    // Zaokrouhlení nesmí vytvořit zápornou hloubku.
    const taken = amount < this.depth[up]! ? amount : this.depth[up]!;
    this.depth[up]! -= taken;
    if (this.sea[down]) this.drained += taken * DX * DX;
    else this.depth[down]! += taken;
  }
}
