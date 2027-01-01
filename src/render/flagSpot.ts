import { housePlan, isFlat, isMinaret, type Part } from '../sim/housePlan';
import { unitTiles } from '../sim/houses';
import { footprint, isStronghold } from '../sim/walls';
import type { World } from '../sim/world';
import { houseModel } from './houseModel';
import { MeshBuilder } from './meshBuilder';
import { wallModel } from './wallModels';

/** Výška nejvyšší plochy modelu nad bodem, −∞ mimo model. Trojúhelníky se jednou roztřídí do políček, ať se neprochází celý model. */
export function heights(p: Float32Array): (x: number, z: number) => number {
  const cells = new Map<string, number[]>();
  const cell = (v: number): number => Math.floor(v * 4);
  for (let i = 0; i < p.length; i += 9) {
    const [ax, az, bx, bz, cx, cz] = [p[i]!, p[i + 2]!, p[i + 3]!, p[i + 5]!, p[i + 6]!, p[i + 8]!];
    if (Math.abs((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) < 1e-9) continue;
    for (let u = cell(Math.min(ax, bx, cx)); u <= cell(Math.max(ax, bx, cx)); u++) for (let v = cell(Math.min(az, bz, cz)); v <= cell(Math.max(az, bz, cz)); v++) {
      const l = cells.get(`${u},${v}`);
      if (l) l.push(i); else cells.set(`${u},${v}`, [i]);
    }
  }
  return (x, z) => {
    let best = -Infinity;
    for (const i of cells.get(`${cell(x)},${cell(z)}`) ?? []) {
      const [ax, az, bx, bz, cx, cz] = [p[i]!, p[i + 2]!, p[i + 3]!, p[i + 5]!, p[i + 6]!, p[i + 8]!];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
      const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) best = Math.max(best, p[i + 1]! + u * (p[i + 4]! - p[i + 1]!) + v * (p[i + 7]! - p[i + 1]!));
    }
    return best;
  };
}

export interface FlagSpot { x: number; y: number; h: number; /** Velké budovy mají větší vlajku. */ size: number }
/** Kde na budově stojí žerď vlajky: na nejvyšší části, u ploché střechy v rohu, aby nepřekážela lidem ani poklopu. */
export function flagSpot(w: World, x: number, y: number): FlagSpot | null {
  const s = w.structureAt(x, y);
  if (!s || s.ruined) return null;
  const m = new MeshBuilder();
  if (s.type === 'house') {
    const tiles = unitTiles(w, x, y);
    houseModel(m, w, tiles);
    const at = onHouse(w, tiles, m.part().position);
    return at && { ...at, size: 1 + Math.min(0.8, 0.07 * (tiles.length - 1)) };
  }
  if (!isStronghold(s)) return null;
  const tiles = footprint(s.type, s.size, s.dir).map(([ox, oy]): [number, number] => [x - s.at[0] + ox, y - s.at[1] + oy]).filter(([i, j]) => w.structureAt(i, j)?.type === s.type);
  for (const [i, j] of tiles) wallModel(m, w, i, j, w.structureAt(i, j)!);
  const over = heights(m.part().position);
  const size = tiles.length > 1 ? 1.35 : 1.1;
  // U brány na jednu z věží, u velké věže doprostřed všech čtverců.
  const [i, j] = s.type === 'gate' ? tiles.find(([a, b]) => w.structureAt(a, b)!.at.some((v) => v !== 0)) ?? tiles[0]! : [0, 0];
  const [cx, cy] = s.type === 'gate' ? [i + 0.5, j + 0.5] : [mean(tiles.map((t) => t[0])) + 0.5, mean(tiles.map((t) => t[1])) + 0.5];
  const middle = over(cx, cy);
  const floor = w.unitHeight({ up: true, path: [], x: cx, y: cy } as unknown as World['units'][number]);
  // Nad plošinou je střecha: žerď patří na její vršek.
  if (middle > floor + 0.35) return { x: cx, y: cy, h: middle, size };
  const off = s.type === 'tower' && s.size === 2 ? 0.52 : 0.25;
  return { x: cx - off, y: cy - off, h: floor, size };
}
const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;

function onHouse(w: World, tiles: [number, number][], mesh: Float32Array): { x: number; y: number; h: number } | null {
  const plan = housePlan(w, tiles);
  // Kříž zůstane na věži a nad lodí, minaretu a kupoli vlajka nepatří.
  const rank = (p: Part): number => (isMinaret(plan, p) ? -100 : 0) - (plan.rule.rank === 'church' && (p.tower || p.nave) ? 50 : 0) + p.n + (isFlat(p.shape) ? 0 : 0.5);
  const part = plan.parts.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  const inside = (x: number, y: number): boolean => part.tiles.some(([i, j]) => i === x && j === y);
  if (isFlat(part.shape)) {
    const h = plan.base + part.n * plan.rule.floorHeight;
    const off = 0.5 - plan.rule.inset - 0.14;
    // Roh, kolem kterého střecha nepokračuje.
    for (const [x, y] of part.tiles) for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      if (inside(x + dx, y) || inside(x, y + dy) || plan.winds.some(([i, j]) => i === x && j === y)) continue;
      return { x: x + 0.5 + dx * off, y: y + 0.5 + dy * off, h };
    }
  }
  const over = heights(mesh);
  const [mx, my] = [mean(part.tiles.map((t) => t[0])) + 0.5, mean(part.tiles.map((t) => t[1])) + 0.5];
  let best: { x: number; y: number; h: number; score: number } | null = null;
  const sacred = plan.sacred || plan.rule.rank === 'church';
  for (const [x, y] of part.tiles) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const [px, py] = [x + 0.5 + i * 0.2 + 0.003, y + 0.5 + j * 0.2 + 0.003];
    const h = over(px, py);
    if (!Number.isFinite(h)) continue;
    const around = Math.max(...[[0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09]].map(([a, b]) => over(px + a!, py + b!)));
    // Komín nebo kříž trčí nad okolí, hřeben ne.
    const spike = h - around > 0.12 ? 1 : 0;
    const far = Math.hypot(px - mx, py - my);
    // Nad středem kostelní lodi bývá kříž.
    const score = h - spike - (sacred ? Math.abs(far - 0.4) : far) * 0.04;
    if (!best || score > best.score) best = { x: px, y: py, h, score };
  }
  return best && { x: best.x, y: best.y, h: best.h };
}
