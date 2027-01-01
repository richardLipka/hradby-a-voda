import * as THREE from 'three';
import { houseStyle, SIDES, type Vine, vineProblem } from '../sim/houses';
import { footprint } from '../sim/walls';
import type { Season } from '../sim/rules';
import type { World } from '../sim/world';
import { type Seg, spot, tint } from './houseParts';
import { wallModel } from './wallModels';
import { hash, MeshBuilder, type V3, wood } from './meshBuilder';

/**
 * Popínavky: z kořene u paty zdi rostou po volných místech sloupce čtverce nad ním. Kde na zdi něco je (okno, dveře, balkon, střecha),
 * tam se neroste, takže větve otvory obcházejí. Co je holá zeď, pozná se z hotového modelu domu.
 */
const CELL = 0.05;
/** Kolik políček je na šířku čtverce. */
const ACROSS = Math.round(1 / CELL);
/** Jak daleko od kořene rostlina doroste. */
const REACH = { brectan: 3.1, ruze: 2.5, vistarie: 3 } as const;
const STEM = wood('#6b4f38');
const col = (...hex: string[]): THREE.Color[] => hex.map((h) => new THREE.Color(h));
const LEAVES: Record<Vine['kind'], Record<Season, THREE.Color[]>> = {
  brectan: { spring: col('#6fa348', '#5c9440'), summer: col('#4f8a3c', '#437a36', '#5d9646'), autumn: col('#5a8038', '#4d7434', '#a8603c'), winter: col('#47713c', '#3d6638') },
  ruze: { spring: col('#86b552', '#74a548'), summer: col('#5f9a42', '#528c3c'), autumn: col('#a8913c', '#8b9140', '#b5703a'), winter: [] },
  vistarie: { spring: col('#a3bd62', '#93b256', '#b09a58'), summer: col('#6fa648', '#62983f', '#7cb052'), autumn: col('#d8b743', '#c9a23a', '#b9b24a'), winter: [] },
};
/** Hrozny vistárie od špičky ke stopce. */
const WISTERIA = [col('#6a4bb0', '#9a7fd6', '#cdbdf0'), col('#7d55b8', '#b08ad8', '#e2cdf2')];
const ROSES = col('#d8435a', '#f08aa0', '#fbf0e4', '#f2c04c');
/** Jaký díl políček má list a jaký květ. */
const DENSE: Record<Vine['kind'], Record<Season, [number, number]>> = {
  brectan: { spring: [0.86, 0], summer: [0.94, 0], autumn: [0.86, 0], winter: [0.8, 0] },
  ruze: { spring: [0.42, 0.02], summer: [0.5, 0.13], autumn: [0.3, 0.035], winter: [0, 0] },
  vistarie: { spring: [0.4, 0.15], summer: [0.66, 0.012], autumn: [0.5, 0], winter: [0, 0] },
};

export interface Column {
  x: number; y: number; vine: Vine;
  /** Zeď po podlažích: kus a výška jeho paty a hlavy; null = podlaží tu zeď nemá. */
  floors: readonly ({ s: Seg; y0: number; y1: number } | null)[];
  seed: number;
}

export function vinesOn(m: MeshBuilder, w: World, list: readonly Column[], bare: readonly (readonly [number, number])[]): void {
  const all = m.points(0);
  const wall = [...bare].sort((a, b) => a[0] - b[0]);
  for (const c of list) grow(m, w, c, all, wall);
}

function grow(m: MeshBuilder, w: World, { x, y, vine, floors, seed }: Column, all: readonly number[], bare: readonly (readonly [number, number])[]): void {
  const [nx, nz] = SIDES[vine.d]!;
  const [cx, cz] = [x + 0.5, y + 0.5];
  const along = (px: number, pz: number): number => (px - cx) * nz - (pz - cz) * nx;
  const first = floors[0];
  if (!first) return;
  const line = ({ s }: { s: Seg }): number => (s.a[0] - cx) * nx + (s.a[1] - cz) * nz;
  const edge = line(first) + 0.05;
  const ground = (a: number): number => w.ground(cx + nx * edge + nz * a, cz + nz * edge - nx * a);
  const bottom = Math.min(ground(-0.45), ground(0), ground(0.45));
  const top = Math.max(...floors.map((f) => f?.y1 ?? bottom));
  const rows = Math.max(1, Math.ceil((top - bottom) / CELL));
  const at = (i: number): number => -0.5 + (i + 0.5) * CELL;
  const high = (j: number): number => bottom + (j + 0.5) * CELL;
  const floorAt = (h: number): (typeof floors)[number] => (h < first.y0 ? first : floors.find((f) => f && h >= f.y0 && h < f.y1) ?? null);

  const blocked = new Uint8Array(ACROSS * rows);
  for (let j = 0; j < rows; j++) for (let i = 0; i < ACROSS; i++) {
    const f = floorAt(high(j));
    const u = f ? at(i) + f.s.mid : -1;
    if (!f || u < 0.02 || u > f.s.len - 0.02 || high(j) < ground(at(i)) - 0.01) blocked[j * ACROSS + i] = 1;
  }
  let skip = 0;
  for (let t = 0; t < all.length; t += 9) {
    while (skip < bare.length && bare[skip]![1] <= t) skip++;
    if (skip < bare.length && t >= bare[skip]![0]) continue;
    let [a0, a1, h0, h1, o0, o1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
    for (let k = t; k < t + 9; k += 3) {
      const [px, h, pz] = [all[k]!, all[k + 1]!, all[k + 2]!];
      const [a, o] = [along(px, pz), (px - cx) * nx + (pz - cz) * nz];
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); h0 = Math.min(h0, h); h1 = Math.max(h1, h); o0 = Math.min(o0, o); o1 = Math.max(o1, o);
    }
    if (a1 < -0.5 || a0 > 0.5 || h1 < bottom || h0 > top) continue;
    const f = floorAt((Math.max(h0, bottom) + Math.min(h1, top)) / 2);
    const plane = f ? line(f) : edge - 0.05;
    if (o1 < plane + 0.004 || o0 > plane + 0.34) continue;
    // Přes úzkou římsu po celé šířce se rostlina přehoupne.
    if (a1 - a0 > 0.8 && h1 - h0 < 0.07 && o1 < plane + 0.05) continue;
    const [i0, i1] = [Math.max(0, Math.floor((a0 - 0.012 + 0.5) / CELL)), Math.min(ACROSS - 1, Math.floor((a1 + 0.012 + 0.5) / CELL))];
    const [j0, j1] = [Math.max(0, Math.floor((h0 - 0.012 - bottom) / CELL)), Math.min(rows - 1, Math.floor((h1 + 0.012 - bottom) / CELL))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * ACROSS + i] = 1;
  }

  climb(m, w, { vine, seed, edge: 2, rows, blocked, joined: () => true, lift: (n) => high(Math.floor(n / ACROSS)) - ground(at(n % ACROSS)),
    at: (n, off, da = 0, dh = 0) => {
      const [a, h] = [at(n % ACROSS) + da, high(Math.floor(n / ACROSS)) + dh];
      const f = floorAt(high(Math.floor(n / ACROSS))) ?? first;
      return spot(f.s, a + f.s.mid, h, off + (h < first.y0 ? 0.024 : 0));
    } });
}

/** Zeď rozdělená na políčka, po které rostlina leze. */
interface Ground {
  /** Kolikrát hůř se roste u kraje čtverce; na domě méně, tam bývá volno jen vedle oken. */
  edge: number;
  vine: Vine; seed: number; rows: number;
  blocked: Uint8Array;
  /** Navazují na sebe dvě sousední políčka? */
  joined: (n: number, k: number) => boolean;
  /** Jak vysoko je políčko nad zemí. */
  lift: (n: number) => number;
  /** Bod na políčku, off = jak daleko od zdi. */
  at: (n: number, off: number, da?: number, dh?: number) => V3;
}

function climb(m: MeshBuilder, w: World, { vine, seed, edge, rows, blocked, joined, lift, at: spotAt }: Ground): void {
  const at = (i: number): number => -0.5 + (i + 0.5) * CELL;
  // Kořen: volné místo u země, co nejblíž vybranému bodu, odkud se dá růst vzhůru.
  const wish = (hash(seed, 1) - 0.5) * 0.5;
  let [root, far] = [-1, Infinity];
  for (let i = 0; i < ACROSS; i++) {
    for (let j = 0; j < rows && lift(j * ACROSS + i) < 0.3; j++) {
      if (blocked[j * ACROSS + i]) continue;
      const d = Math.abs(at(i) - wish) + Math.abs(lift(j * ACROSS + i)) * 2;
      if (d < far) { far = d; root = j * ACROSS + i; }
    }
  }
  if (root < 0) return;

  // Okraj je roztřepený: do pár políček u kraje čtverce se roste těžko a jejich počet se pomalu mění s výškou.
  const fringe = (j: number, side: number): number => { const [b, f] = [Math.floor(j / 4), (j % 4) / 4]; return 3.6 * (hash(seed, b, side, 21) * (1 - f) + hash(seed, b + 1, side, 21) * f) - 0.4; };
  const cost = new Float64Array(ACROSS * rows).fill(Infinity);
  const from = new Int32Array(ACROSS * rows).fill(-1);
  const order: number[] = [];
  const done = new Uint8Array(ACROSS * rows);
  const limit = REACH[vine.kind];
  cost[root] = 0;
  // Políček je pár set, na hledání nejbližšího stačí halda z pole.
  const heap: [number, number][] = [[0, root]];
  while (heap.length > 0) {
    let best = 0;
    for (let i = 1; i < heap.length; i++) if (heap[i]![0] < heap[best]![0]) best = i;
    const [d, n] = heap[best]!;
    heap[best] = heap[heap.length - 1]!;
    heap.pop();
    if (done[n]) continue;
    done[n] = 1;
    order.push(n);
    const [i, j] = [n % ACROSS, Math.floor(n / ACROSS)];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const [p, q] = [i + a, j + b];
      if ((a === 0 && b === 0) || p < 0 || q < 0 || p >= ACROSS || q >= rows) continue;
      const k = q * ACROSS + p;
      if (blocked[k] || done[k] || !joined(n, k) || (a !== 0 && b !== 0 && (blocked[j * ACROSS + p] || blocked[q * ACROSS + i]))) continue;
      // Vzhůru se roste nejsnáz, do strany a dolů hůř; místy se neroste skoro vůbec.
      const step = CELL * Math.hypot(a, b) * (b > 0 ? 1 : b === 0 ? 1.7 : 2.4) * (0.7 + 1.1 * hash(seed, p, q)) * (p < fringe(q, 0) || ACROSS - 1 - p < fringe(q, 1) ? edge : 1);
      if (d + step < cost[k]! && d + step < limit) { cost[k] = d + step; from[k] = n; heap.push([d + step, k]); }
    }
  }

  m.mark(vine.kind);
  /** Kolik konců větví visí na políčku; podle toho jsou větve tlusté. */
  const load = new Uint16Array(ACROSS * rows);
  for (const n of order) if (hash(seed, n, 3) < (vine.kind === 'ruze' ? 0.1 : vine.kind === 'vistarie' ? 0.085 : 0.06)) for (let k = n; k >= 0; k = from[k]!) load[k]!++;
  const thick = (n: number): number => Math.min(vine.kind === 'vistarie' ? 0.024 : 0.016, 0.0045 + 0.0021 * Math.sqrt(load[n]!));
  for (const n of order) if (load[n]! > 0 && from[n]! >= 0) m.branch(spotAt(from[n]!, 0.01), spotAt(n, 0.01), thick(from[n]!), thick(n), tint(STEM, 0.9 + 0.2 * hash(seed, n, 4)), 3);
  const start = spotAt(root, 0.012);
  m.branch([start[0], w.ground(start[0], start[2]) - 0.05, start[2]], start, 0.022, thick(root), STEM, 5);

  /** Visí pod políčkem volná zeď? Jen tam se hrozen vejde, okno nezakryje. */
  const hangs = (n: number): boolean => [1, 2, 3, 4].every((k) => n - k * ACROSS >= 0 && !blocked[n - k * ACROSS]);
  for (const n of order) {
    // Ke kraji rostlina řídne; růže a vistárie mají listy jen kolem větví.
    const near = 1 - cost[n]! / limit;
    const close = vine.kind === 'brectan' || load[n]! > 0 || [1, -1, ACROSS, -ACROSS].some((k) => load[n + k]! > 0);
    if (close) sprout(m, vine.kind, w.climate.season, seed, n, CELL, Math.min(1, 0.25 + near * 2.2), (da, dh, off) => spotAt(n, off, da, dh), hangs(n));
  }
}

/**
 * List a květ na jednom místě rostliny. size = rozestup listů, thick = jak je tu rostlina hustá, at = bod kousek stranou, výš a dál od podkladu.
 */
export function sprout(m: MeshBuilder, kind: Vine['kind'], season: Season, seed: number, n: number, size: number, thick: number, at: (da: number, dh: number, off: number) => V3, hangs = true, /** Loubí je vidět zvenku i zevnitř. */ both = false): void {
  const [green, bloom] = DENSE[kind][season];
  const tones = LEAVES[kind][season];
  if (tones.length > 0 && hash(seed, n, 5) < green * thick) {
    const turn = (hash(seed, n, 7) - 0.5) * 1.7;
    const [da, dh] = [(hash(seed, n, 8) - 0.5) * size * 0.7, (hash(seed, n, 9) - 0.5) * size * 0.7];
    const off = 0.016 + 0.012 * hash(seed, n, 10);
    const tone = tint(tones[Math.floor(hash(seed, n, 11) * tones.length)]!, 0.86 + 0.3 * hash(seed, n, 12));
    const leaf = (x: number, y: number, r: number, slim: number, angle: number): void => {
      const [co, si] = [Math.cos(angle), Math.sin(angle)];
      const p = (a: number, b: number, o: number): V3 => at(da + x + a * co - b * si, dh + y + a * si + b * co, off + o);
      const q = [p(0, -r, 0.014), p(r * slim, 0, 0.004), p(0, r * 0.7, 0), p(-r * slim, 0, 0.004)] as const;
      m.quad(...q, tone);
      if (both) m.quad(q[3], q[2], q[1], q[0], tone);
    };
    // Vistárie má zpeřené listy: několik úzkých lístků vedle sebe.
    if (kind === 'vistarie') for (const k of [-1, 0, 1]) leaf(k * size * 0.42, -Math.abs(k) * size * 0.1, size * (0.8 - 0.12 * Math.abs(k)), 0.36, turn * 0.4 + k * 0.75);
    else leaf(0, 0, size * (kind === 'brectan' ? 0.78 : 0.62) * (0.8 + 0.5 * hash(seed, n, 6)), 0.78, turn);
  }
  if (bloom === 0 || hash(seed, n, 13) >= bloom) return;
  if (kind === 'vistarie') {
    if (!hangs) return;
    const [low, mid, high] = WISTERIA[Math.floor(hash(seed, 2) * WISTERIA.length)]!;
    const [x, y, z] = at(0, 0, 0.042);
    const long = 0.13 + 0.07 * hash(seed, n, 15);
    const k = 0.92 + 0.16 * hash(seed, n, 14);
    m.prism(x, z, 5, 0.021, 0.026, y - long * 0.38, y, () => tint(high!, k), n);
    m.prism(x, z, 5, 0.014, 0.022, y - long * 0.72, y - long * 0.36, () => tint(mid!, k), n + 0.4);
    m.prism(x, z, 4, 0.003, 0.015, y - long, y - long * 0.7, () => tint(low!, k), n);
    return;
  }
  m.blob(...at(0, 0, 0.034), 0.019, 0.019, 0.019, 0.12, n, tint(ROSES[Math.floor(hash(seed, 2) * ROSES.length)]!, 0.92 + 0.16 * hash(seed, n, 14)), 0);
}

// ---------------------------------------------------------------- hradby, věže a brány

/** Jak daleko od středu čtverce je líc zdi; pro náhled a výběr myší. */
export function vineFace(w: World, x: number, y: number): number {
  const s = w.structureAt(x, y)!;
  if (s.type === 'house') return 0.5 - houseStyle(w, s).inset;
  return s.type === 'wall' ? w.rules.walls[s.kind]!.widths[s.thick]! / 2 : s.type === 'tower' ? (s.size === 2 ? 0.3 : 0.35) : 0.36;
}

/** O kolik se smí líc mezi sousedními políčky posunout, aby rostlina pokračovala. */
const STEP = 0.07;
/**
 * Popínavky na čtverci hradby. Zeď může být šikmá, kulatá i se zuby, proto se její líc změří z hotového modelu: pro každé políčko
 * nejbližší plocha při pohledu ze strany d. Přes střílnu, vrata ani pod římsu se neroste.
 */
export function wallVines(m: MeshBuilder, w: World, x: number, y: number): void {
  const s = w.structureAt(x, y);
  if (!s?.vines || s.type === 'house' || s.type === 'bridge' || s.ruined) return;
  const body = new MeshBuilder();
  for (const [i, j] of footprint(s.type, s.size, s.dir)) {
    const [px, py] = [x - s.at[0] + i, y - s.at[1] + j];
    const o = w.isLand(px, py) ? w.structureAt(px, py) : null;
    if (o && o.type === s.type) wallModel(body, w, px, py, o);
  }
  const [p, c] = [body.points(0), body.shades()];
  for (const vine of s.vines) if (vineProblem(w, x, y, vine.d) === null) onWall(m, w, x, y, vine, p, c);
}

function onWall(m: MeshBuilder, w: World, x: number, y: number, vine: Vine, p: readonly number[], c: readonly number[]): void {
  const [nx, nz] = SIDES[vine.d]!;
  const [cx, cz] = [x + 0.5, y + 0.5];
  const ground = (a: number): number => w.ground(cx + nx * 0.49 + nz * a, cz + nz * 0.49 - nx * a);
  const bottom = Math.min(ground(-0.45), ground(0), ground(0.45));
  let top = bottom;
  for (let i = 1; i < p.length; i += 3) top = Math.max(top, p[i]!);
  const rows = Math.max(1, Math.ceil((top - bottom) / CELL));
  const face = new Float64Array(ACROSS * rows).fill(-Infinity);
  const blocked = new Uint8Array(ACROSS * rows);
  for (let t = 0; t < p.length; t += 9) {
    const v = [0, 3, 6].map((k) => { const [dx, dz] = [p[t + k]! - cx, p[t + k + 2]! - cz]; return [dx * nz - dz * nx, p[t + k + 1]! - bottom, dx * nx + dz * nz] as const; });
    const [[a0, h0, o0], [a1, h1, o1], [a2, h2, o2]] = v as [typeof v[0], typeof v[0], typeof v[0]];
    const area = (a1 - a0) * (h2 - h0) - (a2 - a0) * (h1 - h0);
    if (Math.abs(area) < 1e-9) continue;
    const dark = c[t]! + c[t + 1]! + c[t + 2]! < 0.16;
    const [i0, i1] = [Math.max(0, Math.ceil((Math.min(a0, a1, a2) + 0.5) / CELL - 0.5)), Math.min(ACROSS - 1, Math.floor((Math.max(a0, a1, a2) + 0.5) / CELL - 0.5))];
    const [j0, j1] = [Math.max(0, Math.ceil(Math.min(h0, h1, h2) / CELL - 0.5)), Math.min(rows - 1, Math.floor(Math.max(h0, h1, h2) / CELL - 0.5))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [a, h] = [-0.5 + (i + 0.5) * CELL, (j + 0.5) * CELL];
      const u = ((a - a0) * (h2 - h0) - (a2 - a0) * (h - h0)) / area;
      const q = ((a1 - a0) * (h - h0) - (a - a0) * (h1 - h0)) / area;
      if (u < -1e-6 || q < -1e-6 || u + q > 1 + 1e-6) continue;
      const out = o0 + u * (o1 - o0) + q * (o2 - o0);
      const n = j * ACROSS + i;
      if (out > face[n]!) { face[n] = out; blocked[n] = dark ? 1 : 0; }
    }
  }
  // Líc hluboko za středem čtverce patří už něčemu jinému.
  for (let n = 0; n < face.length; n++) if (face[n]! < -0.25) blocked[n] = 1;
  // Vrata a průjezd brány zůstanou volné: co je uprostřed zapuštěné za líc, na to se neroste.
  if (w.structureAt(x, y)!.type === 'gate') for (let j = 0; j < rows; j++) {
    const row = face.subarray(j * ACROSS, (j + 1) * ACROSS);
    const front = Math.max(...row);
    for (let i = 3; i < ACROSS - 3; i++) if (row[i]! < front - 0.06) blocked[j * ACROSS + i] = 1;
  }
  const joined = (n: number, k: number): boolean => Math.abs(face[n]! - face[k]!) <= STEP;
  const lean = (n: number, k: number): number => (k >= 0 && k < face.length && !blocked[k] && joined(n, k) ? face[k]! - face[n]! : 0);
  climb(m, w, { vine, edge: 40, seed: Math.floor(hash(x * 131 + y, vine.d, 5) * 1e6), rows, blocked, joined,
    lift: (n) => bottom + (Math.floor(n / ACROSS) + 0.5) * CELL - ground(-0.5 + ((n % ACROSS) + 0.5) * CELL),
    at: (n, off, da = 0, dh = 0) => {
      const i = n % ACROSS;
      const side = (da > 0 ? (i < ACROSS - 1 ? lean(n, n + 1) : 0) : i > 0 ? -lean(n, n - 1) : 0) / CELL;
      const up = (dh > 0 ? lean(n, n + ACROSS) : -lean(n, n - ACROSS)) / CELL;
      const o = face[n]! + side * da + up * dh + off * Math.hypot(1, side);
      const a = -0.5 + (i + 0.5) * CELL + da;
      return [cx + nx * o + nz * a, bottom + (Math.floor(n / ACROSS) + 0.5) * CELL + dh, cz + nz * o - nx * a];
    } });
}
