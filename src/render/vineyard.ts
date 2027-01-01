import { type CropRule, type Season, SEASONS } from '../sim/rules';
import type { World } from '../sim/world';
import { terraced } from '../sim/fieldItems';
import { type Fields, LANE, LANE_W, OVER, PATH, type Plot, Terraces } from '../sim/terraces';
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

const EARTH = paint(c('#a9805a'), Surface.Packed);

/** Rozvržení pro celou čtvercovou mapu; drží se, dokud se nic nezmění. */
const known = new WeakMap<World, { key: string; fields: Fields }>();
const given = new WeakMap<World, Fields>();
export function fieldsOf(w: World): Fields {
  const own = given.get(w);
  if (own) return own;
  const key = [w.rev.terrain, w.rev.clutter, w.rev.structures, w.rev.roads].join();
  const old = known.get(w);
  if (old?.key === key) return old.fields;
  const cells = [...w.fields].flatMap((k, t) => (k > 0 ? [t] : []));
  const terraces = new Terraces({
    cells,
    crop: (t) => w.rules.clutter.crops[w.cropIds[w.fields[t]! - 1]!]!,
    corners: (t) => w.corners(t % w.w, Math.floor(t / w.w)),
    next: (t, k) => { const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k]!; const [x, y] = [(t % w.w) + dx!, Math.floor(t / w.w) + dy!]; return w.isLand(x, y) && w.fields[w.tile(x, y)] === w.fields[t] ? { t: w.tile(x, y), f: (k + 2) % 4 } : null; },
  });
  const fields: Fields = { terraces, cell: (t) => ({ t, rot: 0 }) };
  known.set(w, { key, fields });
  return fields;
}
/** Kus mapy z křivé sítě nevidí celé pole, rozvržení proto dostane zvenku. */
export function withFields<T>(w: World, fields: Fields | undefined, f: () => T): T { if (!fields) return f(); given.set(w, fields); try { return f(); } finally { given.delete(w); } }
export const plotOf = (w: World, x: number, y: number): Plot => { const { terraces, cell } = fieldsOf(w); return terraces.plots.get(cell(w.tile(x, y)).t)!; };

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

/** Jeden čtverec pole. at = kam na mapě padne místo (u, v); u vede podél řádků, v ze svahu dolů, obojí od −0,5 do 0,5. */
export function vineyardModel(m: MeshBuilder, crop: CropRule, season: Season, seed: number, o: { at: (u: number, v: number, y: number) => V3; terraces: Terraces; cell: number; /** Zrcadlené osy obracejí trojúhelníky. */ flip: boolean }): void {
  const { at, terraces: T, cell } = o;
  const plot = T.plots.get(cell)!;
  const ground = (u: number, v: number): number => T.ground(cell, u, v);
  const quad = (a: V3, b: V3, d: V3, e: V3, k: ReturnType<typeof c>): void => { if (o.flip) m.quad(e, d, b, a, k); else m.quad(a, b, d, e, k); };
  const soil = c(crop.soil);
  const walk = tint(c('#b79e73'), 1.02);
  const steps = T.steps(cell);
  /** Kde stupeň i začíná a končí ve směru ze svahu dolů. */
  const from = (i: number): number => -0.5 + i / steps;
  const level = (u: number, i: number): number => T.level(cell, u, i);
  const surface = (u: number, v: number, i: number): number => (plot.slope ? level(u, i) : ground(u, v) + OVER);
  /** Pěšina na konci řádků. */
  const end = plot.slope ? plot.path : plot.cross;
  const aside = end !== 0;
  const [u0, u1] = [end < 0 ? -0.5 + PATH : -0.5, end > 0 ? 0.5 - PATH : 0.5];
  const across = !plot.slope && plot.path !== 0;
  const [v0, v1] = [across && plot.path < 0 ? -0.5 + PATH : -0.5, across && plot.path > 0 ? 0.5 - PATH : 0.5];
  const citrus = crop.look === 'citrus';
  /** Obyčejné pole: rostliny dodá cropModel, tady vznikne půda a stěny terasy. */
  const plain = !terraced(crop);
  const stony = crop.look === 'vineyard' || crop.look === 'hops';
  // Ve skleníku je půda holá, sníh zůstane na střeše.
  m.sheltered = citrus && season === 'winter';
  const N = 4;
  for (let i = 0; i < N; i++) {
    const [a, b] = [u0 + ((u1 - u0) * i) / N, u0 + ((u1 - u0) * (i + 1)) / N];
    for (let j = 0; j < 2; j++) {
      const [p, q] = [v0 + ((v1 - v0) * j) / 2, v0 + ((v1 - v0) * (j + 1)) / 2];
      const top = (u: number, v: number): number => surface(u, v, steps === 2 ? j : 0);
      quad(at(a, q, top(a, q)), at(b, q, top(b, q)), at(b, p, top(b, p)), at(a, p, top(a, p)), tint(soil, 0.96 + 0.1 * hash(seed, i, j)));
      if (citrus || plain) continue;
      // Hrůbek pod řádkem.
      const mid = (p + q) / 2;
      for (const k of [-1, 1]) { const e = mid + k * 0.07; const s: [V3, V3, V3, V3] = [at(a, e, top(a, e)), at(b, e, top(b, e)), at(b, mid, top(b, mid) + 0.022), at(a, mid, top(a, mid) + 0.022)]; if (k > 0) quad(s[0], s[1], s[2], s[3], tint(soil, 0.9)); else quad(s[1], s[0], s[3], s[2], tint(soil, 1.06)); }
    }
  }
  m.sheltered = false;
  const row2 = (s: -1 | 1): boolean => { const n = T.beyond(cell, 'v', s, 0); return !plot.slope && !(across && plot.path === s) && n !== null && !T.plots.get(n.t)!.slope && Math.abs(n.u) < 0.01; };
  const open: [boolean, boolean, boolean, boolean] = [T.joined(cell, -1), T.joined(cell, 1), row2(-1), row2(1)];
  if (citrus) {
    m.sheltered = season === 'winter';
    slabs();
    m.sheltered = false;
  }
  if (citrus) orangery(m, crop, season, seed, { at, quad, soil: (u, v) => surface(u, v, 0), u: [u0, u1], v: [v0, v1], open });
  else if (crop.look === 'hops') hopGarden(m, crop, season, seed, { at, soil: (u, v) => surface(u, v, 0) + 0.01, u: [u0, u1], v: [v0, v1], open });
  else if (!plain) for (const j of [0, 1]) { const v = v0 + (v1 - v0) * (0.25 + j / 2); row(at, m, crop, season, seed + Math.round(v * 100), u0 + 0.02, u1, v, (u) => surface(u, v, steps === 2 ? j : 0) + 0.015); }

  /** Úzké kamenné cestičky podél vrstevnice po obou stranách stromků. */
  function lanes(): [number, number][] { const [mid, half] = [(v0 + v1) / 2, (v1 - v0) / 2]; return [-1, 1].map((k) => { const v = mid + k * half * 2 * LANE; return [v - LANE_W, v + LANE_W]; }); }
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
  /** Kamenný stupínek od terénu do výšky y. */
  function block(a: number, b: number, p: number, q: number, y: number, color: ReturnType<typeof c>): void {
    const foot = Math.min(ground(a, p), ground(b, p), ground(a, q), ground(b, q)) - 0.03;
    quad(at(a, q, y), at(b, q, y), at(b, p, y), at(a, p, y), color);
    quad(at(a, q, foot), at(b, q, foot), at(b, q, y), at(a, q, y), tint(color, 0.85));
    quad(at(b, p, foot), at(a, p, foot), at(a, p, y), at(b, p, y), tint(color, 0.8));
    quad(at(b, q, foot), at(b, p, foot), at(b, p, y), at(b, q, y), tint(color, 0.9));
    quad(at(a, p, foot), at(a, q, foot), at(a, q, y), at(a, p, y), tint(color, 0.9));
  }
  /** Schůdky od okraje e dovnitř buňky: dole cesta této buňky, nahoře floor. w je střed a half poloviční šířka. */
  function climb(d: 'u' | 'v', e: number, into: 1 | -1, w: number, half: number, floor: number, room: number, key: number): void {
    const low = (k: number): number => { const g = e + into * k; return d === 'u' ? T.top(cell, Math.min(0.499, Math.max(-0.499, g)), w) : T.top(cell, w, Math.min(0.499, Math.max(-0.499, g))); };
    const drop = floor - low(0.02);
    if (drop < 0.06 || drop > 2.2) return;
    const n = Math.max(1, Math.min(Math.floor(room / 0.055), Math.ceil(drop / 0.1) - 1));
    for (let i = 0; i < n; i++) {
      const [a, b] = [e + into * 0.055 * i, e + into * 0.055 * (i + 1)];
      const y = floor - (drop * (i + 1)) / (n + 1);
      if (y < low(0.055 * (i + 0.5)) + 0.01) break;
      const color = tint(STONE, 0.95 + 0.15 * hash(seed, i, key, 45));
      if (d === 'u') block(Math.min(a, b), Math.max(a, b), w - half, w + half, y, color); else block(w - half, w + half, Math.min(a, b), Math.max(a, b), y, color);
    }
  }
  /** Kde se na okraji potkají cesty dvou buněk v různé výšce, vede nahoru pár schůdků; kde cestička narazí na řádek napříč, protáhne se k jeho cestičce. */
  function crossings(): void {
    const mine = PATH / 2;
    const strip = (0.5 - mine) * plot.path;
    // Z cestiček na vlastní terase na schodiště vedle ní.
    if (aside && citrus) for (const [j, [p, q]] of lanes().entries()) { const edge = end < 0 ? u0 : u1; climb('u', edge + end * 0.001, end as 1 | -1, (p + q) / 2, LANE_W, level(edge, 0), PATH - 0.02, j); }
    for (const d of ['u', 'v'] as const) for (const e of [-1, 1] as const) {
      const spots = new Map<number, number>();
      if (d === 'v' && aside) spots.set(strip, mine);
      if (d === 'u' && citrus && end !== e) for (const k of [-LANE, LANE]) spots.set(k, LANE_W);
      // Cesty, které přijdou od souseda.
      for (const w of [-0.5 + mine, -LANE, LANE, 0.5 - mine]) { const n = T.beyond(cell, d, e, w); if (n && !spots.has(w) && T.walk(n.t, n.u, n.v)) spots.set(w, T.stairs(n.t, n.u) ? mine : LANE_W); }
      for (const [w, half] of spots) {
        const n = T.beyond(cell, d, e, w);
        if (!n) continue;
        const theirs = T.top(n.t, n.u, n.v);
        const here = d === 'u' ? T.top(cell, e * 0.499, w) : T.top(cell, w, e * 0.499);
        if (theirs > here) climb(d, e * 0.5, -e as 1 | -1, w, half, theirs, d === 'u' && end === e ? PATH - 0.02 : 0.45, 10 + Math.round(w * 50));
        if (!citrus || d !== 'v' || T.stairs(cell, w)) continue;
        // Od okraje k nejbližší cestičce.
        const [a, b] = [Math.max(u0, w - half), Math.min(u1, w + half)];
        if (b - a < 0.04) continue;
        const [p, q] = e < 0 ? [-0.5, -LANE - LANE_W] : [LANE + LANE_W, 0.5];
        const y = (u: number): number => level(u, 0) + 0.016;
        quad(at(a, q, y(a)), at(b, q, y(b)), at(b, p, y(b)), at(a, p, y(a)), tint(STONE, 1.02 + 0.12 * hash(seed, e, Math.round(w * 50), 46)));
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
  const wall = (point: (t: number) => [number, number], length: number, out: [number, number], top: (t: number) => number, key: number, /** Na čem zídka stojí, když ne na terénu. */ base?: (t: number) => number, /** Jak vysoko je pole za zídkou; kde dosáhne k vršku, zídka není potřeba. */ beside?: (t: number) => number | null, /** Kde stěna končí volným rohem; tam se dotáhne k sousední. */ ends: readonly [boolean, boolean] = [false, false]): void => {
    const [[a0, b0], [a1, b1]] = [point(0), point(1)];
    const along = [(a1 - a0) / length, (b1 - b0) / length] as const;
    const low = (t: number): number => (base ? base(t) : ground(...point(t))) - 0.03;
    const n = Math.max(2, Math.round(length / 0.125));
    /** Zadní hrana vršku, aby pod něj nebylo vidět od záhonu. */
    const lip = (s: number, e: number, h: (t: number) => number, k: number, color: ReturnType<typeof c>): void => { const f = (t: number, y: number): V3 => { const [pu, pv] = point(t); return at(pu + out[0] * k, pv + out[1] * k, top(t) + y); }; quad(f(e, -0.02), f(s, -0.02), f(s, h(s)), f(e, h(e)), color); cap(s, h(s), k, color, false); cap(e, h(e), k, color, true); };
    /** Boční stěna vršku, kde vedlejší kus zídky chybí nebo je jinak vysoký. */
    const cap = (t: number, h: number, k: number, color: ReturnType<typeof c>, far: boolean): void => {
      if (t > 0 && t < 1 && !beside) return;
      const f = (q: number, y: number): V3 => { const [pu, pv] = point(t); return at(pu + out[0] * q, pv + out[1] * q, top(t) + y); };
      const [a, b] = far ? [0.018, k] : [k, 0.018];
      quad(f(a, -0.05), f(b, -0.05), f(b, h), f(a, h), color);
    };
    for (let i = 0; i < n; i++) {
      const [s, e] = [i / n, (i + 1) / n];
      if (beside && [s + 0.004, (s + e) / 2, e - 0.004].every((t) => (beside(t) ?? -Infinity) > top(t) - 0.015)) continue;
      const tall = Math.max(top(s) - low(s), top(e) - low(e));
      if (tall < 0.045) continue;
      // Tmavé jádro zídky, aby spárami neprosvítal svah.
      const back = ([pu, pv]: [number, number], h: number): V3 => at(pu, pv, h);
      quad(back(point(s), low(s)), back(point(e), low(e)), back(point(e), top(e)), back(point(s), top(s)), tint(stony ? STONE : EARTH, tall < 0.07 ? 0.95 : stony ? 0.45 : 0.7));
      // Nízký schůdek zacelí jediná plocha, na kameny není místo.
      if (tall < 0.07) continue;
      if (!stony) {
        // Udusaná hlína: hladká stěna mírně nakloněná do svahu, na ní je vidět, jak se dusala po vrstvách.
        const layers = Math.max(1, Math.round(Math.max(top(s) - low(s), top(e) - low(e)) / 0.07));
        const f = (t: number, k: number): V3 => { const [pu, pv] = point(t); const k1 = 0.035 * (1 - k) + 0.004; const e1 = t === 0 && ends[0] ? -k1 : t === 1 && ends[1] ? k1 : 0; return at(pu + out[0] * k1 + along[0] * e1, pv + out[1] * k1 + along[1] * e1, low(t) + (top(t) + 0.014 - low(t)) * k); };
        for (let r = 0; r < layers; r++) quad(f(s, r / layers), f(e, r / layers), f(e, (r + 1) / layers), f(s, (r + 1) / layers), tint(EARTH, 0.9 + 0.17 * hash(key, r, Math.round(top(0) * 20))));
        const rim = (t: number, k: number): V3 => { const [pu, pv] = point(t); return at(pu + out[0] * k, pv + out[1] * k, top(t) + 0.014); };
        quad(rim(s, 0.004), rim(e, 0.004), rim(e, -0.045), rim(s, -0.045), tint(EARTH, 1.1));
        lip(s, e, () => 0.014, -0.045, tint(EARTH, 1.02));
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
        if (r === rows - 1) lip(s, e, (t) => y(t, k1) - top(t), -0.05, tint(color, 1.05));
      }
    }
  };
  // Zídka stojí všude, kde je stupeň výš než to, co je za jeho okrajem. Bez ní by bylo vidět pod terasu.
  const width = u1 - u0;
  const free = [!T.joined(cell, -1), !T.joined(cell, 1)] as const;
  const near = (d: 'u' | 'v', e: number) => (w: number): number | null => T.across(cell, d, e, Math.min(0.499, Math.max(-0.499, w)));
  for (let i = 0; i < steps; i++) {
    const [p, q] = [from(i), from(i + 1)];
    const last = i + 1 === steps;
    wall((t) => [u0 + width * t, q], width, [0, 1], (t) => level(u0 + width * t, i), 1 + i * 10, last ? undefined : (t) => level(u0 + width * t, i + 1), last ? (t) => near('v', 1)(u0 + width * t) : undefined, [free[0], free[1]]);
    wall((t) => [u1, q - (q - p) * t], q - p, [1, 0], () => level(u1, i), 3 + i * 10, undefined, end > 0 ? undefined : (t) => near('u', 1)(q - (q - p) * t), [free[1] && last, free[1] && i === 0]);
    wall((t) => [u0, p + (q - p) * t], q - p, [-1, 0], () => level(u0, i), 4 + i * 10, undefined, end < 0 ? undefined : (t) => near('u', -1)(p + (q - p) * t), [free[0] && i === 0, free[0] && last]);
  }
  wall((t) => [u1 - width * t, -0.5], width, [0, -1], (t) => level(u1 - width * t, 0), 2, undefined, (t) => near('v', -1)(u1 - width * t), [free[1], free[0]]);
  crossings();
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
    // Stupínek je kvádr ze všech stran; v pokřiveném svahu jde schodiště místy i nahoru.
    quad(at(p, b, ground(p, b) - 0.02), at(q, b, ground(q, b) - 0.02), at(q, b, y(q)), at(p, b, y(p)), tint(STONE, 0.8));
    quad(at(q, a, ground(q, a) - 0.02), at(p, a, ground(p, a) - 0.02), at(p, a, y(p)), at(q, a, y(q)), tint(STONE, 0.8));
    quad(at(q, b, ground(q, b) - 0.02), at(q, a, ground(q, a) - 0.02), at(q, a, y(q)), at(q, b, y(q)), tint(STONE, 0.85));
    quad(at(p, a, ground(p, a) - 0.02), at(p, b, ground(p, b) - 0.02), at(p, b, y(p)), at(p, a, y(p)), tint(STONE, 0.85));
  }
}

/** Na čem stojí věc uprostřed pole; null = pole je rovné, stojí na terénu. */
export function fieldFloor(w: World, x: number, y: number): number | null {
  if (!w.fields[w.tile(x, y)]) return null;
  const { terraces, cell } = fieldsOf(w);
  const { t } = cell(w.tile(x, y));
  return terraces.plots.get(t)?.slope ? terraces.level(t, 0) + OVER * 1.5 + 0.02 : null;
}

/** Čtverec pole na mapě. */
export function plantVineyard(m: MeshBuilder, w: World, x: number, y: number, crop: CropRule, season: Season, seed: number): void {
  const { terraces, cell } = fieldsOf(w);
  const { t, rot } = cell(w.tile(x, y));
  const { axis, down } = terraces.plots.get(t)!;
  const at = (u: number, v: number, h: number): V3 => { let [p, q] = terraces.point(t, u, v); for (let i = 0; i < rot; i++) [p, q] = [q, 1 - p]; return [x + p, h, y + q]; };
  if (!terraced(crop)) {
    const one = new MeshBuilder();
    cropModel(one, crop, season, seed);
    // Rostliny stojí na stupni; kudy vede řádek na mapě, rozhoduje i její otočení.
    const turned = (axis + rot) % 2;
    m.stamp(one, x + 0.5, 0, y + 0.5, turned ? Math.PI / 2 : 0, 1, (px, pz) => {
      let [p, q] = [Math.min(1, Math.max(0, px - x)), Math.min(1, Math.max(0, pz - y))];
      for (let i = 0; i < rot; i++) [p, q] = [1 - q, p];
      return terraces.level(t, (axis === 0 ? p : q) - 0.5) + OVER * 1.5;
    });
  }
  vineyardModel(m, crop, season, seed, { at, terraces, cell: t, flip: (axis === 0) !== (down > 0) });
}

/** Kousek vinice na rovině pro katalog. */
export function vineyardSample(m: MeshBuilder, crop: CropRule, season: Season, seed: number): void {
  const terraces = new Terraces({ cells: [0], crop: () => crop, corners: () => [0, 0, 0, 0], next: () => null });
  vineyardModel(m, crop, season, seed, { terraces, cell: 0, flip: false, at: (u, v, y) => [u, y, v] });
}
