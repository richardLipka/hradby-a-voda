import { DX, SUB } from '../sim/constants';
import { bevelHeight, isQuay, onBevel } from '../sim/quays';
import type { World } from '../sim/world';

/**
 * Z buněk vody spočítá plochu hladiny. Nezávisí na Three.js, takže jde testovat.
 *
 * Každý roh buňky dostane vlastní výšku z buněk, které se v něm stýkají a nedělí je hradba:
 *  - v jezeře je hladina vodorovná a zajede až pod svah břehu, kde ji terén přesně ořízne,
 *  - na svahu jde rovnoběžně s terénem šikmo dolů a na okraji se zúží k zemi,
 *  - u hradby dosáhne až ke zdi, ale jen na té straně, kde voda opravdu je.
 *
 * Mapa je rozdělená na bloky a každý má v polích své pevné místo. Přepočítají se jen bloky, kde se voda od
 * posledního kreslení viditelně změnila, a jejich sousedé. Nevyužitá místa mají nulovou velikost.
 */

/** Tenčí vrstva se nekreslí (jen mokrá zem). */
export const VISIBLE = 0.004;
/** O kolik stěna hradby přesahuje řadu svých buněk; vodopád přes hradbu musí téct před ní. */
/** Jak hluboko pod zeď sahá hladina; polovina nejtenčí zdi i na šikmo ji zakryje. */
const UNDER = 0.06;
const FACE = 0.1;
/** Hrana bloku v buňkách. */
const B = 10;
/** Menší změnu hloubky na obraze nejde poznat. */
const SAME_DEPTH = 5e-4;

export class WaterSurface {
  readonly pos: Float32Array;
  /** Hloubka, rychlost, tok x, tok z. */
  readonly data: Float32Array;
  readonly index: Uint32Array;
  /** Kolik čtyřúhelníků od začátku polí se kreslí. */
  quads = 0;
  /** Bloky přepsané při posledním update; jen ty se musí poslat grafické kartě. */
  readonly changed: number[] = [];
  /** Začátek místa každého bloku (v čtyřúhelnících), poslední prvek je konec. */
  readonly start: Int32Array;
  private readonly used: Int32Array;
  private readonly bx: number;
  private readonly by: number;
  private readonly dirty: Uint8Array;
  private readonly shown: Float32Array;
  private readonly shownX: Float32Array;
  private readonly shownY: Float32Array;
  private all = true;
  private at = 0;
  private limit = 0;
  private readonly capacity: number;
  private readonly nx: number;
  private readonly ny: number;
  /** Výška terénu v rozích buněk. */
  private readonly corner: Float64Array;
  private readonly solid: Uint8Array;
  /** 1 = voda, 2 = stavba trčící z vody (překážka), 3 = tenká voda na vršku stavby. */
  private readonly kind: Uint8Array;
  /** Rohy bez překážky mají pro všechny čtyři buňky stejný výsledek; stačí je počítat jednou. */
  private readonly cache: Float32Array;
  private readonly cached: Int32Array;
  private stamp = 0;
  private readonly u: Float32Array;
  private readonly v: Float32Array;

  // výsledek posledního volání cornerHeight
  private cDepth = 0;
  private cU = 0;
  private cV = 0;

  /** Výška nábřeží, na kterém buňka leží; mimo nábřeží −∞. */
  private readonly deck: Float64Array;

  /**
   * zem = jen to ze světa, co hladina potřebuje, takže ji umí nakreslit i křivá síť.
   * Ta mřížku posune a zdi pozná po buňkách, protože v nich leží šikmo; hladina pod ně pak musí zajet hlouběji.
   */
  constructor(private readonly world: World, private readonly sit?: { x0: number; z0: number; pod: number; jeZed: (i: number) => boolean }) {
    this.nx = world.water.nx;
    this.ny = world.water.ny;
    const n = world.water.n;
    this.capacity = 2 * n + 6000;
    this.bx = Math.ceil(this.nx / B);
    this.by = Math.ceil(this.ny / B);
    this.start = new Int32Array(this.bx * this.by + 1);
    this.used = new Int32Array(this.bx * this.by);
    this.dirty = new Uint8Array(this.bx * this.by);
    this.shown = new Float32Array(n);
    this.shownX = new Float32Array(n);
    this.shownY = new Float32Array(n);
    this.pos = new Float32Array(this.capacity * 12);
    this.data = new Float32Array(this.capacity * 16);
    this.index = new Uint32Array(this.capacity * 6);
    for (let q = 0; q < this.capacity; q++) this.index.set([q * 4, q * 4 + 3, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 1], q * 6);
    this.corner = new Float64Array((this.nx + 1) * (this.ny + 1));
    this.cache = new Float32Array(this.corner.length * 4);
    this.cached = new Int32Array(this.corner.length);
    this.solid = new Uint8Array(n);
    this.deck = new Float64Array(n);
    this.kind = new Uint8Array(n);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.refreshTerrain();
  }

  /** Volá se po změně terénu nebo staveb. */
  refreshTerrain(): void {
    const { nx, ny, world } = this;
    for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) this.corner[y * (nx + 1) + x] = world.ground(x * DX, y * DX);
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        const i = y * nx + x;
        // Široká šikmá zeď zasahuje i do vedlejších čtverců, proto rozhoduje jen výška dna.
        this.solid[i] = world.water.bed[i]! > world.ground((x + 0.5) * DX, (y + 0.5) * DX) + 0.02 ? 1 : 0;
      }
    }
    // Hrana nábřeží je kolmá: hladina pod ní a voda na něm spolu nesouvisí.
    this.deck.fill(-Infinity);
    world.quays.forEach((_, t) => {
      const [tx, ty] = [t % world.w, Math.floor(t / world.w)];
      const bevel = world.bevels[t]!;
      if (!isQuay(world, tx, ty) && bevel === 0) return;
      const h = bevel ? bevelHeight(world, tx, ty) : world.corners(tx, ty)[0];
      for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) if (!bevel || onBevel(bevel, (i + 0.5) * DX, (j + 0.5) * DX)) this.deck[(ty * SUB + j) * nx + tx * SUB + i] = h;
      for (let j = 0; j <= SUB; j++) for (let i = 0; i <= SUB; i++) {
        if (!bevel && i > 0 && j > 0 && i < SUB && j < SUB) continue;
        const [px, py] = [tx + i * DX, ty + j * DX];
        const e = 1e-4;
        this.corner[(ty * SUB + j) * (nx + 1) + tx * SUB + i] = Math.min(...[-e, e].flatMap((a) => [-e, e].map((b) => world.ground(px + a, py + b))));
      }
    });
    // Buňka vody potřebuje jeden čtyřúhelník, přepad přes stavbu až pět.
    let at = 0;
    for (let b = 0; b < this.used.length; b++) {
      this.start[b] = at;
      let need = 0;
      this.each(b, (i) => { need += this.solid[i] ? 5 : 1; });
      at = Math.min(this.capacity, at + need);
    }
    this.start[this.used.length] = at;
    this.pos.fill(0);
    this.used.fill(0);
    this.quads = at;
    this.all = true;
  }

  private each(b: number, f: (i: number, x: number, y: number) => void): void {
    const x0 = (b % this.bx) * B; const y0 = Math.floor(b / this.bx) * B;
    const x1 = Math.min(this.nx, x0 + B); const y1 = Math.min(this.ny, y0 + B);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) f(y * this.nx + x, x, y);
  }

  /** Najde bloky, kde se voda viditelně změnila; přidá i sousedy, protože sdílejí rohy. */
  private findChanged(): void {
    const { changed, dirty, bx, by, nx, ny, shown, shownX, shownY } = this;
    const { depth, qx, qy } = this.world.water;
    changed.length = 0;
    if (this.all) { for (let b = 0; b < dirty.length; b++) changed.push(b); this.all = false; return; }
    dirty.fill(0);
    const flowMoved = (now: number, was: number): boolean => Math.abs(now - was) > 1e-3 + 0.05 * Math.abs(was);
    for (let b = 0; b < dirty.length; b++) {
      const cx = b % bx; const cy = Math.floor(b / bx);
      const x0 = cx * B; const x1 = Math.min(nx, x0 + B); const y1 = Math.min(ny, cy * B + B);
      let moved = false;
      for (let y = cy * B; y < y1 && !moved; y++) {
        for (let i = y * nx + x0, end = y * nx + x1; i < end; i++) {
          const d = depth[i]!; const s = shown[i]!;
          if (Math.abs(d - s) > SAME_DEPTH || (d > VISIBLE) !== (s > VISIBLE) || (d > VISIBLE && (flowMoved(qx[i]!, shownX[i]!) || flowMoved(qy[i]!, shownY[i]!)))) { moved = true; break; }
        }
      }
      if (!moved) continue;
      for (let y = Math.max(0, cy - 1); y <= Math.min(by - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(bx - 1, cx + 1); x++) dirty[y * bx + x] = 1;
    }
    for (let b = 0; b < dirty.length; b++) if (dirty[b]) changed.push(b);
  }

  update(): void {
    const { nx, ny, kind, solid, u, v } = this;
    const { bed, depth, qx, qy } = this.world.water;
    this.findChanged();
    this.stamp++;

    for (const block of this.changed) {
      this.each(block, (i, x, y) => {
        this.shown[i] = depth[i]!;
        this.shownX[i] = qx[i]!;
        this.shownY[i] = qy[i]!;
        const wet = depth[i]! > VISIBLE;
        kind[i] = wet ? 1 : 0;
        if (solid[i]) {
          kind[i] = 2;
          if (wet) {
            // Stavba je zatopená, když je hladina ve všech sousedech nad jejím vrškem; jinak přes ni jen přetéká.
            let under = true;
            for (const j of [x > 0 ? i - 1 : i, x + 1 < nx ? i + 1 : i, y > 0 ? i - nx : i, y + 1 < ny ? i + nx : i]) {
              if (bed[j]! + depth[j]! < bed[i]!) under = false;
            }
            kind[i] = under ? 1 : 3;
          }
        }
        if (wet) {
          const d = 2 * Math.max(depth[i]!, 0.03);
          u[i] = ((x > 0 ? qx[i - 1]! : 0) + qx[i]!) / d;
          v[i] = ((y > 0 ? qy[i - nx]! : 0) + qy[i]!) / d;
        }
      });
    }

    for (const block of this.changed) {
      this.at = this.start[block]!;
      this.limit = this.start[block + 1]!;
      this.each(block, (i, x, y) => {
        if (kind[i] === 1) this.cell(x, y, NaN);
        else if (kind[i] === 3) this.overflow(x, y, i);
        else if (kind[i] === 2) this.underWall(x, y);
        else if (kind[i] === 0) {
          const level = this.neighbourLevel(x, y);
          if (level > -1e8) this.cell(x, y, level);
        }
      });
      const now = this.at - this.start[block]!;
      if (now < this.used[block]!) this.pos.fill(0, this.at * 12, (this.start[block]! + this.used[block]!) * 12);
      this.used[block] = now;
    }
  }

  private wetAt(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.nx && y < this.ny && this.kind[y * this.nx + x] === 1;
  }

  /** Navazuje hladina dvou buněk? Přes hranu nábřeží jen tehdy, když ji voda celou zalila. */
  private meets(i: number, j: number): boolean {
    if (this.deck[i] === this.deck[j]) return true;
    const { water } = this.world;
    return this.kind[i] === 1 && this.kind[j] === 1 && Math.abs(water.surface(i) - water.surface(j)) < 0.05;
  }

  private blocked(x: number, y: number): boolean {
    return x < 0 || y < 0 || x >= this.nx || y >= this.ny || this.kind[y * this.nx + x]! >= 2;
  }

  /** Průměrná hladina kolem suché buňky; přes hradbu se nedívá. */
  private neighbourLevel(x: number, y: number): number {
    let s = 0;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx === 0 && dy === 0) || !this.wetAt(x + dx, y + dy)) continue;
        if (!this.meets(y * this.nx + x, (y + dy) * this.nx + x + dx)) continue;
        if (dx !== 0 && dy !== 0 && this.blocked(x + dx, y) && this.blocked(x, y + dy)) continue;
        s += this.world.water.surface((y + dy) * this.nx + x + dx);
        n++;
      }
    }
    return n > 0 ? s / n : -1e9;
  }

  /**
   * Výška hladiny v rohu (vx, vy) z pohledu buňky (x, y). Obejde čtyři buňky kolem rohu na obě strany,
   * dokud nenarazí na překážku, takže voda z druhé strany hradby výsledek neovlivní.
   */
  private cornerHeight(x: number, y: number, vx: number, vy: number): number {
    const { nx, kind, corner } = this;
    const c = vy * (nx + 1) + vx;
    if (this.cached[c] === this.stamp) {
      this.cDepth = this.cache[c * 4 + 1]!;
      this.cU = this.cache[c * 4 + 2]!;
      this.cV = this.cache[c * 4 + 3]!;
      return this.cache[c * 4]!;
    }
    const { bed, depth } = this.world.water;
    let sumH = 0; let sumD = 0; let minD = Infinity; let top = -Infinity; let n = 0;
    let lowDry = Infinity; let highDry = -Infinity; let u = 0; let v = 0;
    const ox = vx * 2 - 1 - x; // protější buňka v rohu
    const oy = vy * 2 - 1 - y;
    const inX = ox >= 0 && ox < nx;
    const inY = oy >= 0 && oy < this.ny;
    const own = y * nx + x;
    const a = inX && kind[y * nx + ox]! < 2 && this.meets(own, y * nx + ox);
    const b = inY && kind[oy * nx + x]! < 2 && this.meets(own, oy * nx + x);
    const d = (a || b) && inX && inY && kind[oy * nx + ox]! < 2 && this.meets(own, oy * nx + ox);
    for (let k = 0; k < 4; k++) {
      if ((k === 1 && !a) || (k === 2 && !b) || (k === 3 && !d)) continue;
      const i = (k & 2 ? oy : y) * nx + (k & 1 ? ox : x);
      if (kind[i] === 1) {
        const dep = depth[i]!;
        const h = bed[i]! + dep;
        sumH += h; sumD += dep; n++;
        if (dep < minD) minD = dep;
        if (h > top) top = h;
        u += this.u[i]!;
        v += this.v[i]!;
      } else {
        if (bed[i]! < lowDry) lowDry = bed[i]!;
        if (bed[i]! > highDry) highDry = bed[i]!;
      }
    }
    const open = a && b && d;
    if (n === 0) return NaN;
    this.cU = u / n;
    this.cV = v / n;

    const ground = Math.max(this.deck[own]!, corner[vy * (nx + 1) + vx]!);
    let h = sumH / n;
    const shore = highDry >= h; // vedle je suchý břeh vyšší než hladina: hladina pokračuje vodorovně do něj
    if (lowDry < h - 1e-3) h = Math.min(h, ground + sumD / n); // čelo či bok tenkého proudu: drží se terénu
    // Přepad přes hranu svahu: hladina nesmí zajet pod hranu, přes kterou voda opravdu teče.
    if (!shore && top > ground) h = Math.max(h, ground + Math.min(minD, 0.05));
    this.cDepth = Math.max(0, h - ground);
    if (open) {
      this.cached[c] = this.stamp;
      this.cache[c * 4] = h;
      this.cache[c * 4 + 1] = this.cDepth;
      this.cache[c * 4 + 2] = this.cU;
      this.cache[c * 4 + 3] = this.cV;
    }
    return h;
  }

  private cell(x: number, y: number, dryLevel: number): void {
    const xs = [x, x + 1, x + 1, x];
    const ys = [y, y, y + 1, y + 1];
    const q = this.at;
    if (q >= this.limit) return;
    this.at++;
    const hs = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const h = this.cornerHeight(x, y, xs[k]!, ys[k]!);
      hs[k] = h;
      if (!Number.isNaN(h)) this.vertex(q * 4 + k, xs[k]! * DX, h, ys[k]! * DX, this.cDepth, this.cU, this.cV);
    }
    for (let k = 0; k < 4; k++) {
      if (!Number.isNaN(hs[k]!)) continue;
      // Vnější roh suché buňky převezme výšku od vedlejšího rohu u vody, takže okraj navazuje i na svahu.
      // Pak buď zajede do břehu, nebo se přitiskne k zemi.
      const l = hs[(k + 3) % 4]!;
      const r = hs[(k + 1) % 4]!;
      const level = !Number.isNaN(l) && !Number.isNaN(r) ? (l + r) / 2 : !Number.isNaN(l) ? l : !Number.isNaN(r) ? r : Number.isNaN(hs[(k + 2) % 4]!) ? dryLevel : hs[(k + 2) % 4]!;
      const h = Math.min(level, Math.max(this.deck[y * this.nx + x]!, this.corner[ys[k]! * (this.nx + 1) + xs[k]!]!) - 0.01);
      this.vertex(q * 4 + k, xs[k]! * DX, h, ys[k]! * DX, 0, 0, 0);
    }
  }

  /** Tenká zeď je užší než buňka, proto se hladina protáhne kousek pod ni z každé strany, kde stojí voda. */
  private underWall(x: number, y: number): void {
    if (this.sit ? !this.sit.jeZed(y * this.nx + x) : this.world.structureAt(Math.floor(x * DX + 1e-6), Math.floor(y * DX + 1e-6))?.type !== 'wall') return;
    const under = this.sit?.pod ?? UNDER;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      if (!this.wetAt(x + dx, y + dy) || this.at >= this.limit) continue;
      const q = this.at++;
      for (let k = 0; k < 4; k++) {
        const [cx, cy] = [k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0];
        // Roh hrany, od které se hladina protahuje; druhé dva jsou posunuté pod zeď ve stejné výšce.
        const [ex, ey] = [dx === 0 ? cx : dx > 0 ? 1 : 0, dy === 0 ? cy : dy > 0 ? 1 : 0];
        const h = this.cornerHeight(x + dx, y + dy, x + ex, y + ey);
        // Pruhy ze dvou sousedních stran se v rohu nesmějí překrýt, průhledná voda by tam byla dvojitá.
        const px = dx === 0 ? (x + cx) * DX + (cx === 1 ? (this.wetAt(x + 1, y) ? -under : 0) : this.wetAt(x - 1, y) ? under : 0) : (x + ex) * DX - (cx === ex ? 0 : dx * under);
        const py = dy === 0 ? (y + cy) * DX : (y + ey) * DX - (cy === ey ? 0 : dy * under);
        this.vertex(q * 4 + k, px, h, py, this.cDepth, this.cU, this.cV);
      }
    }
  }

  /** Voda přetékající přes vršek hradby a vodopád po její stěně. */
  private overflow(x: number, y: number, i: number): void {
    const { bed, depth } = this.world.water;
    const h = bed[i]! + depth[i]!;
    const d = depth[i]!;
    const x0 = x * DX; const x1 = x0 + DX; const y0 = y * DX; const y1 = y0 + DX;
    const e = FACE;
    const put = (p: [number, number, number][], speed: number): void => {
      if (this.at >= this.limit) return;
      const q = this.at++;
      p.forEach((c, k) => this.vertex(q * 4 + k, c[0], c[1], c[2], d, speed, 0));
    };
    const falls = (nx: number, ny: number): number | null => {
      if (nx < 0 || ny < 0 || nx >= this.nx || ny >= this.ny) return null;
      const j = ny * this.nx + nx;
      return this.solid[j] || bed[j]! + depth[j]! > h - 0.12 ? null : bed[j]! + Math.max(0, depth[j]! - 0.01);
    };
    const e1 = falls(x + 1, y); const e3 = falls(x - 1, y); const e2 = falls(x, y + 1); const e4 = falls(x, y - 1);
    // Šikmá hradba: vodopád vede rovnoběžně se stěnou, ne po schodech buněk.
    const sx = (e1 === null ? 0 : 1) - (e3 === null ? 0 : 1);
    const sy = (e2 === null ? 0 : 1) - (e4 === null ? 0 : 1);
    if (sx !== 0 && sy !== 0) {
      const mx = x0 + DX / 2; const my = y0 + DX / 2;
      const off = 0.145;
      const nX = sx * off; const nY = sy * off; // kolmo ke stěně, těsně před ni
      const tX = -sy * sx * nX * (DX / 2 / off); const tY = sy * sx * nY * (DX / 2 / off);
      const low = Math.min((sx > 0 ? e1 : e3)!, (sy > 0 ? e2 : e4)!);
      put([[mx - nX - tX, h, my - nY - tY], [mx - nX + tX, h, my - nY + tY], [mx + nX + tX, h, my + nY + tY], [mx + nX - tX, h, my + nY - tY]], Math.hypot(this.u[i]!, this.v[i]!));
      put([[mx + nX - tX, h, my + nY - tY], [mx + nX + tX, h, my + nY + tY], [mx + nX + tX, low, my + nY + tY], [mx + nX - tX, low, my + nY - tY]], 3);
      return;
    }
    const ax = e3 === null ? x0 : x0 - e; const bx = e1 === null ? x1 : x1 + e;
    const ay = e4 === null ? y0 : y0 - e; const by = e2 === null ? y1 : y1 + e;
    put([[ax, h, ay], [bx, h, ay], [bx, h, by], [ax, h, by]], Math.hypot(this.u[i]!, this.v[i]!));
    if (e1 !== null) put([[bx, h, ay], [bx, e1, ay], [bx, e1, by], [bx, h, by]], 3);
    if (e3 !== null) put([[ax, h, by], [ax, e3, by], [ax, e3, ay], [ax, h, ay]], 3);
    if (e2 !== null) put([[bx, h, by], [bx, e2, by], [ax, e2, by], [ax, h, by]], 3);
    if (e4 !== null) put([[ax, h, ay], [ax, e4, ay], [bx, e4, ay], [bx, h, ay]], 3);
  }

  private vertex(k: number, x: number, h: number, z: number, depth: number, u: number, v: number): void {
    this.pos[k * 3] = this.sit ? x + this.sit.x0 : x;
    this.pos[k * 3 + 1] = h;
    this.pos[k * 3 + 2] = this.sit ? z + this.sit.z0 : z;
    this.data[k * 4] = depth;
    this.data[k * 4 + 1] = Math.sqrt(u * u + v * v);
    this.data[k * 4 + 2] = u;
    this.data[k * 4 + 3] = v;
  }

  /** Směr a rychlost toku ve čtverci pro šipku, nebo null, když voda stojí. */
  arrow(tx: number, ty: number): { x: number; y: number; h: number; u: number; v: number; slope: number; speed: number } | null {
    const { bed, depth } = this.world.water;
    let n = 0; let u = 0; let v = 0; let sx = 0; let sy = 0; let sh = 0; let sd = 0;
    const cells: [number, number, number][] = [];
    for (let cy = ty * SUB; cy < (ty + 1) * SUB; cy++) {
      for (let cx = tx * SUB; cx < (tx + 1) * SUB; cx++) {
        const i = cy * this.nx + cx;
        if (this.kind[i] !== 1 || this.world.water.sea[i]) continue;
        const h = bed[i]! + depth[i]!;
        const px = (cx + 0.5) * DX; const py = (cy + 0.5) * DX;
        cells.push([px, py, h]);
        n++; u += this.u[i]!; v += this.v[i]!; sx += px; sy += py; sh += h; sd += depth[i]!;
      }
    }
    if (n < 3 || sd / n < 0.018) return null;
    u /= n; v /= n; sx /= n; sy /= n; sh /= n;
    const speed = Math.hypot(u, v);
    if (speed < 0.06) return null;
    let num = 0; let den = 1e-9;
    for (const [px, py, h] of cells) {
      const s = ((px - sx) * u + (py - sy) * v) / speed;
      num += s * (h - sh);
      den += s * s;
    }
    return { x: sx, y: sy, h: sh, u: u / speed, v: v / speed, slope: num / den, speed };
  }
}
