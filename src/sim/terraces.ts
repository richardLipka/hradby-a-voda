import type { CropRule } from './rules';
import { terraced } from './fieldItems';

/**
 * Rozvržení teras a pěšin na polích. Počítá se pro celou mapu najednou a jen ze sousednosti buněk, takže stejně funguje na čtvercích
 * i na křivé síti. Každá buňka má vlastní souřadnice: strana 0 je nahoře, 1 vpravo, 2 dole, 3 vlevo; roh k leží na začátku strany k.
 */
export interface FieldNet {
  /** Buňky s polem vzestupně. */ cells: readonly number[];
  crop(t: number): CropRule;
  /** Výšky čtyř rohů. */ corners(t: number): readonly number[];
  /** Stejné pole za stranou k: jeho číslo a strana, kterou se do něj vejde. */ next(t: number, k: number): { t: number; f: number } | null;
}
export interface Plot {
  /** Osa řádků: 0 = od strany 3 ke straně 1, 1 = od strany 0 ke straně 2. */ axis: 0 | 1;
  slope: boolean;
  /** Kterým směrem napříč řádky svah klesá; na rovině 1. */ down: 1 | -1;
  /** Na které straně vede pěšina: ve svahu na konci řádků, na rovině podél nich. */ path: -1 | 0 | 1;
  /** Na rovině: na kterém konci řádků vede pěšina, která je protíná. */ cross: -1 | 0 | 1;
}

/** Od jakého součtu sklonů v okolí se staví terasa. */
const TERRACED = 0.08;
/** Šířka pěšiny a výška půdy nad terénem. */
export const [PATH, OVER] = [0.24, 0.012];
/** Po kolika buňkách vede pěšina do svahu nebo mezi řádky a po kolika na rovině napříč řádky. */
const [EVERY, CROSS] = [2, 4];
/** Jak daleko od středu řádku vedou v citrusové zahradě kamenné cestičky a jejich poloviční šířka. */
export const [LANE, LANE_W] = [0.28, 0.065];
/** Kolik stupňů má buňka ve svahu. */
export const stepsOf = (crop: CropRule): number => (crop.look === 'vineyard' ? 2 : 1);

/** Otočení souřadnic souseda vůči buňce: strana e buňky je u něj strana (e + r) % 4. */
const turn = (k: number, f: number): number => (f - k + 6) % 4;

export class Terraces {
  readonly plots = new Map<number, Plot>();
  constructor(readonly net: FieldNet) {
    const { cells } = net;
    const grade = new Map(cells.map((t) => { const [a, b, d, e] = net.corners(t) as [number, number, number, number]; return [t, [(b + d - a - e) / 2, (e + d - a - b) / 2] as const]; }));
    const side = (t: number, k: number): number => { const [a, b] = grade.get(t)!; return k === 1 ? a : k === 2 ? b : k === 3 ? -a : -b; };
    // Sklon se bere i z okolí, aby rovný stupeň uprostřed svahu neměl řádky napříč.
    const score = new Map<number, number>();
    const sums = new Map<number, { slope: boolean; d: [number, number] }>();
    for (const t of cells) {
      const seen = new Map([[t, 0]]);
      let ring: [number, number][] = [[t, 0]];
      let [p, q, dp, dq] = [0, 0, 0, 0];
      for (let n = 0; n <= 2; n++) {
        const after: [number, number][] = [];
        for (const [c, r] of ring) {
          const [a, b, w] = [side(c, (1 + r) % 4), side(c, (2 + r) % 4), n === 0 ? 4 : 1];
          p += Math.abs(a) * w; q += Math.abs(b) * w; dp += a * w; dq += b * w;
          if (n < 2) for (let e = 0; e < 4; e++) { const o = net.next(c, (e + r) % 4); if (o && !seen.has(o.t)) { const k = turn(e, o.f); seen.set(o.t, k); after.push([o.t, k]); } }
        }
        ring = after;
      }
      sums.set(t, { slope: Math.max(p, q) > TERRACED, d: [dp, dq] });
      score.set(t, p + q > 0 ? (p - q) / (p + q) : 0);
    }
    // Řádky se srovnají se sousedy, jinak by se na šikmém svahu střídaly buňku od buňky.
    for (let pass = 0; pass < 3; pass++) {
      const old = new Map(score);
      for (const t of cells) {
        let [sum, n] = [0, 0];
        for (let k = 0; k < 4; k++) { const o = net.next(t, k); if (o && sums.get(o.t)!.slope) { sum += old.get(o.t)! * (turn(k, o.f) % 2 ? -1 : 1); n++; } }
        if (n > 0) score.set(t, old.get(t)! * 0.5 + (sum / n) * 0.5);
      }
    }
    // Souvislé pole dostane jednu síť souřadnic, podle ní na sebe pěšiny v sousedních řádcích navazují.
    const chart = new Map<number, { x: number; y: number; r: number }>();
    for (const first of cells) {
      if (chart.has(first)) continue;
      const part = [first];
      chart.set(first, { x: 0, y: 0, r: 0 });
      let [x0, x1, y0, y1] = [0, 0, 0, 0];
      for (const t of part) {
        const { x, y, r } = chart.get(t)!;
        for (let e = 0; e < 4; e++) {
          const o = net.next(t, (e + r) % 4);
          if (!o || chart.has(o.t)) continue;
          const c = { x: x + [0, 1, 0, -1][e]!, y: y + [-1, 0, 1, 0][e]!, r: turn(e, o.f) };
          chart.set(o.t, c); part.push(o.t);
          [x0, x1, y0, y1] = [Math.min(x0, c.x), Math.max(x1, c.x), Math.min(y0, c.y), Math.max(y1, c.y)];
        }
      }
      // Na rovině vedou řádky podél delší strany pole.
      const along = y1 - y0 > x1 - x0 ? 1 : 0;
      for (const t of part) {
        const c = chart.get(t)!;
        const { slope, d } = sums.get(t)!;
        const axis = ((slope ? score.get(t)! > 0 : (along + c.r) % 2 === 1) ? 1 : 0) as 0 | 1;
        const own = grade.get(t)![axis === 0 ? 1 : 0];
        const fall = Math.abs(own) > 0.05 ? own : d[axis === 0 ? 1 : 0];
        /** Pěšina po n buňkách podél osy a, vždy na straně bližší začátku pole. */
        const every = (a: 0 | 1, n: number): -1 | 0 | 1 => {
          const inX = (a + c.r) % 2 === 0;
          const i = inX ? c.x - x0 : c.y - y0;
          const k = ((inX ? 3 : 0) + c.r) % 4;
          return i > 0 && i % n === 0 && net.next(t, k) ? (k === 1 || k === 2 ? 1 : -1) : 0;
        };
        const plain = !terraced(net.crop(t));
        this.plots.set(t, { axis, slope, down: slope && fall > 0 ? -1 : 1, path: plain ? 0 : every((slope ? axis : 1 - axis) as 0 | 1, EVERY), cross: plain || slope ? 0 : every(axis, CROSS) });
      }
    }
  }

  /** Bod buňky: u podél řádků, v ze svahu dolů, obojí od −0,5 do 0,5. */
  point(t: number, u: number, v: number): [number, number] { const { axis, down } = this.plots.get(t)!; return axis === 0 ? [0.5 + u, 0.5 + v * down] : [0.5 + v * down, 0.5 + u]; }
  ground(t: number, u: number, v: number): number {
    const [a, b, d, e] = this.net.corners(t) as [number, number, number, number];
    const [p, q] = this.point(t, u, v);
    return (a * (1 - p) + b * p) * (1 - q) + (e * (1 - p) + d * p) * q;
  }
  steps(t: number): number { return this.plots.get(t)!.slope ? stepsOf(this.net.crop(t)) : 1; }
  /** Výška stupně i; terén z něj nikde nevykukuje. */
  level(t: number, u: number, i = 0): number {
    const n = this.steps(t);
    return Math.max(this.ground(t, u, -0.5 + i / n), this.ground(t, u, -0.5 + (i + 1) / n)) + OVER;
  }
  /** Vede v místě u schodiště? */
  stairs(t: number, u: number): boolean { const { slope, path } = this.plots.get(t)!; return slope && path !== 0 && u * path > 0.5 - PATH; }
  /** Vršek pole v místě: stupeň, schodiště nebo rovná půda. */
  top(t: number, u: number, v: number): number {
    if (!this.plots.get(t)!.slope || this.stairs(t, u)) return this.ground(t, u, v) + OVER;
    const n = this.steps(t);
    return this.level(t, u, Math.min(n - 1, Math.max(0, Math.floor((v + 0.5) * n))));
  }
  /** Strana buňky, na kterou míří u nebo v. */
  sideOf(t: number, d: 'u' | 'v', s: number): number { const { axis, down } = this.plots.get(t)!; const q = d === 'u' ? axis === 1 : axis === 0; const plus = (d === 'u' ? s : s * down) > 0; return q ? (plus ? 2 : 0) : plus ? 1 : 3; }

  /** Co je hned za okrajem v místě (u, v): buňka stejného pole a totéž místo v jejích souřadnicích; null = pole tu končí. */
  beyond(t: number, d: 'u' | 'v', s: number, w: number): { t: number; u: number; v: number } | null {
    const k = this.sideOf(t, d, s);
    const o = this.net.next(t, k);
    if (!o) return null;
    const [p, q] = d === 'u' ? this.point(t, s / 2, w) : this.point(t, w, s / 2);
    // Obě buňky obcházejí společnou stranu proti sobě.
    const a = 1 - (k === 0 ? p : k === 1 ? q : k === 2 ? 1 - p : 1 - q);
    const [x, y] = o.f === 0 ? [a, 0] : o.f === 1 ? [1, a] : o.f === 2 ? [1 - a, 1] : [0, 1 - a];
    const { axis, down } = this.plots.get(o.t)!;
    return axis === 0 ? { t: o.t, u: x - 0.5, v: (y - 0.5) * down } : { t: o.t, u: y - 0.5, v: (x - 0.5) * down };
  }
  /** Výška sousedova pole hned za okrajem. */
  across(t: number, d: 'u' | 'v', s: number, w: number): number | null { const o = this.beyond(t, d, s, w); return o && this.top(o.t, o.u, o.v); }
  /** Pokračuje řádek za koncem s bez přerušení? */
  joined(t: number, s: number): boolean {
    const [a, o] = [this.plots.get(t)!, this.beyond(t, 'u', s, 0)];
    if (!o || this.plots.get(o.t)!.slope !== a.slope || Math.abs(o.v) > 0.01 || (a.slope ? a.path === s || this.stairs(o.t, o.u) : a.cross === s)) return false;
    return Math.abs(this.top(o.t, o.u, 0) - this.top(t, s / 2, 0)) < 0.06;
  }
  /** Dojde tudy k okraji cesta: schodiště, nebo kamenná cestička? */
  walk(t: number, u: number, v: number): boolean {
    if (!this.plots.get(t)!.slope) return false;
    if (this.stairs(t, u)) return true;
    return Math.abs(u) > 0.49 && this.net.crop(t).look === 'citrus' && Math.abs(Math.abs(v) - LANE) < LANE_W;
  }
  /** Všechno, na čem závisí vzhled buňky; když se nezmění, nemusí se kreslit znovu. */
  sign(t: number): string {
    const p = this.plots.get(t);
    if (!p) return '';
    let s = `${p.axis}${p.slope ? 1 : 0}${p.down}${p.path}${p.cross}`;
    for (const d of ['u', 'v'] as const) for (const e of [-1, 1]) { s += `;${this.net.next(t, this.sideOf(t, d, e))?.t ?? ''}`; for (const w of [-0.49, -LANE, 0, LANE, 0.49]) { const o = this.beyond(t, d, e, w); s += `,${o ? Math.round(this.top(o.t, o.u, o.v) * 100) + (this.walk(o.t, o.u, o.v) ? 'w' : '') : ''}`; } }
    return s;
  }
}
/** Pole na čtverci mapy v rozvržení: jeho číslo a otočení mapy vůči němu (strana e mapy = strana (e + rot) % 4 buňky). */
export interface Fields { terraces: Terraces; cell(tile: number): { t: number; rot: number } }
