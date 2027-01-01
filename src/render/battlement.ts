import * as THREE from 'three';
import type { Merlon } from '../sim/walls';
import { type MeshBuilder, type V3, wood } from './meshBuilder';

/** Zuby cimbuří a poklopy na plošinách věží; společné hradbám, branám i věžím domů. */

const PLANK = wood('#7d5636');
const FRAME = wood('#573c28');
const IRON = new THREE.Color('#4b4f55');

/** Zídka mezi zuby a vršek zubu nad ochozem: v mezeře se dá střílet, za zubem se střelec schová celý. Stejná čísla má kryt v combat.json. */
export const SILL = 0.1;
export const TOOTH = 0.3;

export interface MerlonAt { /** Střed zubu. */ x: number; z: number; /** Osová vzdálenost sousedních zubů podél zdi. */ step: number; depth: number; y: number; high: number; /** Směr zdi. */ angle: number; /** Šířka gotického zubu jako podíl rozteče. */ share?: number }

/** Jeden zub: gotický kvádr, islámské stupňovité schůdky, nebo benátský vlaštovčí ocas. */
export function merlon(m: MeshBuilder, kind: Merlon, o: MerlonAt, color: THREE.Color): void {
  const { x, z, step, depth, y, high, angle } = o;
  if (kind === 'goticke') { m.box(x, z, step * (o.share ?? 0.5), depth, y, y + high, color, angle); return; }
  if (kind === 'islamske') {
    // Stupně se nahoru zužují, zuby se u paty skoro dotýkají.
    for (const [i, wide] of [0.86, 0.58, 0.3].entries()) m.box(x, z, step * wide, depth, y + (i * high) / 3, y + ((i + 1) * high) / 3, color, angle);
    return;
  }
  // Vysoké kraje a mezi nimi dva čtvrtoblouky proti sobě, které klesají do zářezu uprostřed.
  const a = step * 0.42;
  const notch = high * 0.3;
  const [co, si] = [Math.cos(angle), Math.sin(angle)];
  const half = depth / 2;
  const at = (u: number, h: number, v: number): V3 => [x + u * co - v * si, y + h, z + u * si + v * co];
  const n = 5;
  const horn = Array.from({ length: n + 1 }, (_, i): [number, number] => { const t = ((1 - i / n) * Math.PI) / 2; return [a - a * Math.cos(t), notch + (high - notch) * Math.sin(t)]; });
  const top = [...horn, ...horn.slice(0, -1).reverse().map(([u, h]): [number, number] => [-u, h])];
  const edge = [[a, 0] as [number, number], ...top, [-a, 0] as [number, number]];
  for (let i = 0; i + 1 < edge.length; i++) {
    const [[u, h], [q, k]] = [edge[i]!, edge[i + 1]!];
    m.quad(at(u, h, half), at(u, h, -half), at(q, k, -half), at(q, k, half), color);
    if (u === q) continue;
    m.quad(at(u, 0, half), at(u, h, half), at(q, k, half), at(q, 0, half), color);
    m.quad(at(q, 0, -half), at(q, k, -half), at(u, h, -half), at(u, 0, -half), color);
  }
}

/** Dřevěný poklop, kterým se vylézá na plošinu věže. */
export function hatch(m: MeshBuilder, x: number, z: number, y: number, size: number, angle = 0): void {
  m.mark('poklop');
  const [co, si] = [Math.cos(angle), Math.sin(angle)];
  const at = (u: number, v: number): [number, number] => [x + u * co - v * si, z + u * si + v * co];
  m.box(x, z, size, size, y - 0.01, y + 0.018, FRAME, angle);
  const n = 4;
  const wide = size * 0.86;
  for (let i = 0; i < n; i++) { const [a, b] = at(((i + 0.5) / n - 0.5) * wide, 0); m.box(a, b, wide / n - 0.006, wide, y + 0.018, y + 0.034, PLANK.clone().multiplyScalar(i % 2 ? 1.08 : 0.94), angle); }
  for (const v of [-0.28, 0.28]) { const [a, b] = at(0, v * size); m.box(a, b, wide * 0.94, size * 0.09, y + 0.034, y + 0.042, IRON, angle); }
  const [a, b] = at(wide * 0.3, 0);
  m.box(a, b, size * 0.07, size * 0.2, y + 0.034, y + 0.05, IRON, angle);
}
