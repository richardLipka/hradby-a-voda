import { LEVEL_H, SEA_LEVEL, SUB } from './constants';
import { buildLand, type Ground, growPlants, type Landscape, treesOf } from './landscape';
import { remapFire } from './fire';
import type { Rules } from './rules';
import { encodeLevel, type MapFile, pack, TO_RIM, unpackBytes, type World } from './world';

/** Úpravy celých map: prázdná mapa a přidání země za okraj. */
export const MAP_SIZE = { min: 12, max: 128 } as const;

/** Pevnina klasické mapy pro generátor krajiny: vnitřní body a čtverce. */
export function groundOf(width: number, height: number): Ground {
  const [W, H] = [width - 1, height - 1];
  const nodes = Array.from({ length: W * H }, (_, i) => [(i % W) + 1, Math.floor(i / W) + 1] as const);
  const cells = Array.from({ length: (W - 1) * (H - 1) }, (_, i) => { const a = Math.floor(i / (W - 1)) * W + (i % (W - 1)); return [a, a + 1, a + W + 1, a + W]; });
  return { nodes, cells };
}
/** Buňka generátoru → čtverec mapy. */
export const tileOfGround = (width: number, cell: number): number => { const n = width - 2; return (Math.floor(cell / n) + 1) * width + (cell % n) + 1; };

/** Nová klasická mapa s vygenerovanou krajinou. */
export function landMap(l: Landscape, width: number, height: number, rules: Rules, name: string): MapFile {
  const g = groundOf(width, height);
  const b = buildLand(l, g, rules.soils);
  const W = width - 1;
  const soils = Object.entries(rules.soils);
  const xy = (cell: number): { x: number; y: number } => { const t = tileOfGround(width, cell); return { x: t % width, y: Math.floor(t / width) }; };
  const rows = Array.from({ length: height }, () => Array<string>(width).fill(soils[0]![1].code));
  for (const [cell, id] of b.soils) { const { x, y } = xy(cell); rows[y]![x] = rules.soils[id]!.code; }
  const trees = [...treesOf(growPlants(l.plants, l.seed, l.height, g, b.levels, b.wet, rules.trees), l.seed, rules.trees)].flatMap(([cell, list]) => list.map((tree) => ({ ...xy(cell), tree })));
  // Moře v mapě je od začátku plné, jinak by se do něj voda teprve valila přes okraj. V korytě řeky je mělká voda, dál ho plní pramen.
  const water: NonNullable<MapFile['water']> = [];
  g.cells.forEach((q, cell) => {
    const c = q.map((p) => b.levels[p]!);
    const sea = c.some((n) => n < 0);
    if (!sea && !(b.springs.size > 0 && b.wet.has(cell))) return;
    const level = sea ? SEA_LEVEL / LEVEL_H : Math.min(...c) + 0.7;
    const { x, y } = xy(cell);
    const last = water[water.length - 1];
    if (last && last.y === y && last.x + last.w === x && last.level === level) last.w++; else water.push({ x, y, w: 1, h: 1, level });
  });
  return {
    format: 'hradby-mapa', id: `nova-${Date.now()}`, name, description: `${name}, ${width} × ${height} čtverců.`, width, height, seed: l.seed,
    levels: Array.from({ length: height + 1 }, (_, y) => Array.from({ length: width + 1 }, (_, x) => (x === 0 || y === 0 || x === width || y === height ? '0' : encodeLevel(b.levels[(y - 1) * W + x - 1]!))).join('')),
    soils: rows.map((r) => r.join('')), sources: [...b.springs].map(([cell, rate]) => ({ ...xy(cell), rate })), trees,
    // Hladina se nastaví podle břehu, až když terén stojí; −99 znamená po okraj.
    water, lakes: b.lakes.map((cell) => ({ ...xy(cell), level: TO_RIM })),
    units: [{ kind: 'worker', ...xy(dryCell(g, b.levels, b.wet)) }],
  };
}
/** Současná krajina klasické mapy pro výměnu porostu. */
export function standingOf(w: World): { ground: Ground; levels: Int8Array; wet: Set<number>; height: number; free(cell: number): boolean } {
  const ground = groundOf(w.w, w.h);
  const levels = Int8Array.from(ground.nodes, ([x, y]) => w.levels[y * (w.w + 1) + x]!);
  const wet = new Set(ground.cells.flatMap((_, i) => { const t = tileOfGround(w.w, i); return w.depthAt((t % w.w) + 0.5, Math.floor(t / w.w) + 0.5) > 0.05 ? [i] : []; }));
  // Rákosina se sází ke břehu, a tak nevadí; jinde rozhodne, jestli tam něco smí růst.
  return { ground, levels, wet, height: Math.max(2, ...levels), free: (i) => { const t = tileOfGround(w.w, i); return w.rocks[t] === 0 && w.fields[t] === 0 && w.roads[t] === 0 && w.canStandTree(t); } };
}
/** Suché rovné místo co nejblíž středu, kde může začínat dělník. */
function dryCell(g: Ground, levels: ArrayLike<number>, wet: ReadonlySet<number>): number {
  const n = g.nodes.length;
  const [cx, cz] = [g.nodes.reduce((s, p) => s + p[0], 0) / n, g.nodes.reduce((s, p) => s + p[1], 0) / n];
  let [best, d] = [0, Infinity];
  g.cells.forEach((q, i) => { const c = q.map((p) => levels[p]!); const e = Math.hypot(g.nodes[q[0]!]![0] - cx, g.nodes[q[0]!]![1] - cz) + (wet.has(i) || Math.min(...c) < 1 ? 1e6 : 0) + (Math.max(...c) - Math.min(...c)) * 5; if (e < d) [best, d] = [i, e]; });
  return best;
}

/** O kolik čtverců mapu na které straně zvětšit. */
export interface Margins { west: number; north: number; east: number; south: number }

/** Přidá zemi za okraj; co už na mapě je, zůstane na místě. Nová země pokračuje v úrovni nejbližšího okraje. */
export function enlarge(m: MapFile, { west, north, east, south }: Margins): MapFile {
  const [width, height] = [m.width + west + east, m.height + north + south];
  const inner = (v: number, max: number): number => Math.min(max - 1, Math.max(1, v));
  // Dosavadní krajní body byly moře, nahradí je sousední pevnina.
  const levels = Array.from({ length: height + 1 }, (_, y) => Array.from({ length: width + 1 }, (_, x) => m.levels[inner(y - north, m.height)]![inner(x - west, m.width)]!).join(''));
  const rows = (list: string[] | undefined, empty: string | null): string[] | undefined => list && Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    const [i, j] = [x - west, y - north];
    // Povrch krajních čtverců nikdo neviděl, proto se bere až od pevniny.
    if (empty === null) return list[Math.min(m.height - 2, Math.max(1, j))]![Math.min(m.width - 2, Math.max(1, i))]!;
    return list[j]?.[i] ?? empty;
  }).join(''));
  const move = <T extends { x: number; y: number }>(list: T[] | undefined): T[] | undefined => list?.map((o) => ({ ...o, x: o.x + west, y: o.y + north }));
  const triples = (l: number[]): number[] => l.map((v, i) => v + (i % 3 === 0 ? west : i % 3 === 1 ? north : 0));
  const kinds = (k: Record<string, number[]> | undefined) => k && Object.fromEntries(Object.entries(k).map(([id, l]) => [id, triples(l)]));
  const tile = (t: number): number => (Math.floor(t / m.width) + north) * width + (t % m.width) + west;
  let waterDepth: string | undefined;
  if (m.waterDepth) {
    const old = new Float32Array(unpackBytes(m.waterDepth));
    const now = new Float32Array(width * height * SUB * SUB);
    const [nx, NX] = [m.width * SUB, width * SUB];
    old.forEach((v, i) => { if (v > 0) now[(Math.floor(i / nx) + north * SUB) * NX + (i % nx) + west * SUB] = v; });
    waterDepth = pack(now);
  }
  const next: MapFile = {
    ...m, width, height, levels, ...(m.fire ? { fire: remapFire(m.fire, tile) } : {}),
    ...without({
      soils: rows(m.soils, null), roads: rows(m.roads, '.'), fields: rows(m.fields, '.'), mosaics: m.mosaics?.map((o) => ({ ...o, tiles: o.tiles.map(tile) })),
      quays: m.quays && triples(m.quays), stairs: m.stairs && triples(m.stairs), worn: m.worn && triples(m.worn), ashes: kinds(m.ashes), clutter: kinds(m.clutter), fences: kinds(m.fences),
      furnish: m.furnish?.map((f) => ({ ...f, x0: f.x0 + west, x1: f.x1 + west, y0: f.y0 + north, y1: f.y1 + north })), water: move(m.water), waterDepth,
      fires: move(m.fires), sources: move(m.sources), lakes: move(m.lakes), structures: move(m.structures), bridges: move(m.bridges), forest: move(m.forest), trees: move(m.trees), rocks: move(m.rocks), units: move(m.units),
    }),
  };
  return next;
}
const without = <T extends object>(o: T): { [K in keyof T]?: NonNullable<T[K]> } => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as { [K in keyof T]?: NonNullable<T[K]> };
