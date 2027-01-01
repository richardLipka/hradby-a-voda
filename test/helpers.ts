import { readFileSync } from 'node:fs';
import type { Rules } from '../src/sim/rules';
import { type MapFile, World } from '../src/sim/world';
import { unitRules } from '../src/units';

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(`../public/data/${p}.json`, import.meta.url), 'utf8'));
export const rules = {
  resources: read('resources'), buildings: read('buildings'), trees: read('trees'), units: unitRules, combat: read('combat'), water: read('water'),
  soils: read('soils'), weather: read('weather'), walls: read('walls'), spans: read('bridges'), houses: read('houses'), roads: read('roads'), clutter: read('clutter'), fire: read('fire'),
} as Rules;
export const mapIds = read('maps/index') as string[];
export const loadMap = (id: string): MapFile => read(`maps/${id}`) as MapFile;
export const world = (id: string): World => new World(loadMap(id), rules);

/** Malá mapa s terénem daným funkcí. */
export function custom(size: number, level: (x: number, y: number) => number, extra: Partial<MapFile> = {}): World {
  const levels = Array.from({ length: size + 1 }, (_, y) => Array.from({ length: size + 1 }, (_, x) => level(x, y)).join(''));
  return new World({ format: 'hradby-mapa', id: 't', name: 't', description: '', width: size, height: size, seed: 1, levels, ...extra }, rules);
}
export function run(w: World, seconds: number, each?: (w: World) => void): void {
  for (let i = 0; i < seconds * 30; i++) { w.step(); each?.(w); }
}
