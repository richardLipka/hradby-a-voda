import { DIRS, LEVEL_H, MAX_LEVEL, MIN_LEVEL, OUTER_LEVEL } from './constants';
import type { Point } from './landscape';
import { bareRock, type Massif, massifLevels, ROCK, SQUASHED } from './massif';
import { Rng } from './rng';
import type { Rules } from './rules';
import { BATTLEMENT, crestMiddle, footMiddle, HEIGHTS, isFort, isPassage, isWaterGate, links, riseOf } from './walls';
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
  /** Nová výška hotových hradeb, pořadí podle HEIGHTS. */
  highs?: { tile: number; high: number }[];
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
/** Nové úrovně bodů, když se každý srovná k průměru svých sousedů. */
export const smoothed = (levels: ArrayLike<number>, verts: readonly number[], around: (v: number) => readonly number[]): number[] => verts.map((v) => { const l = around(v); return l.length === 0 ? levels[v]! : clamp(Math.round((levels[v]! + l.reduce((n, o) => n + levels[o]!, 0)) / (l.length + 1))); });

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

// ---------------------------------------------------------------- hory, údolí, kaňony

/** Velký tvar krajiny z massif.ts na čtvercové mapě; a = začátek tahu nebo střed, b = konec. */
export function massifShape(w: World, m: Massif, a: Point, b: Point): Shaped {
  const W = w.w + 1;
  const verts: number[] = [];
  for (let y = 0; y <= w.h; y++) for (let x = 0; x < W; x++) if (!w.isOuterVertex(x, y)) verts.push(y * W + x);
  const made = massifLevels(m, verts.map((v): Point => [v % W, Math.floor(v / W)]), verts.map((v) => w.levels[v]!), a, b);
  if (typeof made === 'string') return made;
  const now = new Map([...made.levels].map(([i, l]) => [verts[i]!, l]));
  const shape = shapeOf(w, now);
  const tiles: number[] = [];
  if (m.rock && w.rules.soils[ROCK]) {
    const near = new Set([...now.keys()].flatMap((v) => around(v % W, Math.floor(v / W))).filter(([x, y]) => w.isLand(x, y)).map(([x, y]) => w.tile(x, y)));
    const cells = [...near].sort((p, q) => p - q);
    const corners = cells.map((t) => { const v = Math.floor(t / w.w) * W + (t % w.w); return [v, v + 1, v + W + 1, v + W]; });
    tiles.push(...bareRock(corners, w.levels, now).map((i) => cells[i]!));
  }
  return { ...shape, ...(tiles.length > 0 ? { soil: { tiles, soil: ROCK } } : {}), ...(made.low ? { note: SQUASHED } : {}) };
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

// ---------------------------------------------------------------- terén u hradby

/** Celá souvislá hradba, ke které čtverec patří; prázdná, když na něm žádná nestojí. */
function runOf(w: World, tx: number, ty: number): Set<number> {
  if (!w.isLand(tx, ty) || !isFort(w.structureAt(tx, ty)) || w.viaductAt(tx, ty)) return new Set();
  const run = new Set([w.tile(tx, ty)]);
  for (const t of run) for (const [dx, dy] of N8) {
    const [i, j] = [(t % w.w) + dx, Math.floor(t / w.w) + dy];
    if (isFort(w.structureAt(i, j)) && !w.viaductAt(i, j)) run.add(w.tile(i, j));
  }
  return run;
}

/** Pás terénu podél hradby rozdělený na strany. Body u paty mají vzdálenost 0 a dají se snížit, protože terén se pod zdí uřízne kolmo. */
interface Bank {
  far: Map<number, number>;
  /** Výška terénu, který hradba drží; měří se od ní hloubka, takže druhé kliknutí nic neprohloubí. */
  foot: Map<number, number>;
  /** Uzavírá hradba nějaké místo? */
  closed: boolean;
  /** Souvislé části pásu, nejbližší k místu kliknutí první. */
  parts: { verts: number[]; out: boolean; near: number }[];
  /** Vrátí body u paty těch čtverců hradby, které by jinak přišly o terén ze všech stran a propadly se. */
  hold(dig: Set<number>): void;
}

/** part = jen tyhle čtverce hradby; ends = za konci otevřené hradby pás ukončit, aby se strany nespojily. */
function bankOf(w: World, run: Set<number>, part: Set<number>, reach: number, x: number, y: number, ends: boolean): Bank {
  const W = w.w + 1;
  const xy = (t: number): [number, number] => [t % w.w, Math.floor(t / w.w)];
  const cornersOf = (t: number): number[] => { const [i, j] = xy(t); return [j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i]; };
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
  const far = new Map<number, number>();
  const foot = new Map<number, number>();
  for (const t of part) {
    const own = cornersOf(t);
    const top = Math.max(...own.map((v) => w.levels[v]!));
    for (const v of own) { far.set(v, 0); foot.set(v, Math.min(foot.get(v) ?? Infinity, top)); }
  }
  for (const [v, d] of far) if (d < reach) for (const [dx, dy] of N8) {
    const [i, j] = [(v % W) + dx, Math.floor(v / W) + dy];
    if (w.isOuterVertex(i, j) || far.has(j * W + i)) continue;
    far.set(j * W + i, d + 1);
    foot.set(j * W + i, foot.get(v)!);
  }
  const free = (i: number, j: number): boolean => !run.has(w.tile(i, j));
  const closed = [...run].some((t) => { const [i, j] = xy(t); return N8.some(([dx, dy]) => free(i + dx, j + dy) && !outside[w.tile(i + dx, j + dy)]); });
  const tips = closed && part.size === run.size ? [] : [...part].flatMap((t) => {
    const [i, j] = xy(t);
    const near = N8.filter(([dx, dy]) => part.has(w.tile(i + dx, j + dy)));
    return near.length === 1 ? [{ x: i + 0.5, y: j + 0.5, dx: near[0]![0], dy: near[0]![1] }] : [];
  });
  const beyond = (i: number, j: number): boolean => ends && tips.some((e) => Math.hypot(i - e.x, j - e.y) <= reach + 2 && (i - e.x) * e.dx + (j - e.y) * e.dy < -0.1);
  const usable = (v: number, d: number): boolean => {
    const [i, j] = [v % W, Math.floor(v / W)];
    if (w.isOuterVertex(i, j) || w.isUnderWall(i, j) || beyond(i, j)) return false;
    const tiles = around(i, j);
    // U paty smí bod patřit jen téhle hradbě a musí sahat i na volný terén.
    return d === 0 ? tiles.every(([a, b]) => w.structureAt(a, b) === null || run.has(w.tile(a, b))) && tiles.some(([a, b]) => free(a, b)) : tiles.every(([a, b]) => w.structureAt(a, b) === null);
  };
  const open = new Set([...far].filter(([v, d]) => usable(v, d)).map(([v]) => v));
  /** Vede mezi dvěma sousedními body mřížky zeď? */
  const walled = (v: number, dx: number, dy: number): boolean => {
    const [i, j] = [(v % W) + Math.min(0, dx), Math.floor(v / W) + Math.min(0, dy)];
    const [a, b, d] = dx !== 0 ? [i, j - 1, 2] : [i - 1, j, 0];
    return a >= 0 && b >= 0 && run.has(w.tile(a, b)) && run.has(w.tile(i, j)) && links(w, a, b)[d]!;
  };
  const parts: Bank['parts'] = [];
  const seen = new Set<number>();
  for (const v of open) {
    if (seen.has(v)) continue;
    seen.add(v);
    const verts = [v];
    for (const u of verts) for (const [dx, dy] of N4) { const o = u + dy * W + dx; if (open.has(o) && !seen.has(o) && !walled(u, dx, dy)) { seen.add(o); verts.push(o); } }
    parts.push({ verts, out: verts.some((u) => around(u % W, Math.floor(u / W)).some(([a, b]) => free(a, b) && outside[w.tile(a, b)] === 1)), near: Math.min(...verts.map((u) => Math.hypot((u % W) - x, Math.floor(u / W) - y))) });
  }
  parts.sort((a, b) => a.near - b.near);
  const hold = (dig: Set<number>): void => {
    for (const t of run) {
      const own = cornersOf(t).filter((v) => !w.isUnderWall(v % W, Math.floor(v / W)));
      if (own.every((v) => dig.has(v))) own.forEach((v) => dig.delete(v));
    }
  };
  return { far, foot, closed, parts, hold };
}

// ---------------------------------------------------------------- příkop

/** outer = vně uzavřené hradby, u otevřené na straně blíž k místu kliknutí */
export type MoatSide = 'outer' | 'inner' | 'both';
export interface Moat { /** Kolik úrovní pod patou hradby. */ depth: number; /** Šířka rovného dna ve čtvercích; 0 = jen zářez do V. */ width: number; /** 0 = stěna příkopu jde kolmo dolů pod zdí, víc = kolik rovných čtverců nechat u paty. */ gap: number; side: MoatSide; /** Dno všude stejně vysoko, aby v příkopu stála voda. */ even: boolean; /** Nechat před branami hráz. */ dam: boolean; /** Těsnicí povrch; null = nechat původní. */ lining: string | null }

/** Povrch, který vodu nepustí: ubitý jíl, a když ho sada povrchů nemá, ten nejméně propustný. */
export function sealingSoil(rules: Rules): string {
  if (rules.soils.ubity_jil?.soak === 0) return 'ubity_jil';
  return Object.entries(rules.soils).sort(([, a], [, b]) => a.soak - b.soak || a.deep - b.deep)[0]![0];
}

/** Příkop podél celé souvislé hradby, na kterou ukazuje bod (x, y). */
export function moatShape(w: World, x: number, y: number, m: Moat): Shaped {
  const W = w.w + 1;
  const run = runOf(w, Math.floor(x), Math.floor(y));
  if (run.size === 0) return 'Klikni na hradbu, kolem které má příkop vést.';
  const steep = m.gap === 0;
  const reach = steep ? Math.max(1, m.width) : 1 + m.gap + m.width;
  const bank = bankOf(w, run, run, reach, x, y, m.side !== 'both');
  const digs = (v: number): boolean => { const d = bank.far.get(v)!; return steep ? d <= m.width : d >= 1 + m.gap; };
  /** Strana, kde smí stěna příkopu jít kolmo dolů; na druhé by hradba neměla na čem stát. */
  const main = (b: Bank, p: Bank['parts'][number]): boolean => (b.closed ? p.out : p === b.parts[0]);
  const dig = new Set<number>();
  for (const p of bank.parts) if (m.side === 'both' || (m.side === 'outer') === main(bank, p)) p.verts.filter(digs).forEach((v) => dig.add(v));
  if (steep && m.side === 'both') {
    const split = bank.closed ? bank : bankOf(w, run, run, 1, x, y, true);
    const hold = new Set(split.parts.filter((p) => main(split, p)).flatMap((p) => p.verts));
    for (const v of [...dig]) if (bank.far.get(v) === 0 && !hold.has(v)) dig.delete(v);
    // Druhá strana začíná svahem od paty, takže i nulové dno potřebuje první řadu bodů.
    if (m.width === 0) for (const p of split.parts) if (!main(split, p)) p.verts.forEach((v) => { if (split.far.get(v) === 1) dig.add(v); });
  }
  if (m.dam) for (const t of run) {
    const s = w.structures[t]!;
    if (!isPassage(s) || isWaterGate(s)) continue;
    const [px, py] = [t % w.w, Math.floor(t / w.w)];
    for (let k = -reach; k <= reach + 1; k++) for (const e of [0, 1]) dig.delete(s.dir === 0 ? (py + k) * W + px + e : (py + e) * W + px + k);
  }
  bank.hold(dig);
  if (dig.size === 0) return m.side === 'inner' && !bank.closed ? 'Na druhé straně hradby není pro příkop místo.' : 'Kolem téhle hradby není pro příkop místo.';

  const heights = [...dig].map((v) => bank.foot.get(v)!).sort((a, b) => a - b);
  // Pár nejnižších míst se přeskočí, jinak by jediný důlek stáhl celé dno dolů.
  const floor = heights[Math.floor(heights.length / 10)]! - m.depth;
  const shape = shapeOf(w, new Map([...dig].map((v) => [v, clamp(Math.min(w.levels[v]!, m.even ? floor : bank.foot.get(v)! - m.depth))])));
  const tiles = new Set<number>();
  // Těsní se i půlka čtverce pod zdí, jinak by se voda ztrácela přímo u paty.
  for (const v of dig) for (const [i, j] of around(v % W, Math.floor(v / W))) if (w.isLand(i, j) && (!w.structureAt(i, j) || run.has(w.tile(i, j)))) tiles.add(w.tile(i, j));
  if (shape.verts.length === 0 && [...tiles].every((t) => m.lining === null || w.soilIds[w.soils[t]!] === m.lining)) return 'Takový příkop už tu je.';
  const slope = heights[heights.length - 1]! - heights[0]!;
  return { ...shape, ...(m.lining && w.rules.soils[m.lining] ? { soil: { tiles: [...tiles].sort((a, b) => a - b), soil: m.lining } } : {}), ...(!m.even && slope > 0 ? { note: 'Dno příkopu sleduje svah, voda steče k jeho nejnižšímu místu.' } : {}) };
}

// ---------------------------------------------------------------- oříznutí svahu

export interface Trim { /** Do jaké vzdálenosti od zdi svah zmizí. */ reach: number; /** low = strana, kam terén klesá; click = ta, na kterou ukazuje myš */ side: 'low' | 'click'; /** Celá souvislá hradba, nebo jen rovný úsek pod myší. */ whole: boolean }

/** Rovný úsek hradby, na kterém čtverec leží. */
function straightOf(w: World, tx: number, ty: number): Set<number> {
  const on = links(w, tx, ty);
  const d = [0, 2, 1, 3].find((k) => on[k] && on[k + 4]) ?? Math.max(0, on.indexOf(true));
  const out = new Set([w.tile(tx, ty)]);
  for (const k of [d, (d + 4) % 8]) {
    const [dx, dy] = DIRS[k]!;
    for (let [i, j] = [tx, ty]; links(w, i, j)[k]; ) { i += dx; j += dy; out.add(w.tile(i, j)); }
  }
  return out;
}

/** Odkope svah, který se opírá o hradbu: terén u ní klesne až na úroveň paty svahu a zeď půjde kolmo dolů. */
export function trimShape(w: World, x: number, y: number, m: Trim): Shaped {
  const W = w.w + 1;
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  const run = runOf(w, tx, ty);
  if (run.size === 0) return 'Klikni na hradbu, která má svah oříznout.';
  const bank = bankOf(w, run, m.whole ? run : straightOf(w, tx, ty), m.reach, x, y, true);
  /** Nejnižší úroveň, na kterou se směrem od zdi v dosahu sejde. */
  const to = new Map<number, number>();
  const usable = new Set(bank.parts.flatMap((p) => p.verts));
  for (const v of [...usable].sort((a, b) => bank.far.get(b)! - bank.far.get(a)!)) {
    const d = bank.far.get(v)!;
    let l = w.levels[v]!;
    for (const [dx, dy] of N4) { const o = v + dy * W + dx; if (bank.far.get(o) === d + 1 && to.has(o)) l = Math.min(l, to.get(o)!); }
    to.set(v, l);
  }
  const gain = (p: Bank['parts'][number]): number => p.verts.reduce((n, v) => n + w.levels[v]! - to.get(v)!, 0);
  // Uzavřená hradba stojící na svahu má venku jednu stranu, otevřená dvě; svah leží na té, kde je co kopat.
  const part = m.side === 'click' ? bank.parts[0] : [...bank.parts].sort((a, b) => gain(b) - gain(a))[0];
  if (!part) return 'U téhle hradby není volný terén.';
  const dig = new Set(part.verts.filter((v) => to.get(v)! < w.levels[v]!));
  bank.hold(dig);
  if (dig.size === 0) return m.side === 'click' ? 'Na téhle straně hradby žádný svah není.' : 'U téhle hradby není žádný svah k oříznutí.';
  return shapeOf(w, new Map([...dig].map((v) => [v, to.get(v)!])));
}

// ---------------------------------------------------------------- vyplnění mezi hradbami

export interface Fill { /** Úroveň vyplněného terénu; null = po vršek nejnižší z hradeb. */ level: number | null; /** Hradbám po vyplnění snížit výšku nad terénem, aby jejich vršek zůstal, kde byl. */ keep: boolean; /** V uzavřeném prostoru vyplnit celý, jinak jen pruh mezi dvěma nejbližšími hradbami. */ all: boolean }
const MAX_GAP = 24;

/** Nasype terén mezi hradby kolem místa (x, y). Zvenku zůstane, jaký je, rozdíl drží zeď. */
export function fillShape(w: World, x: number, y: number, m: Fill): Shaped {
  const W = w.w + 1;
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  if (!w.isLand(tx, ty)) return 'Klikni na zem mezi hradbami.';
  const wall = (i: number, j: number): boolean => isFort(w.structureAt(i, j)) && !w.viaductAt(i, j);
  if (wall(tx, ty)) return 'Klikni vedle hradby, do prostoru, který se má vyplnit.';
  const flood = (inside: (i: number, j: number) => boolean): Set<number> => {
    const out = new Set([w.tile(tx, ty)]);
    for (const t of out) for (const [dx, dy] of N4) { const [i, j] = [(t % w.w) + dx, Math.floor(t / w.w) + dy]; if (i >= 0 && j >= 0 && i < w.w && j < w.h && !wall(i, j) && inside(i, j)) out.add(w.tile(i, j)); }
    return out;
  };
  let area = flood(() => true);
  const closed = [...area].every((t) => w.isLand(t % w.w, Math.floor(t / w.w)));
  if (!closed || !m.all) {
    /** Kolik čtverců je v daném směru mezi dvěma hradbami. */
    const gap = (i: number, j: number, d: number, most: number): number => {
      const [dx, dy] = DIRS[d]!;
      let n = 1;
      for (const s of [1, -1]) for (let k = 1; ; k++) {
        const [a, b] = [i + dx * k * s, j + dy * k * s];
        if (n > most || !w.isLand(a, b)) return Infinity;
        // Šikmo se mezi dvěma čtverci téže zdi projít nedá.
        if (wall(a, b) || (d % 2 === 1 && wall(a - dx * s, b) && wall(a, b - dy * s))) break;
        n++;
      }
      return n;
    };
    const here = Math.min(...[0, 1, 2, 3].map((d) => gap(tx, ty, d, MAX_GAP)));
    if (here === Infinity) return 'Tohle místo neleží mezi dvěma hradbami.';
    area = flood((i, j) => w.isLand(i, j) && [0, 1, 2, 3].some((d) => gap(i, j, d, 2 * here + 1) <= 2 * here + 1));
  }

  const verts = new Set<number>();
  for (const t of area) {
    const [i, j] = [t % w.w, Math.floor(t / w.w)];
    for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as const) {
      // Průjezd brány zůstane, kde je, jinak by jím nešlo projít.
      if (w.isOuterVertex(a, b) || w.isUnderWall(a, b) || around(a, b).some(([p, q]) => { const s = w.structureAt(p, q); return isFort(s) && isPassage(s); })) continue;
      verts.add(b * W + a);
    }
  }
  const rim = new Set<number>();
  for (const t of area) for (const [dx, dy] of N8) { const [i, j] = [(t % w.w) + dx, Math.floor(t / w.w) + dy]; if (wall(i, j) && w.structureAt(i, j)!.type === 'wall') rim.add(w.tile(i, j)); }
  const topOf = (t: number): number => { const s = w.structures[t]!; return crestMiddle(w, t % w.w, Math.floor(t / w.w)) + riseOf(w.rules.walls[s.kind]!, s.high); };
  const solid = [...rim].filter((t) => !w.structures[t]!.ruined);
  if (m.level === null && solid.length === 0) return 'Kolem není hradba, podle které by se dala určit výška. Zvol ji posuvníkem.';
  const level = clamp(m.level ?? Math.floor(Math.min(...solid.map(topOf)) / LEVEL_H + 1e-6));
  const shape = shapeOf(w, new Map([...verts].map((v) => [v, Math.max(level, w.levels[v]!)])));
  if (shape.verts.length === 0) return 'Terén už tu tak vysoko je.';

  const raised = new Set(shape.verts);
  const highs = !m.keep ? [] : [...rim].flatMap((tile) => {
    const [i, j] = [tile % w.w, Math.floor(tile / w.w)];
    const s = w.structures[tile]!;
    const base = footMiddle(w, i, j);
    if (![j * W + i, j * W + i + 1, (j + 1) * W + i, (j + 1) * W + i + 1].some((v) => raised.has(v)) || level * LEVEL_H <= base) return [];
    const rule = w.rules.walls[s.kind]!;
    const miss = (high: number): number => Math.abs(Math.max(level * LEVEL_H, s.level ?? -Infinity) + riseOf(rule, high) - topOf(tile));
    const high = HEIGHTS.map((_, h) => h).reduce((a, b) => (miss(b) < miss(a) ? b : a), BATTLEMENT);
    return high === s.high ? [] : [{ tile, high }];
  });
  return { ...shape, ...(highs.length > 0 ? { highs } : {}), ...(closed ? {} : { note: 'Hotovo. Kde pruh mezi hradbami končí, zůstal svah.' }) };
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
