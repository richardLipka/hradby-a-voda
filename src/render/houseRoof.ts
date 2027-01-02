import * as THREE from 'three';
import { LANDING } from '../sim/climbs';
import { roofClimbKind, roofClimbOf, roofClimbProblem } from '../sim/roofClimbs';
import { houseCovers, housesMeet, SIDES, type Lean } from '../sim/houses';
import type { RoofShape } from '../sim/rules';
import { windmillAt } from '../sim/crafts';
import type { World } from '../sim/world';
import { roofDetails, type Peak } from './details';
import { pickDetails } from '../sim/details';
import { materialAt } from '../sim/housePlan';
import { atticWindow, block, CLOTH, coverOf, dormerWindow, FRAME, plainDoor, STONE, TIMBER, segOf, type Seg, spot, tint } from './houseParts';
import { GUTTER, isMinaret, type HousePlan, isFlat, type Part } from '../sim/housePlan';
import { hatch } from './battlement';
import { homeAt } from '../sim/homes';
import { cityTower, turret } from './towers';
import { cross, GOLD, steeple, windTower } from './church';
import { inBody, spotSeed } from '../sim/houses';
import { hash, type MeshBuilder, paint, Surface, type V3 } from './meshBuilder';

/**
 * Střecha nad libovolným půdorysem. Výška v každém bodě je sklon krát vzdálenost k nejbližšímu okapu (měřená jako větší
 * z obou souřadnic), takže hřebeny, nároží i úžlabí vyjdou samy. Štít vznikne tím, že se konec křídla za okap nepočítá,
 * a stejně se střecha nižší části opře o vyšší zeď. Všechny zlomy leží na polovinách čtverce a na jejich úhlopříčkách,
 * proto stačí každý čtverec rozdělit na 6 × 6 polí. Polovalbu dodá rovina, která konec křídla seřízne; ta zlomy mimo síť
 * dělá, a tak se trojúhelníky podél ní rozdělí.
 */

interface Top { color: THREE.Color; masonry: boolean }
type Plane = (x: number, z: number) => number;

const EPS = 1e-6;
/** Vodorovně zadaný trojúhelník položí na střechu seříznutou rovinami. */
function cutTri(out: V3[][], tri: V3[], planes: Plane[], i = 0): void {
  const plane = planes[i];
  if (!plane) { out.push(tri); return; }
  const f = tri.map((p) => plane(p[0], p[2]) - p[1]);
  if (f.every((v) => v >= -EPS)) { cutTri(out, tri, planes, i + 1); return; }
  const low = (p: V3): V3 => [p[0], plane(p[0], p[2]), p[2]];
  if (f.every((v) => v <= EPS)) { cutTri(out, tri.map(low), planes, i + 1); return; }
  const [above, below]: [V3[], V3[]] = [[], []];
  tri.forEach((p, k) => {
    const n = (k + 1) % 3;
    const q = tri[n]!;
    (f[k]! >= 0 ? above : below).push(p);
    if (f[k]! >= 0 === f[n]! >= 0) return;
    const v = f[k]! / (f[k]! - f[n]!);
    const c: V3 = [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v, p[2] + (q[2] - p[2]) * v];
    above.push(c);
    below.push(c);
  });
  for (const [poly, fix] of [[above, (p: V3): V3 => p], [below, low]] as const) {
    for (let k = 1; k + 1 < poly.length; k++) cutTri(out, [fix(poly[0]!), fix(poly[k]!), fix(poly[k + 1]!)], planes, i + 1);
  }
}
/** Totéž pro hranu: lomená čára shora omezená rovinami. */
function cutLine(p: V3, q: V3, planes: Plane[]): V3[] {
  let line = [p, q];
  for (const plane of planes) {
    line = line.flatMap((a, k) => {
      const f = plane(a[0], a[2]) - a[1];
      const kept: V3 = f < 0 ? [a[0], a[1] + f, a[2]] : a;
      const b = line[k + 1];
      if (!b) return [kept];
      const g = plane(b[0], b[2]) - b[1];
      if (f >= 0 === g >= 0) return [kept];
      const v = f / (f - g);
      return [kept, [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v] as V3];
    });
  }
  return line;
}
/** Zeď od výšky y0 nahoru po hranu. */
function wallUnder(m: MeshBuilder, line: V3[], y0: number, c: THREE.Color): void {
  for (let k = 0; k + 1 < line.length; k++) {
    const [l, r] = [line[k]!, line[k + 1]!];
    if (Math.max(l[1], r[1]) - y0 > 1e-4) m.quad([l[0], y0, l[2]], [r[0], y0, r[2]], [r[0], Math.max(y0, r[1]), r[2]], [l[0], Math.max(y0, l[1]), l[2]], c);
  }
}

const OVERHANG = 0.07;
const THICK = 0.045;
/** Došky jsou mnohem silnější než tašky a šindel. */
const THATCH = 0.085;
/** Přesah převislé střechy a sklon jeho zdviženého okraje. */
const DEEP = 0.15;
const FLARE = 0.15;
/** Střecha s převisem nesmí přes hranici čtverce. */
const hangOf = (p: Part, inset: number): number => (p.eaves ? Math.min(DEEP, inset - 0.01) : OVERHANG);
/** Krakorce nebo trámy pod převisem: top = spodek střechy u líce zdi, rise = o kolik je na konci převisu níž. */
function brackets(m: MeshBuilder, s: Seg, kind: 'krakorce' | 'tramy', top: number, out: number, rise: number, wall: THREE.Color): void {
  m.mark('previs');
  const n = Math.max(2, Math.round(s.len / 0.15));
  const wood = kind === 'tramy';
  const c = wood ? tint(TIMBER, 1.3) : tint(wall, 1.14);
  const half = wood ? 0.016 : 0.024;
  for (let i = 0; i < n; i++) {
    const u = half + ((s.len - half * 2) * i) / (n - 1);
    // Každý kus má dva stupně, spodní je kratší.
    for (const [part, a, b] of [[0.94, 0, 0.042], [0.62, 0.042, 0.09]] as const) block(m, s, u - half, u + half, -0.01, out * part, top - rise * part - b, top - rise * part - a + (a === 0 ? 0 : 0.004), a === 0 ? c : tint(c, 0.9));
  }
  if (!wood) block(m, s, 0, s.len, -0.01, 0.016, top - 0.12, top - 0.09, tint(wall, 1.1));
}
/** Přečnívající kraj ploché střechy: deska na krakorcích a na ní posunutá zídka. */
function ledge(m: MeshBuilder, s: Seg, left: boolean, right: boolean, kind: 'krakorce' | 'tramy', y0: number, out: number, wall: THREE.Color): Seg {
  const [l, r] = [left ? out : 0, right ? out : 0];
  brackets(m, s, kind, y0 - 0.034, out, 0, wall);
  block(m, s, -l, s.len + r, -0.02, out, y0 - 0.035, y0 + 0.012, tint(wall, 1.08));
  const a = spot(s, -l, 0, out);
  return { ...s, a: [a[0], a[2]], len: s.len + l + r, mid: s.mid + l };
}
const CHIMNEY = new THREE.Color('#8d6a58');
const N = 6;

interface Run { d: number; /** Počáteční pole a počet polí podél. */ cells: [number, number][]; kind: 'eave' | 'party' | 'high'; from: string; to: string; convex: [boolean, boolean]; len: number }

export function houseRoof(m: MeshBuilder, w: World, plan: HousePlan, insets: number[], wall: (x: number, y: number) => Top): void {
  const mill = plan.craft === 'vetrny_mlyn' ? windmillAt(w, plan.parts.flatMap((p) => p.tiles)) : null;
  for (const p of plan.parts) {
    // Nad věží větrného mlýna je jeho těleso, viz craftModels.ts.
    if (plan.craft === 'vetrny_mlyn' && p.tiles.length === 1 && p.tiles[0]!.every((v, i) => v === [mill!.x, mill!.y][i])) continue;
    if (plan.body && p.tiles[0]![0] === plan.body.x0 && p.tiles[0]![1] === plan.body.y0) continue;
    if (p.free >= 0) { cityTower(m, plan, p, 0.5 - insets[p.n - 1]!, wall(...p.tiles[0]!).color, SIDES.map(([dx, dy]) => { let k = 0; while (k < p.n && housesMeet(w, ...p.tiles[0]!, dx, dy, k)) k++; return k; })); continue; }
    if (plan.rule.rank === 'church' && p.tower) {
      const [x, y] = p.tiles[0]!;
      steeple(m, w, plan, x + 0.5, y + 0.5, plan.base + p.n * plan.rule.floorHeight, 0.5 - insets[p.n - 1]!, wall(x, y).color);
    } else roofPart(m, w, plan, p, insets, wall);
  }
}

function roofPart(m: MeshBuilder, w: World, plan: HousePlan, p: Part, insets: number[], wall: (x: number, y: number) => Top): void {
  const { rule, unit: seed, base } = plan;
  const { tiles: part, n, shape, attached } = p;
  const [sx, sy] = part[0]!;
  const inset = insets[n - 1]!;
  const own = (x: number, y: number): boolean => w.isLand(x, y) && plan.partAt(x, y) !== undefined;
  const k = n - 1;
  const y0 = base + n * rule.floorHeight;
  const cover = coverOf(w, sx, sy, rule, plan.shed);
  const color = tint(cover.color, 0.92 + 0.16 * hash(seed, 9));
  if (p.annex) { m.mark('pristavek'); color.set('#7d6651').multiplyScalar(0.92 + 0.2 * hash(seed, 152)); paint(color, Surface.Shingle); }
  const straw = cover.kind === 'doska' && !p.annex;
  const thick = straw ? THATCH : THICK;
  const under = color.clone().multiplyScalar(straw ? 0.72 : 0.55);
  /** Vlastní prvky zástavby na vrcholech střechy. */
  const top = w.structureAt(sx, sy)!.house!;
  const mine = plan.shed || p.annex || p.nave ? [] : pickDetails(top, materialAt(w, sx, sy, k).style);
  const crest = (peaks: Omit<Peak, 'm' | 'i' | 'seed' | 'c' | 'flat'>[], flat: boolean): boolean => roofDetails(mine, m, peaks, seed, wall(sx, sy).color, flat);
  const lean = p.lean ?? plan.lean;
  if (lean) { leanRoof(m, w, plan, p, lean, inset, y0, color, wall, thick); return; }
  const crown = shape === 'parapet' || isFlat(shape);
  if (rule.row && part.length === 1 && !crown && shape !== 'hip' && SIDES.every(([dx, dy]) => !own(sx + dx, sy + dy) || !housesMeet(w, sx, sy, dx, dy, k))) {
    streetGable(m, w, sx, sy, k, y0, inset, rule.roof.pitch, color, under, wall(sx, sy), seed, shape === 'stepped', plan.north, plan.shed, plan.craft, p.eaves, thick, crest);
    return;
  }

  // Za cimbuřím střecha začíná až kousek za zdí, jinak ji přesahuje.
  const reach = hangOf(p, inset);
  const eave = crown ? inset : inset - reach;
  const second = crown ? inset + GUTTER : inset;
  const off = Math.max(1e-4, second - eave);
  const line = [0, eave, second, 0.5, 1 - second, 1 - eave];
  const xs = part.map(([x]) => x);
  const ys = part.map(([, y]) => y);
  const [ox, oy] = [Math.min(...xs) - 1, Math.min(...ys) - 1];
  const [gw, gh] = [(Math.max(...xs) - ox + 2) * N, (Math.max(...ys) - oy + 2) * N];
  const X = (g: number): number => ox + Math.floor(g / N) + line[g % N]!;
  const Y = (g: number): number => oy + Math.floor(g / N) + line[g % N]!;
  /** 0 venku, 1 střecha, 2 pokračování za štítem nebo pod vyšší zdí. */
  const state = new Uint8Array(gw * gh);
  const get = (a: number, b: number): number => (a < 0 || b < 0 || a >= gw || b >= gh ? 0 : state[b * gw + a]!);
  const zone = (i: number, lo: number): number => (i < lo ? -1 : i > N - 1 - lo ? 1 : 0);
  const here = new Set(part.map(([x, y]) => w.tile(x, y)));
  for (const [x, y] of part) for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    if (houseCovers(w, x, y, zone(a, 1), zone(b, 1), k)) state[((y - oy) * N + b) * gw + (x - ox) * N + a] = 1;
  }
  const tileOf = (a: number, b: number): [number, number] => [ox + Math.floor(a / N), oy + Math.floor(b / N)];
  /** Čím střecha na straně d pole končí; null = pokračuje. */
  const border = (a: number, b: number, d: number): Run['kind'] | null => {
    const [dx, dy] = SIDES[d]!;
    if (get(a + dx, b + dy) === 1) return null;
    const [tx, ty] = tileOf(a, b);
    const [px, py] = tileOf(a + dx, b + dy);
    if ((px === tx && py === ty) || !housesMeet(w, tx, ty, dx, dy, k)) return 'eave';
    // Křídlo přistavěné ke kostelu končí u jeho zdi štítem.
    return own(px, py) && !inBody(plan.body, px, py) ? 'high' : 'party';
  };

  // Rovné kusy okraje.
  const runs: Run[] = [];
  SIDES.forEach(([dx, dy], d) => {
    const [ux, uy] = [Math.abs(dy), Math.abs(dx)];
    for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) {
      if (get(a, b) !== 1) continue;
      const kind = border(a, b, d);
      if (kind === null || (get(a - ux, b - uy) === 1 && border(a - ux, b - uy, d) === kind)) continue;
      const cells: [number, number][] = [[a, b]];
      for (let i = 1; get(a + ux * i, b + uy * i) === 1 && border(a + ux * i, b + uy * i, d) === kind; i++) cells.push([a + ux * i, b + uy * i]);
      const [ea, eb] = cells[cells.length - 1]!;
      const corner = (p: number, q: number): string => `${p + (dx > 0 ? 1 : 0)},${q + (dy > 0 ? 1 : 0)}`;
      const len = ux ? X(ea + 1) - X(a) : Y(eb + 1) - Y(b);
      runs.push({ d, cells, kind, from: corner(a, b), to: corner(ea + ux, eb + uy), convex: [get(a - ux, b - uy) !== 1, get(ea + ux, eb + uy) !== 1], len });
    }
  });

  const skip = new Set<Run>(runs.filter((r) => r.kind !== 'eave'));
  const highs = new Set(runs.filter((r) => r.kind === 'high').map((r) => r.d));
  const leaning = !crown && highs.size === 1 && (() => {
    const [d] = highs;
    const [dx, dy] = SIDES[d!]!;
    return part.every(([x, y]) => own(x + dx, y + dy) && !here.has(w.tile(x + dx, y + dy)) && housesMeet(w, x, y, dx, dy, k)) && new Set(part.map(([x, y]) => (dx !== 0 ? x : y))).size === 1;
  })();
  if (leaning) {
    // Přístavek podél vyšší zdi: pultová střecha, boky jsou štíty.
    const axis = [...highs][0]! % 2;
    for (const r of runs) if (r.kind === 'eave' && r.d % 2 !== axis) skip.add(r);
  } else if (shape === 'gable' || shape === 'halfhip' || shape === 'stepped') {
    const next = (r: Run, p: string): Run => runs.find((o) => o.d % 2 !== r.d % 2 && (o.from === p || o.to === p))!;
    const ends = runs.filter((r) => r.kind === 'eave' && r.convex[0] && r.convex[1] && [r.from, r.to].every((p) => next(r, p).len >= r.len - 1e-6));
    const axis = hash(seed, 7) > 0.5 ? 1 : 0;
    // Čtvercový půdorys by měl štíty na všech čtyřech stranách; dvě protější vybere číslo domu.
    for (const r of ends) if (r.d % 2 === axis || ![r.from, r.to].some((p) => ends.includes(next(r, p)))) skip.add(r);
  }
  if (runs.every((r) => skip.has(r))) {
    // Dům sevřený ze všech stran: okap bude u sousedů podél delší strany.
    const axis = new Set(ys).size === 1 ? 1 : 0;
    const party = runs.filter((r) => r.kind === 'party');
    for (const r of party.some((o) => o.d % 2 === axis) ? party.filter((o) => o.d % 2 === axis) : party) skip.delete(r);
  }
  const gables = runs.filter((r) => r.kind === 'eave' && skip.has(r));
  // Pod vyšší část sahá střecha až k její zdi, ze všech stran, ze kterých se jí dotýká.
  const strips = new Set<number>();
  for (const r of skip) {
    const [dx, dy] = SIDES[r.d]!;
    for (const [a, b] of r.cells) for (let i = 1; i <= N; i++) {
      const [p, q] = [a + dx * i, b + dy * i];
      if (p < 0 || q < 0 || p >= gw || q >= gh || get(p, q) === 1) break;
      state[q * gw + p] = 2;
      if (r.kind === 'high' && i <= 2) strips.add(q * gw + p);
    }
  }
  // Roh mezi dvěma stranami bez okapu okap také nemá.
  for (const r of skip) for (const o of skip) {
    if (r.d % 2 !== 0 || o.d % 2 !== 1) continue;
    const [dx] = SIDES[r.d]!;
    const [, dy] = SIDES[o.d]!;
    const [a, b] = r.cells[dy > 0 ? r.cells.length - 1 : 0]!;
    if (!o.cells.some(([p, q]) => p === a && q === b)) continue;
    for (let j = 1; j <= N; j++) for (let i = 1; i <= N; i++) {
      const [p, q] = [a + dx * i, b + dy * j];
      if (p >= 0 && q >= 0 && p < gw && q < gh && get(p, q) === 0) state[q * gw + p] = 2;
    }
  }

  // Okapy: venkovní pole, která se střechy dotýkají.
  const rim: [number, number, number, number][] = [];
  for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) {
    if (get(a, b) !== 0) continue;
    let near = false;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (get(a + i, b + j) !== 0) near = true;
    if (near) rim.push([X(a), X(a + 1), Y(b), Y(b + 1)]);
  }
  const cap = 1.5 - eave;
  const dist = (x: number, z: number): number => {
    let best = rim.length > 0 ? cap : off;
    for (const [a, b, c, d] of rim) { const v = Math.max(a - x, x - b, c - z, z - d, 0); if (v < best) best = v; }
    return best;
  };
  const known = new Map<number, number>();
  const far = (a: number, b: number): number => {
    const i = b * (gw + 1) + a;
    let v = known.get(i);
    if (v === undefined) { v = dist(X(a), Y(b)); known.set(i, v); }
    return v;
  };
  let pitch = isFlat(shape) ? 0 : p.nave ? 1.3 : rule.roof.pitch;
  const side = Math.sqrt(part.length);
  const tent = rule.look === 'castle' && shape === 'hip' && runs.every((r) => r.kind === 'eave') && (side === 1 || side === 2) && new Set(xs).size === side && new Set(ys).size === side;
  if (tent) pitch *= 1.55;
  if (highs.size > 0 && !p.nave) {
    // Střecha opřená o vyšší část se musí vejít pod okna dalšího podlaží.
    let most = 0;
    for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) if (get(a, b) === 1) most = Math.max(most, far(a, b), far(a + 1, b + 1), far(a + 1, b), far(a, b + 1));
    pitch = Math.min(pitch, (0.8 * rule.floorHeight) / Math.max(0.01, most - off));
  }

  /** Líc zdi pod kusem okraje. */
  const segFor = (r: Run): Seg => {
    const even = r.d % 2 === 0;
    const [first, last] = [r.cells[0]!, r.cells[r.cells.length - 1]!];
    const sign = r.d < 2 ? 1 : -1;
    const across = even ? X(first[0] + (sign > 0 ? 1 : 0)) : Y(first[1] + (sign > 0 ? 1 : 0));
    const hang = crown ? 0 : reach;
    // Na hranici čtverce střecha nekončí okapem, a tak tam není o co uhýbat.
    const shift = (v: number, convex: boolean): number => (Math.abs(v - Math.round(v)) < EPS ? 0 : convex ? hang : -hang);
    const lo = even ? Y(first[1]) : X(first[0]);
    const hi = even ? Y(last[1] + 1) : X(last[0] + 1);
    const [tx, ty] = tileOf(...first);
    return segOf(tx, ty, r.d, across - (Math.abs(across - Math.round(across)) < EPS ? 0 : sign * hang), lo + shift(lo, r.convex[0]), hi - shift(hi, r.convex[1]));
  };
  /** Polovalba: rovina, která konec křídla od poloviny štítu seřízne. */
  const halves = shape === 'halfhip' && !leaning ? gables.map((r) => {
    const s = segFor(r);
    const [nx, nz] = SIDES[r.d]!;
    const rise = pitch * (s.len / 2);
    const [lo, hi] = r.d % 2 === 0 ? [r.cells[0]![1], r.cells[r.cells.length - 1]![1]] : [r.cells[0]![0], r.cells[r.cells.length - 1]![0]];
    return { r, lo, hi, plane: (x: number, z: number): number => y0 + 0.52 * rise + pitch * ((s.a[0] - x) * nx + (s.a[1] - z) * nz) };
  }) : [];
  const planesAt = (a: number, b: number): Plane[] => halves.filter(({ r, lo, hi }) => { const v = r.d % 2 === 0 ? b : a; return v >= lo && v <= hi; }).map(({ plane }) => plane);
  /** Převis je zdvižený, aby nezakryl okna pod sebou. */
  const climb = (v: number): number => (crown ? Math.max(0, v) * pitch : v < 0 && p.eaves ? v * Math.min(pitch, FLARE) : pitch * Math.max(-1, v));
  /** Výška střechy v libovolném bodě. */
  const height = (x: number, z: number): number => {
    let h = y0 + climb(dist(x, z) - off);
    for (const { r, lo, hi, plane } of halves) {
      const [v, p, q] = r.d % 2 === 0 ? [z, Y(lo), Y(hi + 1)] : [x, X(lo), X(hi + 1)];
      if (v >= p && v <= q) h = Math.min(h, plane(x, z));
    }
    return h;
  };
  /** Konce hřebenů, nebo u ploché střechy nároží nad okrajem. */
  const peaksOf = (): Omit<Peak, 'm' | 'i' | 'seed' | 'c' | 'flat'>[] => {
    if (crown) {
      const lip = y0 + (rule.look === 'desert' ? (shape === 'battlement' ? 0.2 : 0.12) : 0.14);
      return runs.filter((r) => r.kind === 'eave' && r.d % 2 === 0).flatMap((r) => {
        const s = segFor(r);
        const sign = r.d === 0 ? 1 : -1;
        return ([[0, 1], [1, -1]] as const).filter(([e]) => r.convex[e]).map(([e, dz]) => { const at = spot(s, (r.d === 0) === (e === 0) ? s.len : 0, 0); return { x: at[0], z: at[2], y: lip, dx: sign * Math.SQRT1_2, dz: -dz * Math.SQRT1_2 }; });
      });
    }
    if (gables.length > 0 && !leaning && shape !== 'halfhip') return gables.map((r) => { const s = segFor(r); const [nx, nz] = SIDES[r.d]!; const e = shape === 'stepped' ? 0 : reach; const at = spot(s, s.len / 2, 0, e); return { x: at[0], z: at[2], y: y0 + pitch * (s.len / 2) + (shape === 'stepped' ? 0.07 : 0), dx: nx, dz: nz }; });
    // Valba: krajní body nejvyšší čáry.
    let best: V3[] = [];
    let high = -Infinity;
    for (let b = 0; b <= gh; b++) for (let a = 0; a <= gw; a++) {
      if (![[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([i, j]) => get(a + i!, b + j!) === 1)) continue;
      const [x, z] = [X(a), Y(b)];
      const h = height(x, z);
      if (h > high + 1e-3) { high = h; best = []; }
      if (h > high - 1e-3) best.push([x, h, z]);
    }
    if (best.length === 0) return [];
    const long = Math.max(...best.map((p) => p[0])) - Math.min(...best.map((p) => p[0])) >= Math.max(...best.map((p) => p[2])) - Math.min(...best.map((p) => p[2])) ? 0 : 2;
    const [p, q] = [best.reduce((a, b) => (b[long] < a[long] ? b : a)), best.reduce((a, b) => (b[long] > a[long] ? b : a))];
    const end = (v: V3, e: number): { x: number; y: number; z: number; dx: number; dz: number } => ({ x: v[0], y: v[1], z: v[2], dx: long === 0 ? e : 0, dz: long === 2 ? e : 0 });
    return q[long] - p[long] < 0.05 ? [end(p, hash(seed, 175) < 0.5 ? 1 : -1)] : [end(p, -1), end(q, 1)];
  };
  // Stupňovitý štít stojí místo přesahu střechy.
  const stepped = shape === 'stepped' && !leaning ? gables : [];
  const bare = new Set(stepped.flatMap((r) => r.cells.map(([a, b]) => b * gw + a)));
  const at = (a: number, b: number, drop = 0): V3 => [X(a), y0 + climb(far(a, b) - off) - drop, Y(b)];
  const lower = (p: V3): V3 => [p[0], p[1] - thick, p[2]];
  const face = !crown || pitch > 0 ? color : rule.look === 'desert' ? tint(wall(sx, sy).color, 1.06) : new THREE.Color(rule.look === 'town' ? '#b09a80' : '#8f897d');

  const cells = [...strips].map((i): [number, number] => [i % gw, Math.floor(i / gw)]);
  for (let b = 0; b < gh; b++) for (let a = 0; a < gw; a++) if (get(a, b) === 1) cells.push([a, b]);
  /** Pole sítě rozdělené po správné úhlopříčce a seříznuté polovalbou. */
  const pieces = (a: number, b: number): V3[][] => {
    const [p, q, r, s] = [at(a, b), at(a, b + 1), at(a + 1, b + 1), at(a + 1, b)];
    const slash = (a % N) + (b % N) === N - 1;
    const tris: V3[][] = [];
    for (const t of slash ? [[p, q, s], [q, r, s]] : [[p, q, r], [p, r, s]]) cutTri(tris, t, planesAt(a, b));
    return tris;
  };
  for (const [a, b] of cells) if (!bare.has(b * gw + a)) for (const [p, q, r] of pieces(a, b)) m.tri(p!, q!, r!, face);
  /** Patří pole k půdorysu podlaží pod střechou, i když nad ním stojí vyšší část domu? */
  const covered = (a: number, b: number): boolean => { const [x, y] = tileOf(a, b); return own(x, y) && w.structureAt(x, y)!.house!.floors.length >= n && houseCovers(w, x, y, zone(a % N, 1), zone(b % N, 1), k); };
  for (const [a, b] of cells) {
    const [x, y] = tileOf(a, b);
    const [i, j] = [a % N, b % N];
    const strip = get(a, b) !== 1; // proužek střechy, který dobíhá k vyšší zdi
    const inside = (p: number, q: number): boolean => houseCovers(w, x, y, zone(p, 2), zone(q, 2), k);
    const solid = inside(i, j);
    const none = crown || bare.has(b * gw + a);
    // Přesah zespodu.
    if (!solid && !none) for (const [p, q, r] of pieces(a, b)) m.tri(lower(r!), lower(q!), lower(p!), under);
    SIDES.forEach(([dx, dy], d) => {
      // Konce hrany zleva doprava při pohledu zvenku.
      const [l, r] = ([[[1, 1], [1, 0]], [[0, 1], [1, 1]], [[0, 0], [0, 1]], [[1, 0], [0, 0]]] as const)[d]!;
      const kind = !strip ? border(a, b, d) : covered(a + dx, b + dy) ? null : 'eave';
      const edge = (): V3[] => cutLine(at(a + l[0], b + l[1]), at(a + r[0], b + r[1]), planesAt(a, b));
      if (kind === 'eave' && !none) { const e = edge(); for (let v = 0; v + 1 < e.length; v++) m.quad(lower(e[v]!), lower(e[v + 1]!), e[v + 1]!, e[v]!, under); }
      // Štít: zeď se dotáhne až pod střechu.
      const [p, q] = [i + dx, j + dy];
      const ends = crown ? kind === 'party' : solid && (p < 0 || q < 0 || p >= N || q >= N ? kind === 'party' || kind === 'eave' : !inside(p, q));
      if (!ends) return;
      wallUnder(m, edge(), y0, wall(x, y).color);
    });
  }

  for (const r of stepped) { const s = segFor(r); steps(m, s, y0, pitch, wall(s.x, s.y).color); }
  if (!crown && p.eaves) for (const r of runs) if (r.kind === 'eave' && !skip.has(r)) brackets(m, segFor(r), p.eaves, y0 - thick, reach, reach * Math.min(pitch, FLARE), wall(sx, sy).color);
  /** Okraj ploché střechy; u vyšší části domu pokračuje až k její zdi, která stojí odsazená od hrany čtverce. */
  const rimOf = (r: Run): Seg => {
    const s = segFor(r);
    const more = ([[0, r.d % 2 === 0 ? 3 : 2], [r.cells.length - 1, r.d % 2 === 0 ? 1 : 0]] as const).map(([i, d]) => (border(...r.cells[i]!, d) === 'high' ? (insets[n] ?? inset) + 0.055 : 0));
    const [l, q] = r.d === 0 || r.d === 3 ? [more[1]!, more[0]!] : [more[0]!, more[1]!];
    if (l === 0 && q === 0) return s;
    const a = spot(s, -l, 0);
    return { ...s, a: [a[0], a[2]], len: s.len + l + q, mid: s.mid + l };
  };
  if (crown) for (const r of runs) if (r.kind === 'eave') { const flip = r.d === 0 || r.d === 3; const [left, right] = flip ? [r.convex[1], r.convex[0]] : r.convex; const s = rimOf(r); const edge = p.eaves ? ledge(m, s, left, right, p.eaves, y0, Math.min(0.09, reach), wall(sx, sy).color) : s; for (const [q, a, b] of gapped(w, edge, r.cells, r.d)) rail(m, q, left && a, right && b, y0, wall(sx, sy).color, rule.look, shape); }
  if (isFlat(shape)) {
    // Poklop, kterým se na střechu vylézá; na jeho čtverci už nic jiného nestojí.
    const lids = homeAt(w, sx, sy)?.hatches.filter((t) => here.has(t)) ?? [];
    for (const t of lids) hatch(m, (t % w.w) + 0.5, Math.floor(t / w.w) + 0.5, y0, 0.2);
    flatTop(m, w, plan, p, inset, y0, color, wall(sx, sy).color, (x, y) => lids.includes(w.tile(x, y)));
  }
  if (!leaning && shape !== 'stepped') for (const r of gables) {
    const s = segFor(r);
    if (pitch * (s.len / 2) * (shape === 'halfhip' ? 0.52 : 0.7) > 0.2) atticWindow(m, s, s.len / 2, y0 + 0.06, wall(s.x, s.y).masonry);
  }
  if (rule.roof.dormers > hash(seed, 72) && !crown && !leaning) {
    const lone = part.length <= 3;
    for (const r of runs) {
      if (r.kind !== 'eave' || skip.has(r)) continue;
      const line = segFor(r);
      const across = r.d % 2 === 0 ? line.a[0] : line.a[1];
      for (const id of new Set(r.cells.filter(([a, b]) => [2, 3].includes((r.d % 2 === 0 ? b : a) % N)).map(([a, b]) => tileOf(a, b).join()))) {
        const [x, y] = id.split(',').map(Number) as [number, number];
        if (!lone && (x + y) % 2 !== 0) continue;
        const from = r.d % 2 === 0 ? y : x;
        dormer(m, segOf(x, y, r.d, across, from, from + 1), y0, pitch, height, color, under, wall(x, y).color);
      }
    }
  }
  if (p.nave) {
    const long = new Set(xs).size > 1 && new Set(xs).size >= new Set(ys).size;
    const [cx, cz] = [(Math.min(...xs) + Math.max(...xs) + 1) / 2, (Math.min(...ys) + Math.max(...ys) + 1) / 2];
    const reach = (long ? new Set(xs).size : new Set(ys).size) / 2 - inset;
    for (const side of [-1, 1]) {
      const [px, pz] = long ? [cx + side * reach, cz] : [cx, cz + side * reach];
      if (rule.look === 'castle' && !own(Math.floor(px + (long ? side : 0)), Math.floor(pz + (long ? 0 : side)))) cross(m, px, pz, height(px, pz) - 0.02, long);
    }
    return;
  }
  const sharp = plan.craft === 'vetrny_mlyn' ? false : crest(peaksOf(), crown);
  if (tent) {
    if (sharp && !plan.sacred) return;
    const [cx, cz] = [ox + 1 + side / 2, oy + 1 + side / 2];
    const top = height(cx, cz);
    m.box(cx, cz, 0.022, 0.022, top - 0.03, top + 0.16, GOLD);
    if (plan.sacred) cross(m, cx, cz, top + 0.1, true);
    else m.box(cx, cz, 0.06, 0.06, top + 0.05, top + 0.09, GOLD);
    return;
  }
  if (plan.turret === p) {
    // Doprostřed střechy; u zalomené části na čtverec, který je středu nejblíž.
    const [cx, cz] = [xs.reduce((a, b) => a + b, 0) / part.length + 0.5, ys.reduce((a, b) => a + b, 0) / part.length + 0.5];
    const on = here.has(w.tile(Math.floor(cx - 0.01), Math.floor(cz - 0.01))) && here.has(w.tile(Math.floor(cx + 0.01), Math.floor(cz + 0.01)));
    const [tx, tz] = on ? [cx, cz] : part.map(([x, y]): [number, number] => [x + 0.5, y + 0.5]).reduce((a, b) => (Math.hypot(b[0] - cx, b[1] - cz) < Math.hypot(a[0] - cx, a[1] - cz) ? b : a));
    turret(m, tx, tz, Math.max(y0, height(tx, tz)), y0, seed, color, wall(sx, sy).color, rule.look === 'desert');
  }
  if (rule.look === 'castle' && part.length >= 6 && pitch > 0 && !attached) belfry(m, part, height, color);
  if (crown) return;
  part.forEach(([x, y], i) => {
    if (i % 5 !== 0) return;
    const [sx, sy] = spotSeed(w, x, y);
    const [cx, cz] = [x + (hash(seed, sx, sy) > 0.5 ? 0.68 : 0.32), y + (hash(seed, sy, sx) > 0.5 ? 0.62 : 0.38)];
    if (!plan.shed && !p.annex) chimney(m, cx, cz, y0, Math.max(y0, height(cx, cz)), plan.craft);
  });
}

/** Stupňovitý štít: sloupce zdi, které ke hřebeni stoupají a střechu přečnívají. */
function steps(m: MeshBuilder, s: Seg, y0: number, pitch: number, wall: THREE.Color): void {
  const n = s.len > 1.2 ? 9 : 7;
  const w = s.len / n;
  for (let i = 0; i < n; i++) {
    const inner = Math.min(Math.min(i + 1, n - i) * w, s.len / 2);
    const top = y0 + pitch * inner + 0.05;
    block(m, s, i * w, (i + 1) * w, -0.07, 0.022, y0, top, wall);
    block(m, s, i * w - 0.012, (i + 1) * w + 0.012, -0.085, 0.037, top, top + 0.024, tint(wall, 1.15));
  }
  if (s.len / 2 * pitch > 0.3) atticWindow(m, { ...s, a: [spot(s, 0, 0, 0.022)[0], spot(s, 0, 0, 0.022)[2]] }, s.len / 2, y0 + 0.08, true);
}

const TRIM = new THREE.Color('#efeae0');
/** Severský štít: stupňovitý, krkový nebo zvonový, s bílým lemem, římsou, vraty na půdu a trámem s kladkou. */
export function northGable(m: MeshBuilder, s: Seg, y0: number, pitch: number, wall: THREE.Color, seed: number, hoist = true): void {
  const kind = Math.floor(hash(seed, 108) * 3);
  const peak = (pitch * s.len) / 2;
  if (kind === 0) steps(m, s, y0, pitch, wall);
  else {
    /** Výška v části t od kraje (0) ke středu (1); nikde není níž než střecha za štítem. */
    const line: [number, number][] = kind === 1 ? [[0, 0.1], [0.25, 0.37], [0.42, 0.55], [0.55, 0.66], [0.6, 0.8], [0.6, 1.16], [1, 1.16]] : [[0, 0.1], [0.2, 0.31], [0.38, 0.52], [0.5, 0.72], [0.6, 0.95], [0.72, 1.12], [0.86, 1.22], [1, 1.25]];
    const half = line.map(([t, y]): [number, number] => [(t * s.len) / 2, y0 + peak * y]);
    const edge = [...half, ...half.slice(0, -1).reverse().map(([u, y]): [number, number] => [s.len - u, y])];
    const quad = (a: [number, number], b: [number, number], lo: (p: [number, number]) => number, o: number, c: THREE.Color, up = 0): void => m.quad(spot(s, a[0], lo(a), o), spot(s, b[0], lo(b), o), spot(s, b[0], b[1] + up, o), spot(s, a[0], a[1] + up, o), c);
    edge.slice(1).forEach((b, i) => {
      const a = edge[i]!;
      if (b[0] - a[0] > 1e-6) {
        quad(a, b, () => y0, 0.022, wall);
        const [p, q] = [spot(s, a[0], y0, -0.07), spot(s, b[0], y0, -0.07)];
        m.quad(q, p, spot(s, a[0], a[1], -0.07), spot(s, b[0], b[1], -0.07), wall);
        quad(a, b, (e) => e[1] - 0.032, 0.036, TRIM, 0.012);
      } else block(m, s, a[0] - 0.012, a[0] + 0.012, -0.07, 0.036, Math.min(a[1], b[1]) - 0.03, Math.max(a[1], b[1]) + 0.012, TRIM);
      if (b[0] - a[0] > 1e-6) m.quad(spot(s, a[0], a[1] + 0.012, 0.036), spot(s, b[0], b[1] + 0.012, 0.036), spot(s, b[0], b[1] + 0.012, -0.08), spot(s, a[0], a[1] + 0.012, -0.08), TRIM);
    });
    for (const [u, k] of [[0, 1], [s.len, -1]] as const) { const e: V3[] = [spot(s, u, y0, 0.022), spot(s, u, y0, -0.07), spot(s, u, edge[0]![1], -0.07), spot(s, u, edge[0]![1], 0.022)]; if (k < 0) m.quad(e[0]!, e[1]!, e[2]!, e[3]!, wall); else m.quad(e[3]!, e[2]!, e[1]!, e[0]!, wall); }
    if (kind === 1) { const a = spot(s, s.len / 2 - 0.2 * s.len, y0 + peak * 1.16 + 0.04, 0.036); const b = spot(s, s.len / 2 + 0.2 * s.len, y0 + peak * 1.16 + 0.04, 0.036); m.tri(a, b, spot(s, s.len / 2, y0 + peak * 1.16 + 0.14, 0.036), TRIM); m.tri(b, a, spot(s, s.len / 2, y0 + peak * 1.16 + 0.14, 0.036), TRIM); }
  }
  block(m, s, -0.01, s.len + 0.01, 0, 0.075, y0 - 0.055, y0 + 0.012, TRIM);
  if (!hoist || peak < 0.3) return;
  // Vrata na půdu a trám s kladkou, na kterém se vytahuje náklad.
  const [u, v] = [s.len / 2, y0 + 0.06];
  const f = 0.024;
  block(m, s, u - 0.075, u + 0.075, 0, f + 0.004, v - 0.012, v + 0.212, TRIM);
  block(m, s, u - 0.06, u + 0.06, 0, f + 0.01, v, v + 0.2, new THREE.Color('#4a6b52'));
  block(m, s, u - 0.003, u + 0.003, 0, f + 0.013, v, v + 0.2, TIMBER);
  block(m, s, u - 0.013, u + 0.013, -0.05, 0.2, v + 0.232, v + 0.262, TIMBER);
  const [a, b] = [spot(s, u, v + 0.235, 0.18), spot(s, u, v + 0.02, 0.18)];
  m.branch(a, b, 0.004, 0.004, new THREE.Color('#c9b083'), 3);
  m.branch(b, [b[0], b[1] - 0.04, b[2]], 0.009, 0.006, new THREE.Color('#3a3d42'), 4);
}
/** Štít předstupující před okap: za ním dobíhá do střechy malé sedlo. */
export function wallGable(m: MeshBuilder, s: Seg, y0: number, pitch: number, wall: THREE.Color, roof: THREE.Color, seed: number): void {
  northGable(m, s, y0, pitch, wall, seed);
  const [mid, top] = [s.len / 2, y0 + (pitch * s.len) / 2];
  const back = spot(s, mid, top, -mid);
  m.tri(spot(s, 0, y0, -0.02), spot(s, mid, top, -0.02), back, roof);
  m.tri(back, spot(s, mid, top, -0.02), spot(s, s.len, y0, -0.02), roof);
}

/** Okraj rozdělený mezerou tam, kde na střechu ústí schodiště z nižší; druhé dva údaje říkají, jestli kus sahá na levý a pravý konec. */
function gapped(w: World, s: Seg, cells: readonly (readonly [number, number])[], d: number): [Seg, boolean, boolean][] {
  const [nx, nz] = SIDES[d]!;
  const gaps: [number, number][] = [];
  if (w.clutter.size > 0) for (const [x, y] of cells) {
    const [i, j, e] = [x + nx, y + nz, (d + 2) % 4];
    if (!w.isLand(i, j) || !roofClimbKind(w, i, j, e) || roofClimbProblem(w, i, j, e) !== null) continue;
    const c = roofClimbOf(w, i, j, e);
    const at = [LANDING - 0.02, 0.5].map((k) => { const [px, pz] = [x + 0.5 + c.along[0] * k - s.a[0], y + 0.5 + c.along[1] * k - s.a[1]]; return px * nz - pz * nx; });
    gaps.push([Math.min(...at), Math.max(...at)]);
  }
  if (gaps.length === 0) return [[s, true, true]];
  const out: [Seg, boolean, boolean][] = [];
  let from = 0;
  const add = (a: number, b: number): void => { if (b - a < 0.06) return; const p = spot(s, a, 0); out.push([{ ...s, a: [p[0], p[2]], len: b - a, mid: s.mid - a }, a === 0, b === s.len]); };
  for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) { add(from, Math.max(from, a)); from = Math.max(from, b); }
  add(from, s.len);
  return out;
}

/** Okraj ploché střechy: hradní cimbuří na krakorcích, pouštní zídka či stupňovité cimbuří, městské kuželkové zábradlí. */
export function rail(m: MeshBuilder, s: Seg, left: boolean, right: boolean, y0: number, wall: THREE.Color, look: string, shape: RoofShape): void {
  if (look === 'castle' && shape !== 'terrace') { battlements(m, s, left, right, y0, wall); return; }
  const [u0, u1] = [left ? -0.012 : 0.05, s.len + (right ? 0.012 : -0.05)];
  if (u1 <= u0) return;
  if (look !== 'desert') {
    block(m, s, u0, u1, -0.045, 0.015, y0 - 0.03, y0 + 0.02, tint(wall, 1.1));
    block(m, s, u0, u1, -0.045, 0.015, y0 + 0.16, y0 + 0.19, tint(wall, 1.15));
    const n = Math.max(2, Math.round((u1 - u0) / 0.075));
    for (let i = 0; i < n; i++) { const u = u0 + ((i + 0.5) * (u1 - u0)) / n; block(m, s, u - 0.013, u + 0.013, -0.03, 0, y0 + 0.02, y0 + 0.16, STONE); }
    return;
  }
  const c = tint(wall, 1.05);
  block(m, s, u0, u1, -0.05, 0.012, y0 - 0.03, y0 + 0.11, c);
  if (shape !== 'battlement') { block(m, s, u0 - 0.006, u1 + 0.006, -0.056, 0.02, y0 + 0.11, y0 + 0.13, tint(wall, 1.18)); return; }
  const n = Math.max(1, Math.round((u1 - u0) / 0.15));
  for (let i = 0; i < n; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / n;
    for (const [r, h] of [[0.055, 0.04], [0.037, 0.08], [0.018, 0.12]] as const) block(m, s, u - r, u + r, -0.045, 0.007, y0 + 0.11, y0 + 0.11 + h, c);
  }
}

/** Kupole: bubínek, vypouklý plášť a zlatá špička; v poušti s půlměsícem. */
export function dome(m: MeshBuilder, x: number, z: number, r: number, y: number, drum: number, color: THREE.Color, wall: THREE.Color, tip = true): void {
  m.mark('kupole');
  const n = 12;
  if (drum > 0) m.prism(x, z, n, r * 1.04, r * 1.04, y, y + drum, (i) => tint(wall, i % 2 ? 1.1 : 1));
  const line: [number, number][] = [[1, 0], [1.06, 0.2], [1.02, 0.42], [0.86, 0.66], [0.6, 0.88], [0.28, 1.06], [0, 1.22]];
  for (let k = 0; k + 1 < line.length; k++) m.prism(x, z, n, line[k]![0] * r, line[k + 1]![0] * r, y + drum + line[k]![1] * r, y + drum + line[k + 1]![1] * r, (i) => color.clone().multiplyScalar(i % 2 ? 1.05 : 0.95), 0, false);
  if (!tip) return;
  const top = y + drum + 1.18 * r;
  m.box(x, z, 0.014, 0.014, top, top + 0.1, GOLD);
  // Půlměsíc z krátkých článků.
  for (let i = 0; i < 6; i++) { const a = Math.PI * 0.75 + i * 0.6; const at = (f: number): V3 => [x + Math.cos(f) * 0.045, top + 0.14 + Math.sin(f) * 0.045, z]; m.branch(at(a), at(a + 0.6), 0.009, 0.009, GOLD); }
}

/** Co stojí na ploché střeše: kupole, minaret, větrná věž, plachta, květináče. */
function flatTop(m: MeshBuilder, w: World, plan: HousePlan, p: Part, inset: number, y0: number, color: THREE.Color, wall: THREE.Color, lid: (x: number, y: number) => boolean): void {
  const { rule, unit } = plan;
  const inner = 0.5 - inset - 0.07;
  const windy = (x: number, y: number): boolean => plan.winds.some(([i, j]) => i === x && j === y);
  for (const [x, y] of p.tiles) if (windy(x, y)) windTower(m, x + 0.5, y + 0.5, y0, wall, unit + spotSeed(w, x, y)[0]);
  if (isMinaret(plan, p)) {
    // Minaret: ochoz a nad ním užší válec s kupolí.
    const [x, z] = [p.tiles[0]![0] + 0.5, p.tiles[0]![1] + 0.5];
    m.prism(x, z, 10, 0.17, 0.16, y0, y0 + 0.62, (i) => tint(wall, i % 2 ? 1.12 : 1));
    for (let i = 0; i < 5; i++) { const f = (i / 5) * Math.PI * 2; m.box(x + Math.cos(f) * 0.16, z + Math.sin(f) * 0.16, 0.05, 0.05, y0 + 0.24, y0 + 0.44, new THREE.Color('#33291f'), f); }
    m.prism(x, z, 10, 0.2, 0.22, y0 + 0.58, y0 + 0.64, () => tint(wall, 1.15));
    dome(m, x, z, 0.16, y0 + 0.64, 0, color, wall);
    return;
  }
  if (p.shape === 'dome') {
    const has = (x: number, y: number): boolean => p.tiles.some(([i, j]) => i === x && j === y);
    const cx = p.tiles.reduce((s, [x]) => s + x + 0.5, 0) / p.tiles.length;
    const cz = p.tiles.reduce((s, [, y]) => s + y + 0.5, 0) / p.tiles.length;
    let best = { x: 0, z: 0, r: 0, d: Infinity };
    for (const [x, y] of p.tiles) {
      const big = has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1);
      const o = big ? 1 : 0.5;
      const d = Math.hypot(x + o - cx, y + o - cz) - (big ? 100 : 0);
      if (d < best.d - 1e-6) best = { x: x + o, z: y + o, r: big ? 0.58 : inner - 0.02, d };
    }
    // Podlouhlá loď má kupoli přesně uprostřed, i když tam leží hranice čtverců.
    if (best.r < 0.5 && has(Math.floor(cx - 0.01), Math.floor(cz)) && has(Math.floor(cx + 0.01), Math.floor(cz)) && Number.isInteger(cx)) best.x = cx;
    if (best.r < 0.5 && has(Math.floor(cx), Math.floor(cz - 0.01)) && has(Math.floor(cx), Math.floor(cz + 0.01)) && Number.isInteger(cz)) best.z = cz;
    dome(m, best.x, best.z, best.r, y0, p.nave ? 0.16 : 0.08, color, wall);
    return;
  }
  if (p.shape === 'cupolas') { for (const [x, y] of p.tiles) if (!windy(x, y)) dome(m, x + 0.5, y + 0.5, inner * 0.82, y0, 0.03, new THREE.Color(rule.roof.colors[1] ?? rule.roof.colors[0]!), wall, false); return; }
  if (rule.rank === 'castle' || rule.rank === 'church' || p.tower) return;
  const free = p.tiles.filter(([x, y]) => SIDES.every(([dx, dy]) => !plan.partAt(x + dx, y + dy) || plan.partAt(x + dx, y + dy)!.n <= p.n));
  if (rule.look === 'desert' && rule.rank === 'town' && plan.winds.length === 0 && free.length > 0 && hash(unit, p.n, 91) < 0.35) {
    // Větrná věž (bádgír) ochlazuje dům pod sebou.
    const [x, y] = free[Math.floor(hash(unit, 92) * free.length)]!;
    const [cx, cz] = [x + 0.5 + 0.12, y + 0.5 - 0.1];
    m.box(cx, cz, 0.2, 0.2, y0, y0 + 0.5, wall);
    m.box(cx, cz, 0.235, 0.235, y0 + 0.5, y0 + 0.54, tint(wall, 1.15));
    for (const v of [-0.05, 0, 0.05]) { m.box(cx + v, cz, 0.022, 0.206, y0 + 0.24, y0 + 0.44, new THREE.Color('#33291f')); m.box(cx, cz + v, 0.206, 0.022, y0 + 0.24, y0 + 0.44, new THREE.Color('#33291f')); }
  }
  // Kde vede schodiště nebo kde se z něj vystupuje, musí zůstat volno.
  const climbs = new Set(p.tiles.flatMap(([x, y]) => SIDES.flatMap(([dx, dy], d) => (roofClimbKind(w, x, y, d) ? [`${x},${y}`] : w.isLand(x + dx, y + dy) && roofClimbKind(w, x + dx, y + dy, (d + 2) % 4) ? [`${x},${y}`] : []))));
  p.tiles.forEach(([x, y], i) => {
    if (windy(x, y) || lid(x, y) || climbs.has(`${x},${y}`)) return;
    const r = hash(unit, ...spotSeed(w, x, y).slice(0, 2), 93);
    const [cx, cz] = [x + 0.5, y + 0.5];
    if (r < 0.4) {
      // Plachta na tyčkách.
      const c = CLOTH[Math.floor(hash(unit, i, 94) * CLOTH.length)]!;
      const e = inner - 0.06;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(cx + a * e, cz + b * e, 0.018, 0.018, y0, y0 + 0.36, TIMBER);
      for (let k = 0; k < 4; k++) { const [a, b] = [cx - e + (k * e) / 2, cx - e + ((k + 1) * e) / 2]; const cc = k % 2 ? FRAME : c; const h = (v: number): number => y0 + 0.36 - 0.05 * Math.sin(((v - cx + e) / (2 * e)) * Math.PI); m.quad([a, h(a), cz + e], [b, h(b), cz + e], [b, h(b), cz - e], [a, h(a), cz - e], cc); m.quad([a, h(a), cz - e], [b, h(b), cz - e], [b, h(b), cz + e], [a, h(a), cz + e], tint(cc, 0.7)); }
    } else if (r < 0.75) {
      for (const [a, b] of [[-0.2, 0.18], [0.2, 0.2]] as const) { m.prism(cx + a, cz + b, 6, 0.035, 0.05, y0, y0 + 0.08, () => new THREE.Color('#a8603f')); m.blob(cx + a, y0 + 0.13, cz + b, 0.065, 0.07, 0.065, 0.2, spotSeed(w, x, y)[0] + spotSeed(w, x, y)[1] + i, new THREE.Color('#5f8a48'), 0); }
    }
  });
}

/** Dveře z vyšší části na terasu nižší. */
export const terraceDoor = (m: MeshBuilder, s: Seg, y0: number, masonry: boolean, desert: boolean): void => plainDoor(m, s, s.mid, y0, masonry, desert);

/** Střecha domu přilepeného k hradbě: od okapu do ulice stoupá až k jejímu líci; pouštní zůstane plochá. */
function leanRoof(m: MeshBuilder, w: World, plan: HousePlan, p: Part, { d, reach, top }: Lean, inset: number, y0: number, color: THREE.Color, wall: (x: number, y: number) => Top, thick: number): void {
  const { rule, unit } = plan;
  const [dx, dy] = SIDES[d]!;
  const front = (d + 2) % 4;
  const even = d % 2 === 0;
  const run = 1 - inset + reach;
  const flat = isFlat(p.shape);
  const along = p.tiles.map(([x, y]) => (even ? y : x));
  const [lo, hi] = [Math.min(...along), Math.max(...along) + 1];
  const [fx, fy] = p.tiles[0]!;
  const end = (v: number, side: number): boolean => { const [x, y] = even ? [fx, v] : [v, fy]; return housesMeet(w, x, y, even ? 0 : side, even ? side : 0, p.n - 1); };
  const [joinedLo, joinedHi] = [end(lo, -1), end(hi - 1, 1)];
  // Vyšší část téhož domu má zeď až za hranou čtverce, střecha k ní musí dosáhnout.
  const reachIn = (v: number, side: number): number => { const [x, y] = even ? [fx, v + side] : [v + side, fy]; return w.isLand(x, y) && (plan.partAt(x, y)?.n ?? 0) > p.n ? rule.inset : 0; };
  const line = (even ? fx : fy) + (dx + dy > 0 ? inset : 1 - inset);
  const s = segOf(fx, fy, front, line, lo + (joinedLo ? -reachIn(lo, -1) : inset), hi - (joinedHi ? -reachIn(hi - 1, 1) : inset));
  const flip = front === 0 || front === 3;
  const [left, right] = flip ? [joinedHi, joinedLo] : [joinedLo, joinedHi];
  const c = wall(fx, fy).color;
  if (flat) {
    m.quad(spot(s, 0, y0), spot(s, s.len, y0), spot(s, s.len, y0, -run), spot(s, 0, y0, -run), rule.look === 'desert' ? tint(c, 1.06) : new THREE.Color('#b09a80'));
    rail(m, s, !left, !right, y0, c, rule.look, p.shape);
    const f = spot(s, 0, 0, -run);
    const g = spot(s, s.len, 0, 0);
    // Boky zídky mezi ulicí a hradbou.
    if (!left) { const q: Seg = { ...s, d: (front + 1) % 4, a: [f[0], f[2]], len: run }; rail(m, q, false, true, y0, c, rule.look, p.shape); }
    if (!right) { const q: Seg = { ...s, d: (front + 3) % 4, a: [g[0], g[2]], len: run }; rail(m, q, true, false, y0, c, rule.look, p.shape); }
    return;
  }
  // K vysoké hradbě se střecha zvedne až pod ochoz, nad nízkou zůstane mírná.
  const rise = Math.min(rule.roof.pitch * run, p.annex ? top - y0 : top > y0 + 0.3 ? top + 0.1 - y0 : 0.75 * rule.floorHeight);
  const at = (u: number, o: number): V3 => spot(s, u, y0 + (rise * -o) / run, o);
  const low = (v: V3): V3 => [v[0], v[1] - thick, v[2]];
  const [u0, u1] = [left ? 0 : -OVERHANG, s.len + (right ? 0 : OVERHANG)];
  const under = tint(color, 0.55);
  const [a, b, e, f] = [at(u0, OVERHANG), at(u1, OVERHANG), at(u1, -run), at(u0, -run)];
  m.quad(a, b, e, f, color);
  m.quad(low(f), low(e), low(b), low(a), under);
  m.quad(low(a), low(b), b, a, under);
  m.quad(low(b), low(e), e, b, under);
  m.quad(low(f), low(a), a, f, under);
  m.tri(spot(s, 0, y0, -run), spot(s, 0, y0), at(0, -run), c);
  m.tri(spot(s, s.len, y0), spot(s, s.len, y0, -run), at(s.len, -run), c);
  m.quad(spot(s, s.len, y0, -run), spot(s, 0, y0, -run), at(0, -run), at(s.len, -run), c);
  const q = at(s.len * (0.3 + 0.4 * hash(unit, 95)), -run * 0.6);
  if (!plan.shed && !p.annex) chimney(m, q[0], q[2], y0, q[1], plan.craft);
}

/** Cimbuří předsazené na krakorcích (podsebití). */
function battlements(m: MeshBuilder, s: Seg, left: boolean, right: boolean, y0: number, wall: THREE.Color): void {
  const c = tint(wall, 1.06);
  // Na nároží se předsazené zdi potkají, v koutě a u vyšší zdi končí s lícem.
  const [u0, u1] = [left ? -0.05 : 0.05, s.len + (right ? 0.05 : -0.05)];
  block(m, s, u0, u1, -0.04, 0.05, y0 - 0.03, y0 + 0.12, c);
  const n = Math.max(1, Math.round((u1 - u0) / 0.11)) | 1;
  for (let i = 0; i < n; i += 2) block(m, s, u0 + ((u1 - u0) * i) / n, u0 + ((u1 - u0) * (i + 1)) / n, -0.04, 0.05, y0 + 0.12, y0 + 0.23, c);
  const k = Math.max(2, Math.round(s.len / 0.13));
  for (let i = 0; i < k; i++) {
    const u = ((i + 0.5) * s.len) / k;
    block(m, s, u - 0.022, u + 0.022, 0, 0.045, y0 - 0.09, y0 - 0.03, tint(wall, 0.9));
  }
}

/** Vikýř: malý štít s oknem. Postaví se jen tam, kde je pro něj na ploše střechy místo. */
function dormer(m: MeshBuilder, s: Seg, y0: number, pitch: number, height: (x: number, z: number) => number, color: THREE.Color, under: THREE.Color, wall: THREE.Color): void {
  m.mark('vikyr');
  const u = s.len / 2;
  const [half, front] = [0.085, 0.07];
  const roofAt = (v: number, deep: number): number => { const p = spot(s, v, 0, -deep); return height(p[0], p[2]) - y0; };
  let deep = front;
  while (deep < 0.9 && [-half - 0.03, 0, half + 0.03].every((v) => Math.abs(roofAt(u + v, deep + 0.02) - pitch * (deep + 0.02)) < 1e-6)) deep += 0.02;
  const peak = Math.min(pitch * front + 0.32, pitch * deep);
  const top = peak - 0.085;
  if (top - pitch * front < 0.13) return;
  const at = (v: number, h: number, o: number): V3 => spot(s, u + v, y0 + h, -o);
  const base = pitch * front;
  m.quad(at(-half, base, front), at(half, base, front), at(half, top, front), at(-half, top, front), wall);
  m.tri(at(-half, top, front), at(half, top, front), at(0, peak, front), wall);
  m.tri(at(half, base, front), at(half, top, top / pitch), at(half, top, front), wall);
  m.tri(at(-half, base, front), at(-half, top, front), at(-half, top, top / pitch), wall);
  dormerWindow(m, s, u, y0 + base + 0.02, y0 + top + 0.005, -front);
  const [e, drop, f] = [half + 0.025, 0.025, front - 0.03];
  const c = tint(color, 0.95);
  const [l, r, p] = [at(-e, top - drop, f), at(e, top - drop, f), at(0, peak, f)];
  const [bl, br, bp] = [at(-e, top - drop, (top - drop) / pitch), at(e, top - drop, (top - drop) / pitch), at(0, peak, peak / pitch)];
  m.quad(r, br, bp, p, c);
  m.quad(l, p, bp, bl, c);
  m.quad(p, bp, br, r, under);
  m.quad(bl, bp, p, l, under);
}

/** Sanktusník: věžička se zvonem na nejvyšším místě hřebene, co nejblíž středu paláce. */
function belfry(m: MeshBuilder, part: [number, number][], height: (x: number, z: number) => number, color: THREE.Color): void {
  const cx = part.reduce((n, [x]) => n + x + 0.5, 0) / part.length;
  const cz = part.reduce((n, [, y]) => n + y + 0.5, 0) / part.length;
  let best = { x: 0, z: 0, h: -Infinity, d: Infinity };
  for (const [x, y] of part) for (const [ox, oz] of [[0.5, 0.5], [1, 0.5], [0.5, 1], [1, 1]] as const) {
    const [px, pz] = [x + ox, y + oz];
    const h = height(px, pz);
    const d = Math.hypot(px - cx, pz - cz);
    if (h > best.h + 1e-3 || (h > best.h - 1e-3 && d < best.d - 1e-6)) best = { x: px, z: pz, h, d };
  }
  const { x, z, h } = best;
  m.box(x, z, 0.2, 0.2, h - 0.15, h + 0.08, tint(color, 0.85));
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) m.box(x + i * 0.07, z + j * 0.07, 0.03, 0.03, h + 0.08, h + 0.24, FRAME);
  m.prism(x, z, 8, 0.045, 0.02, h + 0.12, h + 0.2, () => GOLD);
  m.box(x, z, 0.2, 0.2, h + 0.24, h + 0.26, tint(color, 0.85));
  m.prism(x, z, 4, 0.16, 0, h + 0.26, h + 0.62, (i) => tint(color, i % 2 ? 1 : 0.9), Math.PI / 4);
  m.box(x, z, 0.014, 0.014, h + 0.6, h + 0.72, GOLD);
}

function chimney(m: MeshBuilder, x: number, z: number, y0: number, roof: number, craft: string | null): void {
  m.mark('komin');
  if (craft === 'stodola') return;
  // Kde se peče, kove nebo ohřívá voda, je komín silný a vysoký.
  const hot = craft !== null && ['pekar', 'lazebnik', 'podkovar'].includes(craft);
  const [r, high] = hot ? [0.17, 0.4] : [0.1, 0.2];
  m.box(x, z, r, r, Math.max(y0, roof - 0.25), roof + high, CHIMNEY);
  m.box(x, z, r + 0.025, r + 0.025, roof + high, roof + high + 0.035, CHIMNEY.clone().multiplyScalar(0.8));
}

/** Městský dům na jeden čtverec: štít míří do ulice, okapy k sousedům. */
function streetGable(m: MeshBuilder, w: World, x: number, y: number, k: number, y0: number, inset: number, pitch: number, color: THREE.Color, under: THREE.Color, top: Top, seed: number, stepped: boolean, north: boolean, shed: boolean, craft: string | null, eaves: Part['eaves'] = null, thick: number, crest: (peaks: Omit<Peak, 'm' | 'i' | 'seed' | 'c' | 'flat'>[], flat: boolean) => boolean): void {
  const wall = top.color;
  const joined = SIDES.map(([dx, dy]) => housesMeet(w, x, y, dx, dy, k));
  const free = (a: number, b: number): number => Number(!joined[a]!) + Number(!joined[b]!);
  // along = hřeben vede od severu na jih, štíty jsou na severu a jihu.
  const along = free(0, 2) === free(1, 3) ? hash(seed, 7) > 0.5 : free(1, 3) > free(0, 2);
  const [right, left, front, back] = along ? [joined[0]!, joined[2]!, joined[1]!, joined[3]!] : [joined[3]!, joined[1]!, joined[0]!, joined[2]!];
  // u napříč hřebenem, v podél; při otočení jde u proti ose y mapy, aby strany zůstaly vně.
  const P = (u: number, h: number, v: number): V3 => (along ? [x + u, h, y + v] : [x + v, h, y + 1 - u]);
  const [u0, u1] = [left ? 0 : inset, right ? 1 : 1 - inset];
  const [v0, v1] = [back ? 0 : inset, front ? 1 : 1 - inset];
  const mid = (u0 + u1) / 2;
  const ridge = y0 + pitch * (mid - u0);
  const deep = eaves ? Math.min(DEEP, inset - 0.01) : OVERHANG;
  const lift = eaves ? Math.min(pitch, FLARE) : pitch;
  const [e0, e1] = [left ? 0 : deep, right ? 0 : deep];
  const [a, b] = [u0 - e0, u1 + e1];
  const [ha, hb] = [y0 - lift * e0, y0 - lift * e1];
  const hang = stepped ? 0 : deep;
  const [s, t] = [back ? 0 : v0 - hang, front ? 1 : v1 + hang];
  const down = (p: V3): V3 => [p[0], p[1] - thick, p[2]];
  const slope = (p: V3, q: V3, r: V3, o: V3): void => { m.quad(p, q, r, o, color); m.quad(down(o), down(r), down(q), down(p), under); };
  slope(P(u1, y0, t), P(u1, y0, s), P(mid, ridge, s), P(mid, ridge, t));
  slope(P(u0, y0, s), P(u0, y0, t), P(mid, ridge, t), P(mid, ridge, s));
  if (!right) slope(P(b, hb, t), P(b, hb, s), P(u1, y0, s), P(u1, y0, t));
  if (!left) slope(P(a, ha, s), P(a, ha, t), P(u0, y0, t), P(u0, y0, s));
  const board = (p: V3, q: V3): void => m.quad(down(p), down(q), q, p, under);
  if (!right) board(P(b, hb, t), P(b, hb, s));
  if (!left) board(P(a, ha, s), P(a, ha, t));
  board(P(u0, y0, t), P(mid, ridge, t));
  board(P(mid, ridge, t), P(u1, y0, t));
  board(P(u1, y0, s), P(mid, ridge, s));
  board(P(mid, ridge, s), P(u0, y0, s));
  if (!left) { board(P(a, ha, t), P(u0, y0, t)); board(P(u0, y0, s), P(a, ha, s)); }
  if (!right) { board(P(u1, y0, t), P(b, hb, t)); board(P(b, hb, s), P(u1, y0, s)); }
  if (eaves) {
    const under = (d: number, line: number): void => brackets(m, along ? segOf(x, y, d, x + line, y + v0, y + v1) : segOf(x, y, d, y + 1 - line, x + v0, x + v1), eaves, y0 - thick, deep, deep * lift, wall);
    if (!right) under(along ? 0 : 3, u1);
    if (!left) under(along ? 2 : 1, u0);
  }
  m.tri(P(u0, y0, v1), P(u1, y0, v1), P(mid, ridge, v1), wall);
  m.tri(P(u1, y0, v0), P(u0, y0, v0), P(mid, ridge, v0), wall);
  for (const near of [true, false]) {
    if (near ? front : back) continue;
    const g = along ? segOf(x, y, near ? 1 : 3, y + (near ? v1 : v0), x + u0, x + u1) : segOf(x, y, near ? 0 : 2, x + (near ? v1 : v0), y + 1 - u1, y + 1 - u0);
    if (stepped && north) northGable(m, g, y0, pitch, wall, seed, near); else if (stepped) steps(m, g, y0, pitch, wall);
    else if (!shed) atticWindow(m, g, g.len / 2, y0 + 0.07, top.masonry);
  }
  if (!(stepped && north)) crest([true, false].filter((near) => !(near ? front : back)).map((near) => { const p = P(mid, ridge + (stepped ? 0.07 : 0), near ? (stepped ? v1 : t) : stepped ? v0 : s); return { x: p[0], y: p[1], z: p[2], dx: along ? 0 : near ? 1 : -1, dz: along ? (near ? 1 : -1) : 0 }; }), false);
  const c = P(mid + 0.17, 0, 0.3);
  if (!shed) chimney(m, c[0], c[2], y0, ridge - pitch * 0.17, craft);
}
