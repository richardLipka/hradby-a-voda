import { structuresGeometry } from '../src/render/structureModels';
import type { RoofShape } from '../src/sim/rules';
import { type MapFile, World } from '../src/sim/world';
import { custom, rules } from './helpers';

export type S = NonNullable<MapFile['structures']>[number];
export const flat = (structures: S[] = [], level = (_x: number, _y: number): number => 1): World => custom(16, level, { structures });
export const put = (w: World, x: number, y: number, style: string, material: string, free = true): void => w.apply({ type: 'build', structure: 'house', tiles: [w.tile(x, y)], free, spec: { style, material } });
export const floors = (w: World, x: number, y: number): string[] | undefined => w.structureAt(x, y)?.house?.floors;
export const at = (x: number, y: number, style: string, f: string[]): S => ({ type: 'house', x, y, house: { style, floors: f } });
export const { styles, materials } = rules.houses;

/** Totéž s jediným tvarem střechy a daným podílem vikýřů. */
export const shaped = (w: World, shape: RoofShape, dormers = 0): World => {
  const r = structuredClone(w.rules);
  for (const s of Object.values(r.houses.styles)) { s.roof.shapes = [shape]; s.roof.dormers = dormers; s.roof.terraces = 0; }
  w.rules = r;
  return w;
};

/** Výšky ploch nad bodem; svislý paprsek zdola. */
export function tops(w: World, x: number, z: number, position = structuresGeometry(w).getAttribute('position').array): number[] {
  const p = position;
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const [ax, az, bx, bz, cx, cz] = [p[i]!, p[i + 2]!, p[i + 3]!, p[i + 5]!, p[i + 6]!, p[i + 8]!];
    if (Math.min(ax, bx, cx) > x + 0.01 || Math.max(ax, bx, cx) < x - 0.01 || Math.min(az, bz, cz) > z + 0.01 || Math.max(az, bz, cz) < z - 0.01) continue;
    const [ay, by, cy] = [p[i + 1]!, p[i + 4]!, p[i + 7]!];
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area) < 1e-9) continue;
    const u = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
    const v = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(ay + u * (by - ay) + v * (cy - ay));
  }
  return out.sort((a, b) => b - a);
}

/** Kde vodorovný paprsek ve směru x protne plochy. */
export function sides(w: World, y: number, z: number): number[] {
  const p = structuresGeometry(w).getAttribute('position').array.slice();
  for (let i = 0; i < p.length; i += 3) [p[i], p[i + 1]] = [p[i + 1]!, p[i]!];
  return tops(w, y, z, p);
}
