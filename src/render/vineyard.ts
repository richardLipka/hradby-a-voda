import { type CropRule, type Season, SEASONS } from '../sim/rules';
import { SIDES } from '../sim/houses';
import type { World } from '../sim/world';
import { terraced } from '../sim/fieldItems';
import { orangery } from './citrus';
import { c, IRON, WOOD } from './clutterParts';
import { cropModel } from './clutterModels';
import { hopGarden } from './hops';
import { STONE, tint } from './houseParts';
import { hash, MeshBuilder, paint, Surface, type V3 } from './meshBuilder';

/**
 * Plodiny na terasách. Obilí a zelenina mají ve svahu jeden stupeň zpevněný udusanou hlínou, kamenné zídky mají jen vinice a chmelnice. Vinice má na čtverec dva řádky podél vrstevnice a ve svahu dva stupně, na každém jeden řádek. Citrusová zahrada má stupeň jediný
 * a nad ním dřevěnou konstrukci (citrus.ts). Stupeň je rovná půda, která začíná na terénu u svého horního kraje, a pod ní suchá zídka.
 * Po každých dvou čtvercích vede pěšina, ve svahu kolmo nahoru, na rovině mezi řádky; tam ji navíc po každých čtyřech protíná pěšina napříč řádky.
 */

/** Od jakého spádu čtverce se staví terasa. */
export const TERRACED = 0.08;
/** Šířka pěšiny a výška půdy nad terénem. */
const [PATH, OVER] = [0.24, 0.012];
/** Kolik stupňů má čtverec ve svahu. */
const stepsOf = (crop: CropRule): number => (crop.look === 'vineyard' ? 2 : 1);
const EARTH = paint(c('#a9805a'), Surface.Packed);
/** Po kolika čtvercích vede na rovině pěšina napříč řádky. */
const CROSS = 4;
/** Jak daleko se počítají čtverce ke kraji vinice. */
export const REACH = 24;

export interface Plot {
  /** Osa řádků: 0 = od západu na východ, 1 = od severu na jih. */
  axis: 0 | 1;
  slope: boolean;
  /** Na které straně čtverce vede pěšina: ve svahu −1 a 1 podél řádků, na rovině napříč. */
  path: -1 | 0 | 1;
  /** Na rovině: na kterém konci řádků vede pěšina, která je protíná. */
  cross?: -1 | 0 | 1;
}

/** Kolik čtverců stejné vinice pokračuje z čtverce t na stranu d a jaké číslo má poslední z nich. */
export type Run = (t: number, d: number) => { n: number; id: number };
export const runOf = (w: World): Run => (t, d) => {
  const [dx, dy] = SIDES[d]!;
  let [n, x, y] = [0, t % w.w, Math.floor(t / w.w)];
  while (n < REACH && w.isLand(x + dx, y + dy) && w.fields[w.tile(x + dx, y + dy)] === w.fields[t]) { x += dx; y += dy; n++; }
  return { n, id: w.tile(x, y) };
};

/** Jak je vinice na čtverci rozměřená; along = delší strana pole na rovině vede na jih. */
export function plotOf(w: World, x: number, y: number, along: boolean, run: Run = runOf(w)): Plot {
  const t = w.tile(x, y);
  const grade = (i: number, j: number): [number, number] => { const [a, b, d, e] = w.corners(i, j) as [number, number, number, number]; return [(b + d - a - e) / 2, (e + d - a - b) / 2]; };
  // Rovný stupeň uprostřed svahu se řídí svahem kolem, jinak by na něm řádky vedly napříč.
  let [gx, gz] = [0, 0];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    if (!w.isLand(x + i, y + j) || w.fields[w.tile(x + i, y + j)] !== w.fields[t]) continue;
    const [a, b] = grade(x + i, y + j);
    const near = i === 0 && j === 0 ? 4 : 1;
    gx += Math.abs(a) * near; gz += Math.abs(b) * near;
  }
  const slope = Math.max(gx, gz) > TERRACED;
  const axis = slope ? (gx > gz ? 1 : 0) : along ? 1 : 0;
  // Pěšiny se počítají kolmo na to, kudy vedou, od konce vinice s menším číslem čtverce; na křivé síti je to číslo buňky, aby vyšly v každém kusu mapy stejně.
  const every = (d: number, n: number): -1 | 0 | 1 => {
    const [lo, hi] = [run(t, d + 2), run(t, d)];
    const from = lo.id <= hi.id ? -1 : 1;
    const i = from < 0 ? lo.n : hi.n;
    return i > 0 && i % n === 0 ? from : 0;
  };
  return { axis, slope, path: every(slope ? axis : 1 - axis, 2), cross: slope ? 0 : every(axis, CROSS) };
}

/** Řádek révy mezi u0 a u1: kůly, drát a keře; y je půda. */
function row(at: (u: number, v: number, y: number) => V3, m: MeshBuilder, crop: CropRule, season: Season, seed: number, u0: number, u1: number, v: number, soil: (u: number) => number): void {
  const { state, height: h, color, accent } = crop.seasons[season];
  const tall = Math.max(...SEASONS.map((s) => crop.seasons[s].height)) * 1.08;
  const n = Math.max(2, Math.round((u1 - u0) / 0.22));
  const post = tint(WOOD, 0.85);
  const end = (u: number): void => { m.branch(at(u, v, soil(u) - 0.05), at(u, v, soil(u) + tall), 0.011, 0.009, post, 4); };
  end(u0 + 0.03);
  end((u0 + u1) / 2);
  for (const k of [0.55, 0.9]) m.branch(at(u0 + 0.03, v, soil(u0) + tall * k), at(u1, v, soil(u1) + tall * k), 0.0025, 0.0025, IRON, 3);
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n + 0.02 * (hash(seed, i, 1) - 0.5);
    const y = soil(u);
    const top = tall * 0.55;
    m.branch(at(u, v, y - 0.02), at(u + 0.02, v + 0.015 * (hash(seed, i, 2) - 0.5), y + top), 0.011, 0.007, c('#5d4430'), 4);
    for (const k of [-1, 1]) m.branch(at(u + 0.02, v, y + top), at(u + k * 0.09, v, y + top + 0.02), 0.006, 0.004, c('#5d4430'), 3);
    if (state === 'bare') continue;
    for (let b = 0; b < 3; b++) {
      const p = at(u + (b - 1) * 0.07, v + 0.02 * (hash(seed, i, b, 3) - 0.5), y + top + (h - top) * (0.35 + 0.35 * hash(seed, i, b, 4)));
      m.blob(...p, 0.055, Math.max(0.03, (h - top) * 0.62), 0.05, 0.3, seed + i * 3 + b, tint(c(color), 0.85 + 0.3 * hash(seed, i, b, 5)), -1);
    }
    // Hrozny visí pod listy po obou stranách řádku.
    if (state === 'ripe') for (const k of [-1, 1]) m.blob(...at(u + 0.04 * k, v + 0.045 * k, y + top * 0.96), 0.017, 0.034, 0.017, 0.1, i, c(accent), -1);
  }
}

/** Jeden čtverec vinice. ground = výška terénu v (u, v); u vede podél řádků, v ze svahu dolů, obojí od −0,5 do 0,5. */
export function vineyardModel(m: MeshBuilder, crop: CropRule, season: Season, seed: number, o: { at: (u: number, v: number, y: number) => V3; ground: (u: number, v: number) => number; plot: Plot; /** Vede hned za koncem −u a +u schodiště sousedního čtverce? */ stairs?: [boolean, boolean]; /** Zrcadlené osy obracejí trojúhelníky. */ flip: boolean; /** Kde pokračuje stejná vinice: u −, u +, v −, v +. */ next: readonly [boolean, boolean, boolean, boolean] }): void {
  const { at, ground, plot, next } = o;
  const quad = (a: V3, b: V3, d: V3, e: V3, k: ReturnType<typeof c>): void => { if (o.flip) m.quad(e, d, b, a, k); else m.quad(a, b, d, e, k); };
  const soil = c(crop.soil);
  const walk = tint(c('#b79e73'), 1.02);
  const steps = plot.slope ? stepsOf(crop) : 1;
  /** Kde stupeň i začíná a končí ve směru ze svahu dolů. */
  const from = (i: number): number => -0.5 + i / steps;
  /** Nejvyšší terén ve sloupci: terasa z něj nikde nesmí vykukovat. */
  const level = (u: number, i: number): number => Math.max(ground(u, from(i)), ground(u, (from(i) + from(i + 1)) / 2), ground(u, from(i + 1))) + OVER;
  const surface = (u: number, v: number, i: number): number => (plot.slope ? level(u, i) : ground(u, v) + OVER);
  /** Pěšina na konci řádků. */
  const end = plot.slope ? plot.path : plot.cross ?? 0;
  const aside = end !== 0;
  const [u0, u1] = [end < 0 ? -0.5 + PATH : -0.5, end > 0 ? 0.5 - PATH : 0.5];
  const across = !plot.slope && plot.path !== 0;
  const [v0, v1] = [across && plot.path < 0 ? -0.5 + PATH : -0.5, across && plot.path > 0 ? 0.5 - PATH : 0.5];
  const citrus = crop.look === 'citrus';
  /** Obyčejné pole: půdu i rostliny dodá cropModel, tady vzniknou jen stěny terasy. */
  const plain = !terraced(crop);
  const stony = crop.look === 'vineyard' || crop.look === 'hops';
  // Ve skleníku je půda holá, sníh zůstane na střeše.
  m.sheltered = citrus && season === 'winter';
  const N = 4;
  if (!plain) for (let i = 0; i < N; i++) {
    const [a, b] = [u0 + ((u1 - u0) * i) / N, u0 + ((u1 - u0) * (i + 1)) / N];
    for (let j = 0; j < 2; j++) {
      const [p, q] = [v0 + ((v1 - v0) * j) / 2, v0 + ((v1 - v0) * (j + 1)) / 2];
      const top = (u: number, v: number): number => surface(u, v, steps === 2 ? j : 0);
      quad(at(a, q, top(a, q)), at(b, q, top(b, q)), at(b, p, top(b, p)), at(a, p, top(a, p)), tint(soil, 0.96 + 0.1 * hash(seed, i, j)));
      if (citrus) continue;
      // Hrůbek pod řádkem.
      const mid = (p + q) / 2;
      for (const k of [-1, 1]) { const e = mid + k * 0.07; const s: [V3, V3, V3, V3] = [at(a, e, top(a, e)), at(b, e, top(b, e)), at(b, mid, top(b, mid) + 0.022), at(a, mid, top(a, mid) + 0.022)]; if (k > 0) quad(s[0], s[1], s[2], s[3], tint(soil, 0.9)); else quad(s[1], s[0], s[3], s[2], tint(soil, 1.06)); }
    }
  }
  m.sheltered = false;
  const open: [boolean, boolean, boolean, boolean] = [next[0] && end >= 0, next[1] && end <= 0, next[2] && !plot.slope && !(across && plot.path < 0), next[3] && !plot.slope && !(across && plot.path > 0)];
  if (citrus) {
    m.sheltered = season === 'winter';
    slabs();
    m.sheltered = false;
  }
  if (citrus) orangery(m, crop, season, seed, { at, quad, soil: (u, v) => surface(u, v, 0), u: [u0, u1], v: [v0, v1], open });
  else if (crop.look === 'hops') hopGarden(m, crop, season, seed, { at, soil: (u, v) => surface(u, v, 0) + 0.01, u: [u0, u1], v: [v0, v1], open });
  else if (!plain) for (const j of [0, 1]) { const v = v0 + (v1 - v0) * (0.25 + j / 2); row(at, m, crop, season, seed + Math.round(v * 100), u0 + 0.02, u1, v, (u) => surface(u, v, steps === 2 ? j : 0) + 0.015); }

  /** Úzké kamenné cestičky podél vrstevnice po obou stranách stromků. */
  function lanes(): [number, number][] { const [mid, half] = [(v0 + v1) / 2, (v1 - v0) / 2]; return [-1, 1].map((k) => { const v = mid + k * half * 0.56; return [v - 0.065, v + 0.065]; }); }
  function slabs(): void {
    for (const [j, [p, q]] of lanes().entries()) {
      const n = Math.max(3, Math.round((u1 - u0) / 0.14));
      for (let i = 0; i < n; i++) {
        const [a, b] = [u0 + ((u1 - u0) * (i + 0.03)) / n, u0 + ((u1 - u0) * (i + 0.97)) / n];
        const [x, y] = [0.02 * hash(seed, i, j, 41), 0.02 * hash(seed, i, j, 42)];
        const h = (u: number, v: number): number => surface(u, v, 0) + 0.014 + 0.006 * hash(seed, i, j, 43);
        const color = tint(STONE, 0.94 + 0.24 * hash(seed, i, j, 44));
        quad(at(a, q - y, h(a, q)), at(b, q - y, h(b, q)), at(b, p + x, h(b, p)), at(a, p + x, h(a, p)), color);
      }
    }
  }
  /** Kamenné stupínky, po kterých se z cestičky sejde na schodiště vedle terasy. */
  function links(): void {
    for (const [side, here] of [[-1, end < 0 || o.stairs?.[0]], [1, end > 0 || o.stairs?.[1]]] as const) {
      if (!here) continue;
      const edge = side < 0 ? u0 : u1;
      const floor = level(edge, 0);
      for (const [j, [p, q]] of lanes().entries()) {
        const low = (v: number): number => ground(Math.min(0.5, Math.max(-0.5, edge + side * 0.05)), v) + OVER;
        const drop = floor - low((p + q) / 2);
        const n = Math.min(3, Math.ceil(drop / 0.1) - 1);
        for (let i = 0; i < n; i++) {
          const y = floor - (drop * (i + 1)) / (n + 1);
          const [a, b] = [edge + side * 0.055 * i, edge + side * 0.055 * (i + 1)];
          const [l, r] = side < 0 ? [b, a] : [a, b];
          const color = tint(STONE, 0.95 + 0.15 * hash(seed, i, j, 45));
          const foot = Math.min(low(p), low(q)) - 0.03;
          quad(at(l, q, y), at(r, q, y), at(r, p, y), at(l, p, y), color);
          quad(at(l, q, foot), at(r, q, foot), at(r, q, y), at(l, q, y), tint(color, 0.85));
          quad(at(r, p, foot), at(l, p, foot), at(l, p, y), at(r, p, y), tint(color, 0.8));
          if (side > 0) quad(at(b, q, foot), at(b, p, foot), at(b, p, y), at(b, q, y), tint(color, 0.9)); else quad(at(b, p, foot), at(b, q, foot), at(b, q, y), at(b, p, y), tint(color, 0.9));
        }
      }
    }
  }

  if (!plot.slope) {
    const strip = (a: number, b: number, p: number, q: number, i: number): void => quad(at(a, q, surface(a, q, 0)), at(b, q, surface(b, q, 0)), at(b, p, surface(b, p, 0)), at(a, p, surface(a, p, 0)), tint(walk, 0.97 + 0.08 * hash(seed, i, 9)));
    if (across) { const [p, q] = plot.path < 0 ? [-0.5, v0] : [v1, 0.5]; for (let i = 0; i < 2; i++) strip(-0.5 + i / 2, i / 2, p, q, i); }
    if (aside) { const [a, b] = end < 0 ? [-0.5, u0] : [u1, 0.5]; for (let i = 0; i < 2; i++) strip(a, b, v0 + ((v1 - v0) * i) / 2, v0 + ((v1 - v0) * (i + 1)) / 2, i + 4); }
    return;
  }

  /** Suchá zídka podél úsečky: kameny po řádcích od terénu k půdě; out = kam kouká. */
  const wall = (point: (t: number) => [number, number], length: number, out: [number, number], top: (t: number) => number, key: number, /** Na čem zídka stojí, když ne na terénu. */ base?: (t: number) => number, /** Kde stěna končí volným rohem; tam se dotáhne k sousední. */ ends: readonly [boolean, boolean] = [false, false]): void => {
    const [[a0, b0], [a1, b1]] = [point(0), point(1)];
    const along = [(a1 - a0) / length, (b1 - b0) / length] as const;
    const low = (t: number): number => (base ? base(t) : ground(...point(t))) - 0.03;
    const n = Math.max(2, Math.round(length / 0.125));
    for (let i = 0; i < n; i++) {
      const [s, e] = [i / n, (i + 1) / n];
      if (Math.max(top(s) - low(s), top(e) - low(e)) < 0.07) continue;
      // Tmavé jádro zídky, aby spárami neprosvítal svah.
      const back = ([pu, pv]: [number, number], h: number): V3 => at(pu, pv, h);
      quad(back(point(s), low(s)), back(point(e), low(e)), back(point(e), top(e)), back(point(s), top(s)), tint(stony ? STONE : EARTH, stony ? 0.45 : 0.7));
      if (!stony) {
        // Udusaná hlína: hladká stěna mírně nakloněná do svahu, na ní je vidět, jak se dusala po vrstvách.
        const layers = Math.max(1, Math.round(Math.max(top(s) - low(s), top(e) - low(e)) / 0.07));
        const f = (t: number, k: number): V3 => { const [pu, pv] = point(t); const k1 = 0.035 * (1 - k) + 0.004; const e1 = t === 0 && ends[0] ? -k1 : t === 1 && ends[1] ? k1 : 0; return at(pu + out[0] * k1 + along[0] * e1, pv + out[1] * k1 + along[1] * e1, low(t) + (top(t) + 0.014 - low(t)) * k); };
        for (let r = 0; r < layers; r++) quad(f(s, r / layers), f(e, r / layers), f(e, (r + 1) / layers), f(s, (r + 1) / layers), tint(EARTH, 0.9 + 0.17 * hash(key, r, Math.round(top(0) * 20))));
        const rim = (t: number, k: number): V3 => { const [pu, pv] = point(t); return at(pu + out[0] * k, pv + out[1] * k, top(t) + 0.014); };
        quad(rim(s, 0.004), rim(e, 0.004), rim(e, -0.045), rim(s, -0.045), tint(EARTH, 1.1));
        continue;
      }
      const rows = Math.max(1, Math.round((Math.max(top(s) - low(s), top(e) - low(e))) / 0.085));
      for (let r = 0; r < rows; r++) {
        const bump = 0.006 + 0.016 * hash(seed, key, i, r);
        const [a, b] = [point(s), point(e)];
        const y = (t: number, k: number): number => low(t) + (top(t) + 0.02 - low(t)) * k;
        const f = ([pu, pv]: [number, number], h: number, k: number): V3 => at(pu + out[0] * k, pv + out[1] * k, h);
        const [k0, k1] = [r / rows, (r + 1) / rows - 0.05 / rows];
        const face: [V3, V3, V3, V3] = [f(a, y(s, k0), bump), f(b, y(e, k0), bump), f(b, y(e, k1), bump), f(a, y(s, k1), bump)];
        const color = tint(STONE, 0.72 + 0.32 * hash(seed, key, i, r, 6));
        quad(...face, color);
        // Poslední řádek má vršek z plochých kamenů.
        if (r === rows - 1) quad(f(a, y(s, k1), bump), f(b, y(e, k1), bump), f(b, y(e, k1), -0.05), f(a, y(s, k1), -0.05), tint(color, 1.15));
      }
    }
  };
  // Dolní hrana terasy a boky, kde vinice končí nebo kde vede pěšina.
  const width = u1 - u0;
  for (let i = 0; i < steps; i++) {
    const [p, q] = [from(i), from(i + 1)];
    const under = i + 1 < steps ? (t: number): number => level(u0 + width * t, i + 1) : undefined;
    wall((t) => [u0 + width * t, q], width, [0, 1], (t) => level(u0 + width * t, i), 1 + i * 10, under, [end < 0 || !next[0], end > 0 || !next[1]]);
    if (end > 0 || !next[1]) wall((t) => [u1, q - (q - p) * t], q - p, [1, 0], () => level(u1, i), 3 + i * 10, undefined, [true, false]);
    if (end < 0 || !next[0]) wall((t) => [u0, p + (q - p) * t], q - p, [-1, 0], () => level(u0, i), 4 + i * 10, undefined, [false, true]);
  }
  if (!next[2]) wall((t) => [u1 - width * t, -0.5], width, [0, -1], (t) => level(u1 - width * t, 0), 2);
  if (citrus) links();
  if (!aside) return;
  // Pěšina do svahu: nízké kamenné schůdky, každý začíná na terénu.
  const [p, q] = plot.path < 0 ? [-0.5, u0] : [u1, 0.5];
  const drop = Math.abs(ground((p + q) / 2, -0.5) - ground((p + q) / 2, 0.5));
  const stairs = Math.max(2, Math.round(drop / 0.09));
  for (let i = 0; i < stairs; i++) {
    const [a, b] = [-0.5 + i / stairs, -0.5 + (i + 1) / stairs];
    const y = (u: number): number => Math.max(ground(u, a), ground(u, b)) + OVER;
    const color = tint(i % 2 ? walk : tint(STONE, 1.02), 0.95 + 0.1 * hash(seed, i, 8));
    quad(at(p, b, y(p)), at(q, b, y(q)), at(q, a, y(q)), at(p, a, y(p)), color);
    quad(at(p, b, ground(p, b) - 0.02), at(q, b, ground(q, b) - 0.02), at(q, b, y(q)), at(p, b, y(p)), tint(STONE, 0.8));
  }
}

/** Výška půdy terasy s jedním stupněm pod bodem [px, pz]: jako terén u jejího horního kraje. */
function terraceTop(w: World, x: number, y: number, axis: 0 | 1, px: number, pz: number): number {
  const inside = (n: number, lo: number): number => Math.min(lo + 0.9995, Math.max(lo + 0.0005, n));
  return Math.max(...[0, 0.5, 1].map((v) => (axis === 0 ? w.bareGround(inside(px, x), inside(y + v, y)) : w.bareGround(inside(x + v, x), inside(pz, y))))) + OVER * 2.5;
}
/** Na čem stojí věc uprostřed pole; null = pole je rovné, stojí na terénu. */
export function fieldFloor(w: World, x: number, y: number): number | null {
  if (!w.fields[w.tile(x, y)]) return null;
  const { slope, axis } = plotOf(w, x, y, false);
  return slope ? terraceTop(w, x, y, axis, x + 0.5, y + 0.5) + 0.02 : null;
}

/** Čtverec vinice na mapě. */
export function plantVineyard(m: MeshBuilder, w: World, x: number, y: number, crop: CropRule, season: Season, seed: number, along: (x: number, y: number) => boolean, run?: Run): void {
  const found = plotOf(w, x, y, along(x, y), run);
  const plain = !terraced(crop);
  // Obyčejné pole pěšiny nemá, ve svahu jsou to jen souvislé stupně.
  const plot: Plot = plain ? { ...found, path: 0, cross: 0 } : found;
  const k = w.fields[w.tile(x, y)]!;
  // v míří ze svahu dolů.
  const high = (i: number, j: number): number => w.bareGround(x + 0.5 + i * 0.49, y + 0.5 + j * 0.49);
  const down = plot.axis === 0 ? (high(0, -1) >= high(0, 1) ? 1 : -1) : high(-1, 0) >= high(1, 0) ? 1 : -1;
  // Na rovině se v neobrací, pěšina má stranu podle mapy.
  const s = plot.slope ? down : 1;
  const place = (u: number, v: number): [number, number] => (plot.axis === 0 ? [x + 0.5 + u, y + 0.5 + v * s] : [x + 0.5 + v * s, y + 0.5 + u]);
  const inside = (n: number, lo: number): number => Math.min(lo + 0.9995, Math.max(lo + 0.0005, n));
  /** Navazuje terasa bez mezery? Pěšina souseda na společné hraně ji přeruší. */
  const same = (u: number, v: number): boolean => {
    const [px, py] = place(u, v);
    const [i, j] = [Math.floor(px), Math.floor(py)];
    if (!w.isLand(i, j) || w.fields[w.tile(i, j)] !== k) return false;
    const other = plotOf(w, i, j, along(i, j), run);
    return other.slope === plot.slope && other.axis === plot.axis && (!plot.slope || u === 0 || plain || other.path !== -u);
  };
  /** Vede hned za hranou u schodiště sousedního čtverce? */
  const stair = (u: number): boolean => { const [px, py] = place(u, 0); const [i, j] = [Math.floor(px), Math.floor(py)]; return plot.slope && !plain && w.isLand(i, j) && w.fields[w.tile(i, j)] === k && plotOf(w, i, j, along(i, j), run).path === -u; };
  if (plain) {
    const one = new MeshBuilder();
    cropModel(one, crop, season, seed);
    m.stamp(one, x + 0.5, 0, y + 0.5, plot.axis === 0 ? 0 : Math.PI / 2, 1, (px, pz) => terraceTop(w, x, y, plot.axis, px, pz));
  }
  vineyardModel(m, crop, season, seed, {
    stairs: [stair(-1), stair(1)], plot, flip: (plot.axis === 0) !== (s > 0),
    at: (u, v, h) => { const [px, pz] = place(u, v); return [px, h, pz]; },
    ground: (u, v) => { const [px, pz] = place(u, v); return w.bareGround(inside(px, x), inside(pz, y)); },
    next: [same(-1, 0), same(1, 0), same(0, -1), same(0, 1)],
  });
}

/** Kousek vinice na rovině pro katalog. */
export function vineyardSample(m: MeshBuilder, crop: CropRule, season: Season, seed: number): void {
  vineyardModel(m, crop, season, seed, { plot: { axis: 0, slope: false, path: 0 }, flip: false, at: (u, v, y) => [u, y, v], ground: () => 0, next: [true, true, true, true] });
}
