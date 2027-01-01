import { CENTER } from './clutter';
import { DEMO_BRIDGES, DEMO_CLIMATE, DEMO_FIRES, DEMO_HOUSES, DEMO_RIVER, DEMO_ROAD, DEMO_SIZE, DEMO_WALL, demoLevel, demoSpot } from './fireDemo';
import { SEA_LEVEL, LEVEL_H } from './constants';
import type { Rules } from './rules';
import { encodeLevel, type MapFile, World } from './world';

/** Klasická ukázková mapa požáru podle plánu ve fireDemo.ts; do public/data/maps/pozar.json ji zapisuje test s proměnnou ZAPIS=1. */
export function fireDemoMap(rules: Rules): MapFile {
  const N = DEMO_SIZE;
  const base: MapFile = {
    format: 'hradby-mapa', id: 'pozar', name: 'Požár', description: 'Suchá louka hoří a vítr žene oheň do obilí a k vesnici. Zastaví ho hradba, nebo řeka? Zkus déšť, jiný vítr nebo nástroj Oheň.',
    width: N, height: N, seed: 777, climate: DEMO_CLIMATE,
    levels: Array.from({ length: N + 1 }, (_, z) => Array.from({ length: N + 1 }, (_, x) => (x === 0 || z === 0 || x === N || z === N ? '0' : encodeLevel(demoLevel(x, z)))).join('')),
    water: [{ x: DEMO_RIVER[0], y: 1, w: DEMO_RIVER[1] - DEMO_RIVER[0], h: N - 2, level: SEA_LEVEL / LEVEL_H }],
  };
  const w = new World(base, rules);
  const at = (x: number, z: number): number => w.tile(Math.floor(x), Math.floor(z));
  const column = (from: number, to: number): number[] => Array.from({ length: Math.floor(to) - Math.floor(from) + 1 }, (_, i) => at(DEMO_WALL.x, from + i));
  for (const b of DEMO_BRIDGES) w.apply({ type: 'span', kind: b.kind, x0: DEMO_RIVER[0] - 1, y0: Math.floor(b.z), x1: DEMO_RIVER[1], y1: Math.floor(b.z), free: true });
  const spec = { kind: 'kamen', thick: 0, high: 1 };
  w.apply({ type: 'build', structure: 'wall', tiles: column(DEMO_WALL.from, DEMO_WALL.to), spec, free: true });
  w.apply({ type: 'build', structure: 'wall', tiles: column(...DEMO_WALL.gallery), spec: { ...spec, gallery: true }, free: true });
  w.apply({ type: 'build', structure: 'gate', tiles: [at(DEMO_WALL.x, DEMO_WALL.gate)], spec: { ...spec, size: 0 }, free: true });
  for (const z of [DEMO_WALL.from, DEMO_WALL.to]) w.apply({ type: 'build', structure: 'tower', tiles: [at(DEMO_WALL.x, z)], spec: { kind: 'kamen', roof: true }, free: true });
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) { const s = demoSpot(x + 0.5, z + 0.5, z * N + x); if (s.road) w.apply({ type: 'road', tiles: [w.tile(x, z)], road: s.road }); }
  w.apply({ type: 'road', tiles: Array.from({ length: Math.floor(DEMO_ROAD.to - DEMO_ROAD.from) + 1 }, (_, i) => at(DEMO_ROAD.from + i, DEMO_ROAD.z)).filter((t) => w.roads[t] === 0 && !w.viaductAt(t % N, Math.floor(t / N))), road: 'vozova' });
  for (const h of DEMO_HOUSES) for (const material of h.floors) w.apply({ type: 'build', structure: 'house', tiles: h.long ? [at(h.x, h.z), at(h.x + 1, h.z)] : [at(h.x, h.z)], spec: { style: h.style, material }, free: true });
  for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
    const t = w.tile(x, z);
    if (w.structures[t] || w.roads[t] || w.viaductAt(x, z)) continue;
    const s = demoSpot(x + 0.5, z + 0.5, z * N + x);
    if (s.crop) w.apply({ type: 'field', tiles: [t], crop: s.crop });
    if (s.item) w.apply({ type: 'clutter', tile: t, slot: CENTER, kind: s.item });
    if (s.trees.length > 0) w.trees[t] = s.trees;
  }
  const { waterDepth: _, soilRules: __, wallRules: ___, unitRules: ____, ...map } = w.toMap('pozar', base.name, base.description);
  return { ...map, climate: DEMO_CLIMATE, water: base.water!, fires: DEMO_FIRES.map(([x, z]) => ({ x: Math.floor(x), y: Math.floor(z) })), units: [{ kind: 'worker', x: 24, y: 24 }] };
}
