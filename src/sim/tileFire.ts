import { LEVEL_H, SUB } from './constants';
import { SLOTS, edgeKey } from './clutter';
import { Fire, type FireCells } from './fire';
import { type CellView, fuelOf } from './fuel';
import { deckMiddle } from './viaducts';
import type { World } from './world';

const AROUND = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;
const CORNERS = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

/** Požár nad klasickou mapou: buňkou je čtverec. */
export function tileFire(w: World, burnt: (cells: { cell: number; layer: number }[]) => void): Fire {
  const step = (list: readonly (readonly [number, number])[]) => (i: number): number[] => {
    const [x, y] = [i % w.w, Math.floor(i / w.w)];
    return list.flatMap(([dx, dy]) => (w.isLand(x + dx, y + dy) ? [i + dx + dy * w.w] : []));
  };
  const cells: FireCells = {
    n: w.w * w.h, x: (i) => (i % w.w) + 0.5, z: (i) => Math.floor(i / w.w) + 0.5, sides: step(AROUND), corners: step(CORNERS),
    at: (x, z) => { const [i, j] = [Math.floor(x), Math.floor(z)]; return w.isLand(i, j) ? w.tile(i, j) : -1; },
  };
  return new Fire(cells, {
    fuel: (i) => fuelOf(w.rules, tileView(w, i), w.climate.season),
    ground: (i) => { const [x, y] = [i % w.w, Math.floor(i / w.w)]; return w.ground(x + 0.5, y + 0.5); },
    depth: (i) => w.depthAt((i % w.w) + 0.5, Math.floor(i / w.w) + 0.5),
    soil: (i) => { const [x, y] = [(i % w.w) * SUB, Math.floor(i / w.w) * SUB]; let [m, c] = [0, 0]; for (let j = 0; j < SUB; j++) for (let k = 0; k < SUB; k++) { const n = (y + j) * w.water.nx + x + k; m += w.water.moisture[n]!; c += w.water.capacity[n]!; } return c > 0 ? Math.min(1, m / c) : 0; },
    version: () => { const { rev } = w; return `${rev.structures},${rev.trees},${rev.clutter},${rev.worn},${rev.roads},${rev.soils},${rev.rocks},${rev.terrain},${w.climate.season}`; },
    burnt,
  }, w.rules.fire, w.map.seed);
}

export function tileView(w: World, t: number): CellView {
  const [x, y] = [t % w.w, Math.floor(t / w.w)];
  const span = w.viaductAt(x, y);
  const items: string[] = [];
  for (let s = 0; s < SLOTS; s++) { const k = w.clutter.get(t * SLOTS + s); if (k) items.push(k); }
  const crop = w.fields[t]!;
  return {
    soil: w.soilIds[w.soils[t]!]!, road: w.roads[t]! > 0 ? w.roadIds[w.roads[t]! - 1]! : null, crop: crop > 0 ? w.cropIds[crop - 1]! : null, bare: (w.worn.get(t) ?? 0) >= w.rules.combat.plunder.passes, items,
    fences: [0, 1, 2, 3].flatMap((d) => { const k = w.fences.get(edgeKey(w, x, y, d)); return k ? [k] : []; }),
    trees: w.trees[t]!, rock: w.rocks[t]! > 0, structure: w.structures[t]!,
    span: span ? { kind: span.kind, deck: Math.max(LEVEL_H / 2, deckMiddle(span, x, y) - w.ground(x + 0.5, y + 0.5)) } : null,
  };
}
