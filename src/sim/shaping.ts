import { MAX_LEVEL, MIN_LEVEL, OUTER_LEVEL } from './constants';
import { Rng } from './rng';
import type { Rules } from './rules';
import { isFort, isPassage, isWaterGate } from './walls';
import type { World } from './world';

/**
 * Velké úpravy terénu: kopec, koryto, příkop a terasy. Funkce svět nemění, jen spočítají nové úrovně bodů mřížky.
 * Hra z nich kreslí náhled a stejný výsledek pak pošle příkazem „sculpt“.
 */
export interface Shape {
  verts: number[];
  levels: number[];
  /** Čtverce, které dostanou jiný povrch. */
  soil?: { tiles: number[]; soil: string };
  /** Čtverce, na kterých má stát hradba. */
  walls?: number[];
  /** Čtverec pramene na začátku koryta. */
  spring?: number;
  /** Body dna koryta, po kterých voda poteče. */
  way?: number[];
  /** Co stojí za to hráči říct. */
  note?: string;
}
/** Místo tvaru důvod, proč to nejde. */
export type Shaped = Shape | string;

const N4 = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const N8 = [...N4, [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

const shapeOf = (w: World, now: Map<number, number>): Shape => {
  const changed = [...now].filter(([v, l]) => w.levels[v] !== l).sort((a, b) => a[0] - b[0]);
  return { verts: changed.map(([v]) => v), levels: changed.map(([, l]) => l) };
};
const clamp = (l: number): number => Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, l));
/** Čtverce kolem bodu mřížky. */
const around = (x: number, y: number): [number, number][] => [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]];

// ---------------------------------------------------------------- kopec a údolí

/** cone = rovné svahy, dome = oblý vršek i pata, peak = strmý vršek a protáhlá pata */
export type MoundForm = 'cone' | 'dome' | 'peak';
export interface Mound { /** Poloměr paty ve čtvercích. */ radius: number; /** Výška v úrovních, záporná vyhloubí údolí. */ height: number; /** Jaký díl poloměru zabere rovný vršek, 0 až 0.9. */ flat: number; form: MoundForm }

/** O kolik úrovní se zvedne bod ve vzdálenosti d od středu; ještě nezaokrouhleno. */
export function moundLift(m: Mound, d: number): number {
  const top = m.radius * m.flat;
  const t = d <= top ? 0 : (d - top) / (m.radius - top);
  if (t >= 1) return 0;
  const k = m.form === 'cone' ? 1 - t : m.form === 'peak' ? (1 - t) ** 2 : (1 + Math.cos(Math.PI * t)) / 2;
  return m.height * k;
}

/** Přidá do tahu kopec se středem v bodě. Z překrytých kopců platí v každém bodě ten vyšší, takže tažením vznikne hřeben. */
export function addMound(w: World, stroke: Map<number, number>, m: Mound, x: number, y: number): void {
  for (let j = Math.ceil(y - m.radius); j <= y + m.radius; j++) for (let i = Math.ceil(x - m.radius); i <= x + m.radius; i++) {
    if (w.isOuterVertex(i, j)) continue;
    const lift = moundLift(m, Math.hypot(i - x, j - y));
    const v = j * (w.w + 1) + i;
    if (Math.abs(lift) > Math.abs(stroke.get(v) ?? 0)) stroke.set(v, lift);
  }
}

/** Tvar celého tahu nad terénem, jaký byl na jeho začátku. */
export function moundShape(w: World, base: ArrayLike<number>, stroke: Map<number, number>): Shape {
  return shapeOf(w, new Map([...stroke].map(([v, lift]) => [v, clamp(base[v]! + Math.round(lift))])));
}

// ---------------------------------------------------------------- koryto

export interface Gully { /** Hloubka v úrovních. */ depth: number; /** 1 úzké, 2 střední, 3 široké */ width: number; /** 0 = přesně po spádnici, 1 = hodně klikaté. */ wild: number; /** Kolik se do koryta zkusí svést přítoků. */ branches: number; seed: number; spring: boolean }

/** Z hlubší kotliny než tolik úrovní si voda cestu ven neprorazí. */
const MAX_LIP = 3;

/** Haldu řadí podle výšky a při shodě podle délky cesty. */
class Heap {
  private readonly a: [number, number, number][] = [];
  get size(): number { return this.a.length; }
  private less(i: number, j: number): boolean { const [p, q] = [this.a[i]!, this.a[j]!]; return p[0] < q[0] || (p[0] === q[0] && (p[1] < q[1] || (p[1] === q[1] && p[2] < q[2]))); }
  private swap(i: number, j: number): void { const t = this.a[i]!; this.a[i] = this.a[j]!; this.a[j] = t; }
  push(z: number, cost: number, v: number): void {
    let i = this.a.push([z, cost, v]) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; this.swap(i, p); i = p; }
  }
  pop(): [number, number, number] {
    const top = this.a[0]!;
    const last = this.a.pop()!;
    if (this.a.length > 0) {
      this.a[0] = last;
      for (let i = 0; ;) {
        let k = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < this.a.length && this.less(c, k)) k = c;
        if (k === i) break;
        this.swap(i, k);
        i = k;
      }
    }
    return top;
  }
}

/**
 * Koryto vymleté vodou, která začne v bodě a teče po největší spádnici. Náhoda terén trochu zvlní, takže se koryto klikatí.
 * Mělkou prohlubeň voda protrhne nejnižším místem, v hluboké skončí. Dno nikde nestoupá, takže jím voda opravdu odteče.
 */
export function gullyShape(w: World, x0: number, y0: number, g: Gully): Shaped {
  const W = w.w + 1;
  const H = w.h + 1;
  const n = W * H;
  const start = y0 * W + x0;
  if (w.isOuterVertex(x0, y0)) return 'Koryto začíná na pevnině.';
  const rng = new Rng(g.seed);
  const blocked = new Uint8Array(n);
  const wet = new Uint8Array(n);
  const z = new Float64Array(n);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = y * W + x;
    const bump = rng.next(); // losuje se vždycky, ať tvar nezávisí na stavbách jinde
    if (w.isOuterVertex(x, y)) { z[v] = OUTER_LEVEL * 2; wet[v] = 1; continue; }
    if (around(x, y).some(([i, j]) => { const s = w.structureAt(i, j); return s !== null && s.type !== 'bridge'; })) blocked[v] = 1;
    if (w.depthAt(x, y) > 0.15) wet[v] = 1;
    // Úrovně jsou celé, skutečný sklon svahu se pozná až z okolí.
    let sum = 0;
    for (const [i, j] of N8) sum += w.levels[(y + j) * W + x + i]!;
    z[v] = 0.55 * w.levels[v]! + (0.45 * sum) / 8 + 0.9 * g.wild * (bump - 0.5);
  }
  if (blocked[start]) return 'Tady stojí stavba, koryto začni vedle ní.';
  if (wet[start]) return 'Tady už voda je, klikni výš na svah.';

  /** Od všech cílů proti proudu: kudy a přes jak vysoké místo voda z každého bodu odteče. */
  const flood = (isGoal: (v: number) => boolean): { over: Float64Array; next: Int32Array } => {
    const over = new Float64Array(n).fill(Infinity);
    const cost = new Float64Array(n).fill(Infinity);
    const next = new Int32Array(n).fill(-1);
    const done = new Uint8Array(n);
    const heap = new Heap();
    for (let v = 0; v < n; v++) if (isGoal(v) && !blocked[v]) { over[v] = z[v]!; cost[v] = 0; heap.push(z[v]!, 0, v); }
    while (heap.size > 0) {
      const [, , v] = heap.pop();
      if (done[v]) continue;
      done[v] = 1;
      const [x, y] = [v % W, Math.floor(v / W)];
      for (const [dx, dy] of N8) {
        const [i, j] = [x + dx, y + dy];
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const u = j * W + i;
        if (done[u] || blocked[u]) continue;
        const o = Math.max(z[u]!, over[v]!);
        // Délka se počítá jen po rovině k nejbližšímu spádu, jinak by koryto na terase uhýbalo k nejbližšímu kraji mapy.
        const c = (o > over[v]! ? 0 : cost[v]!) + Math.hypot(dx, dy);
        if (o < over[u]! || (o === over[u]! && c < cost[u]!)) { over[u] = o; cost[u] = c; next[u] = v; heap.push(o, c, u); }
      }
    }
    return { over, next };
  };

  /** Cesta po spádnici k cíli; end = false, když skončila v kotlině. */
  const trace = (from: number, isGoal: (v: number) => boolean): { path: number[]; end: boolean } => {
    const { over, next } = flood(isGoal);
    const path = [from];
    let v = from;
    let stuck = Infinity; // hladina prohlubně, ze které se právě odtéká
    while (!isGoal(v) && path.length < n) {
      if (next[v]! < 0) return { path, end: false };
      let to = -1;
      if (over[v]! < stuck) {
        let best = 0;
        const [x, y] = [v % W, Math.floor(v / W)];
        for (const [dx, dy] of N8) {
          const u = (y + dy) * W + x + dx;
          if (blocked[u] || over[u]! > over[v]!) continue;
          const fall = (z[v]! - z[u]!) / Math.hypot(dx, dy);
          if (fall > best) { best = fall; to = u; }
        }
        if (to < 0) {
          if (over[v]! - z[v]! > MAX_LIP) return { path, end: false };
          stuck = over[v]!;
        }
      }
      v = to < 0 ? next[v]! : to;
      path.push(v);
    }
    return { path, end: true };
  };

  const bed = new Map<number, number>();
  const low = (v: number, l: number): void => { if (!blocked[v] && !w.isOuterVertex(v % W, Math.floor(v / W))) bed.set(v, Math.min(bed.get(v) ?? Infinity, clamp(l))); };
  const carve = (path: number[], width: number, floor: number): void => {
    let prev = Infinity;
    path.forEach((v, i) => {
      const h = w.levels[v]!;
      const [x, y] = [v % W, Math.floor(v / W)];
      // Od pramene se koryto postupně zahlubuje. U moře stačí jít těsně pod hladinu.
      let l = Math.min(prev, h - Math.min(g.depth, 1 + Math.floor(i / 2)));
      if (h >= 0 && prev >= -1) l = Math.max(l, -1);
      l = w.isOuterVertex(x, y) ? prev : Math.min(prev, Math.max(l, floor));
      const reach = i < 3 || width === 1 ? 0 : width === 2 ? 1 : 1.5;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (Math.hypot(a, b) <= reach && !w.isOuterVertex(x + a, y + b)) low(v + b * W + a, l);
      const last = path[i - 1];
      if (last !== undefined) {
        const [px, py] = [last % W, Math.floor(last / W)];
        // Šikmý krok by přehradilo sedlo uprostřed čtverce, proto se sníží i nižší z obou rohů vedle.
        if (px !== x && py !== y) { const [a, b] = [py * W + x, y * W + px]; low(blocked[a] || (!blocked[b] && z[b]! < z[a]!) ? b : a, prev); }
      }
      prev = l;
    });
  };

  const main = trace(start, (v) => wet[v] === 1);
  if (main.path.length < 3) return main.end ? 'Voda je hned vedle, klikni výš na svah.' : 'Tady je dno kotliny, voda nemá kam téct.';
  carve(main.path, g.width, -Infinity);
  const channel = new Set(main.path);
  for (let made = 0, tries = 0; made < g.branches && tries < 60; tries++) {
    const at = main.path[1 + rng.int(Math.max(1, Math.floor(main.path.length * 0.8)))]!;
    const [angle, far] = [rng.range(0, 2 * Math.PI), rng.range(4, 9)];
    const [x, y] = [Math.round((at % W) + Math.cos(angle) * far), Math.round(Math.floor(at / W) + Math.sin(angle) * far)];
    const v = y * W + x;
    if (w.isOuterVertex(x, y) || blocked[v] || wet[v] || w.levels[v]! <= w.levels[at]!) continue;
    if (N8.some(([i, j]) => bed.has(v + j * W + i)) || bed.has(v)) continue;
    const side = trace(v, (u) => wet[u] === 1 || channel.has(u));
    const mouth = side.path[side.path.length - 1]!;
    if (!side.end || side.path.length < 4 || !channel.has(mouth)) continue;
    carve(side.path, Math.max(1, g.width - 1), bed.get(mouth) ?? -Infinity);
    side.path.forEach((u) => channel.add(u));
    made++;
  }

  // Podemleté břehy se sesunou: na čtverec nejvýš dvě úrovně.
  const queue = [...bed.keys()];
  for (let i = 0; i < queue.length; i++) {
    const v = queue[i]!;
    const l = bed.get(v)! + 2;
    const [x, y] = [v % W, Math.floor(v / W)];
    for (const [dx, dy] of N8) {
      const u = v + dy * W + dx;
      if (w.isOuterVertex(x + dx, y + dy) || blocked[u] || (bed.get(u) ?? w.levels[u]!) <= l) continue;
      bed.set(u, l);
      queue.push(u);
    }
  }
  const spring = around(x0, y0).filter(([i, j]) => w.isLand(i, j) && !w.structureAt(i, j)).map(([i, j]) => ({ t: w.tile(i, j), l: Math.min(...[[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, b]) => bed.get(b! * W + a!) ?? w.levels[b! * W + a!]!)) })).sort((a, b) => a.l - b.l)[0];
  return { ...shapeOf(w, bed), way: [...channel], ...(g.spring && spring ? { spring: spring.t } : {}), ...(main.end ? {} : { note: 'Koryto končí v kotlině, voda v ní udělá jezero.' }) };
}

// ---------------------------------------------------------------- příkop

/** outer = vně uzavřené hradby, u otevřené na straně blíž k místu kliknutí */
export type MoatSide = 'outer' | 'inner' | 'both';
export interface Moat { /** Kolik úrovní pod patou hradby. */ depth: number; /** Šířka rovného dna ve čtvercích; 0 = jen zářez do V. */ width: number; /** Kolik rovných čtverců nechat u paty zdi. */ gap: number; side: MoatSide; /** Dno všude stejně vysoko, aby v příkopu stála voda. */ even: boolean; /** Nechat před branami hráz. */ dam: boolean; /** Těsnicí povrch; null = nechat původní. */ lining: string | null }

/** Povrch, který vodu nepustí: ubitý jíl, a když ho sada povrchů nemá, ten nejméně propustný. */
export function sealingSoil(rules: Rules): string {
  if (rules.soils.ubity_jil?.soak === 0) return 'ubity_jil';
  return Object.entries(rules.soils).sort(([, a], [, b]) => a.soak - b.soak || a.deep - b.deep)[0]![0];
}

/** Příkop podél celé souvislé hradby, na kterou ukazuje bod (x, y). */
export function moatShape(w: World, x: number, y: number, m: Moat): Shaped {
  const W = w.w + 1;
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  if (!isFort(w.structureAt(tx, ty)) || w.viaductAt(tx, ty)) return 'Klikni na hradbu, kolem které má příkop vést.';
  const run = new Set([w.tile(tx, ty)]);
  for (const t of run) for (const [dx, dy] of N8) {
    const [i, j] = [(t % w.w) + dx, Math.floor(t / w.w) + dy];
    if (isFort(w.structureAt(i, j)) && !w.viaductAt(i, j)) run.add(w.tile(i, j));
  }
  // Co je venku: kam se dá od kraje mapy dojít, aniž by se hradba překročila.
  const outside = new Uint8Array(w.w * w.h);
  const edge = [0];
  outside[0] = 1;
  for (const t of edge) for (const [dx, dy] of N4) {
    const [i, j] = [(t % w.w) + dx, Math.floor(t / w.w) + dy];
    if (i < 0 || j < 0 || i >= w.w || j >= w.h || outside[w.tile(i, j)] || run.has(w.tile(i, j))) continue;
    outside[w.tile(i, j)] = 1;
    edge.push(w.tile(i, j));
  }

  // Vzdálenost bodů mřížky od hradby; body u paty mají 0.
  const reach = 1 + m.gap + m.width;
  const far = new Map<number, number>();
  /** Výška paty hradby, která je bodu nejblíž; hloubka se měří od ní, takže druhé kliknutí příkop neprohloubí. */
  const foot = new Map<number, number>();
  for (const t of run) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) { const v = (Math.floor(t / w.w) + b) * W + (t % w.w) + a; far.set(v, 0); foot.set(v, w.levels[v]!); }
  for (const [v, d] of far) if (d < reach) for (const [dx, dy] of N8) { const [i, j] = [(v % W) + dx, Math.floor(v / W) + dy]; if (!w.isOuterVertex(i, j) && !far.has(j * W + i)) { far.set(j * W + i, d + 1); foot.set(j * W + i, foot.get(v)!); } }
  const closed = [...far].some(([v, d]) => d > 0 && !outside[w.tile(v % W, Math.floor(v / W))]);

  const keep = new Set<number>();
  if (m.dam) for (const t of run) {
    const s = w.structures[t]!;
    if (!isPassage(s) || isWaterGate(s)) continue;
    const [px, py] = [t % w.w, Math.floor(t / w.w)];
    for (let k = -reach; k <= reach + 1; k++) for (const e of [0, 1]) keep.add(s.dir === 0 ? (py + k) * W + px + e : (py + e) * W + px + k);
  }
  /** Za koncem otevřené hradby by se příkopy z obou stran spojily, proto se tam strany oddělí. */
  const ends = closed ? [] : [...run].flatMap((t) => {
    const [i, j] = [t % w.w, Math.floor(t / w.w)];
    const near = N8.filter(([dx, dy]) => i + dx >= 0 && j + dy >= 0 && run.has(w.tile(i + dx, j + dy)));
    return near.length === 1 ? [{ x: i + 0.5, y: j + 0.5, dx: near[0]![0], dy: near[0]![1] }] : [];
  });
  const beyond = (i: number, j: number): boolean => ends.some((e) => Math.hypot(i - e.x, j - e.y) <= reach + 2 && (i - e.x) * e.dx + (j - e.y) * e.dy < -0.1);

  const dig = new Set<number>();
  for (const [v, d] of far) {
    const [i, j] = [v % W, Math.floor(v / W)];
    if (d < 1 + m.gap || around(i, j).some(([a, b]) => w.structureAt(a, b) !== null) || (m.side !== 'both' && beyond(i, j))) continue;
    dig.add(v);
  }
  if (m.side !== 'both') {
    const parts: { verts: number[]; out: boolean; near: number }[] = [];
    const seen = new Set<number>();
    for (const v of dig) {
      if (seen.has(v)) continue;
      seen.add(v);
      const verts = [v];
      for (const u of verts) for (const [dx, dy] of N4) { const o = u + dy * W + dx; if (dig.has(o) && !seen.has(o)) { seen.add(o); verts.push(o); } }
      parts.push({ verts, out: outside[w.tile(v % W, Math.floor(v / W))] === 1, near: Math.min(...verts.map((u) => Math.hypot((u % W) - x, Math.floor(u / W) - y))) });
    }
    const first = parts.reduce((a, b) => (b.near < a.near ? b : a), parts[0]!);
    for (const p of parts) if ((m.side === 'outer') !== (closed ? p.out : p === first)) p.verts.forEach((v) => dig.delete(v));
  }
  for (const v of keep) dig.delete(v);
  if (dig.size === 0) return m.side === 'inner' && closed === false ? 'Na druhé straně hradby není pro příkop místo.' : 'Kolem téhle hradby není pro příkop místo.';

  const heights = [...dig].map((v) => foot.get(v)!).sort((a, b) => a - b);
  // Pár nejnižších míst se přeskočí, jinak by jediný důlek stáhl celé dno dolů.
  const floor = heights[Math.floor(heights.length / 10)]! - m.depth;
  const shape = shapeOf(w, new Map([...dig].map((v) => [v, clamp(Math.min(w.levels[v]!, m.even ? floor : foot.get(v)! - m.depth))])));
  const tiles = new Set<number>();
  for (const v of dig) for (const [i, j] of around(v % W, Math.floor(v / W))) if (w.isLand(i, j) && !w.structureAt(i, j)) tiles.add(w.tile(i, j));
  if (shape.verts.length === 0 && [...tiles].every((t) => m.lining === null || w.soilIds[w.soils[t]!] === m.lining)) return 'Takový příkop už tu je.';
  const steep = heights[heights.length - 1]! - heights[0]!;
  return { ...shape, ...(m.lining && w.rules.soils[m.lining] ? { soil: { tiles: [...tiles].sort((a, b) => a - b), soil: m.lining } } : {}), ...(!m.even && steep > 0 ? { note: 'Dno příkopu sleduje svah, voda steče k jeho nejnižšímu místu.' } : {}) };
}

// ---------------------------------------------------------------- terasy

export interface Terraces {
  /** Obdélník čtverců i s hradbou; stupně jdou od prvního rohu k druhému. */
  x0: number; y0: number; x1: number; y1: number;
  /** Výška prvního stupně; null = podle terénu na začátku. */
  level: number | null;
  steps: number;
  /** Kudy stupně jdou; auto = po větším spádu, na rovině po delší straně. */
  axis: 'auto' | 'x' | 'y';
  /** O kolik úrovní je každý další stupeň výš; null = podle svahu. */
  rise: number | null;
  /** need = hradba jen tam, kde je schod; all = dokola; none = jen svahy */
  walls: 'need' | 'all' | 'none';
  /** Nechat uprostřed každého schodu mezeru, kudy se dá vyjít. */
  ramp: boolean;
}

/** Vodorovné stupně, jejichž okraj drží hradba. Terén se pod ní uřízne kolmo. */
export function terraceShape(w: World, t: Terraces): Shaped {
  const W = w.w + 1;
  const corner = (x: number, y: number): number => w.levels[(y + (y === Math.max(t.y0, t.y1) ? 1 : 0)) * W + x + (x === Math.max(t.x0, t.x1) ? 1 : 0)]!;
  const [a, b, c, d] = [corner(t.x0, t.y0), corner(t.x1, t.y0), corner(t.x0, t.y1), corner(t.x1, t.y1)];
  const lean = Math.abs(b + d - a - c) - Math.abs(c + d - a - b);
  const along = t.axis === 'auto' ? (lean === 0 ? Math.abs(t.x1 - t.x0) >= Math.abs(t.y1 - t.y0) : lean > 0) : t.axis === 'x';
  /** a = podél stupňů, b = napříč */
  const [a0, a1, b0, b1] = along ? [t.x0, t.x1, t.y0, t.y1] : [t.y0, t.y1, t.x0, t.x1];
  const len = Math.abs(a1 - a0);
  const [bLow, bHigh] = [Math.min(b0, b1), Math.max(b0, b1)];
  if (len < 2 || bHigh - bLow < 2) return 'Táhni přes oblast aspoň 3 × 3 čtverce.';
  const steps = Math.min(t.steps, Math.floor(len / 2));
  const at = (a: number, b: number): [number, number] => (along ? [a, b] : [b, a]);
  const mid = Math.floor((bLow + bHigh) / 2);
  const ground = (a: number): number => { const [i, j] = at(a, mid); return Math.round(Math.min(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => w.levels[(j + q!) * W + i + p!]!))); };
  const first = t.level ?? ground(a0);
  const rise = steps < 2 ? 0 : t.rise ?? Math.round((ground(a1) - first) / (steps - 1));
  const sign = Math.sign(a1 - a0);
  /** Řady hradeb: začátek, předěly a konec. */
  const rows = Array.from({ length: steps + 1 }, (_, k) => a0 + sign * Math.round((len * k) / steps));

  const now = new Map<number, number>();
  for (let k = 0; k < steps; k++) {
    const [lo, hi] = [Math.min(rows[k]!, rows[k + 1]!), Math.max(rows[k]!, rows[k + 1]!)];
    for (let a = lo + 1; a <= hi; a++) for (let b = bLow + 1; b <= bHigh; b++) { const [i, j] = at(a, b); if (!w.isOuterVertex(i, j)) now.set(j * W + i, clamp(first + k * rise)); }
  }
  const drop = (i: number, j: number): number => { const c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => { const v = (j + q!) * W + i + p!; return now.get(v) ?? w.levels[v]!; }); return Math.max(...c) - Math.min(...c); };
  const walls = new Set<number>();
  const put = (a: number, b: number, rim: boolean): void => {
    const [i, j] = at(a, b);
    if (!w.isLand(i, j)) return;
    const s = w.structureAt(i, j);
    const d = drop(i, j);
    if ((s && s.type !== 'wall') || (d === 0 && !(rim && t.walls === 'all')) || (t.ramp && b === mid && rows.includes(a) && d <= 2)) return;
    walls.add(w.tile(i, j));
  };
  if (t.walls !== 'none') {
    rows.forEach((a, k) => { for (let b = bLow; b <= bHigh; b++) put(a, b, k === 0 || k === steps); });
    for (let a = Math.min(a0, a1); a <= Math.max(a0, a1); a++) for (const b of [bLow, bHigh]) put(a, b, true);
  }
  return { ...shapeOf(w, now), walls: [...walls].sort((a, b) => a - b), ...(steps < t.steps ? { note: `Vešlo se jen stupňů: ${steps}. Každý potřebuje aspoň 2 čtverce.` } : {}) };
}
