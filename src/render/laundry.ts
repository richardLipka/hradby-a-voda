import * as THREE from 'three';
import { houseHeight, houseStyle, isGone, SIDES, unitBase } from '../sim/houses';
import type { World } from '../sim/world';
import { CLOTH, FRAME } from './houseParts';
import { hash, type MeshBuilder, type V3 } from './meshBuilder';

const ROPE = new THREE.Color('#6b5a45');
const LINEN = [FRAME, new THREE.Color('#f0ece0'), new THREE.Color('#9db4c4'), ...CLOTH];

export interface Rope { /** 0 = od západu na východ, 1 = od severu na jih. */ dir: 0 | 1; h: number; seed: number }
/** Visí nad volným čtvercem prádlo? Jen mezi dvěma stejně vysokými patrovými domy, kde to zástavba dovoluje, a jen někde. */
export function laundryAt(w: World, x: number, y: number): Rope | null {
  if (!w.isLand(x, y) || w.structureAt(x, y) || w.viaductAt(x, y)) return null;
  for (const dir of [0, 1] as const) {
    const [dx, dy] = SIDES[dir]!;
    if (!w.isLand(x - dx, y - dy) || !w.isLand(x + dx, y + dy)) continue;
    const [a, b] = [w.structureAt(x - dx, y - dy), w.structureAt(x + dx, y + dy)];
    if (a?.type !== 'house' || b?.type !== 'house' || a.ruined || b.ruined || a.house!.floors.length < 2) continue;
    const chance = Math.min(houseStyle(w, a).laundry, houseStyle(w, b).laundry);
    if (hash(x, y, dir, 97) >= chance || isGone(a.house, 'pradlo', dir) || isGone(b.house, 'pradlo', dir + 2)) continue;
    const [ha, hb] = [unitBase(w, x - dx, y - dy) + houseHeight(w, a), unitBase(w, x + dx, y + dy) + houseHeight(w, b)];
    if (Math.abs(ha - hb) > 0.01) continue;
    return { dir, h: ha - houseStyle(w, a).floorHeight * 0.42, seed: x * 97 + y };
  }
  return null;
}

/** Provaz mezi okny a na něm prádlo. */
export function laundryModel(m: MeshBuilder, x: number, y: number, rope: Rope): void {
  const [a, b] = [-0.19, 1.19];
  const at = (t: number, drop = 0, side = 0): V3 => {
    const u = a + (b - a) * t;
    const h = rope.h - 0.36 * t * (1 - t) - drop;
    return rope.dir === 0 ? [x + u, h, y + 0.5 + side] : [x + 0.5 + side, h, y + u];
  };
  for (let i = 0; i < 8; i++) m.branch(at(i / 8), at((i + 1) / 8), 0.006, 0.006, ROPE, 3);
  let t = 0.2;
  for (let i = 0; t < 0.76; i++) {
    const wide = 0.07 + 0.06 * hash(rope.seed, i, 1);
    const drop = 0.12 + 0.13 * hash(rope.seed, i, 2);
    const c = LINEN[Math.floor(hash(rope.seed, i, 3) * LINEN.length)]!;
    const side = 0.03 * (hash(rope.seed, i, 4) - 0.5);
    const [p, q, r, s] = [at(t, drop, side), at(t + wide, drop, side), at(t + wide), at(t)];
    m.quad(p, q, r, s, c);
    m.quad(q, p, s, r, c.clone().multiplyScalar(0.85));
    t += wide + 0.03;
  }
}
