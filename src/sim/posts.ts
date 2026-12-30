import { DIRS } from './constants';
import { armsOn, INNER_MID, innerShift, innerSide } from './innerWalk';
import { hasWalk, isTower } from './walls';
import type { World } from './world';

/** Místo, kde na ochozu stojí jeden člověk; look je směr, kterým se dívá, když je jasný. */
export interface Post { x: number; y: number; look?: [number, number] }

/** Rozestup od středu čtverce podél zdi a napříč. */
const ALONG = 0.22;
const PAIR = [0.18, 0.14] as const;

const unit = (d: number): [number, number] => { const [a, b] = DIRS[(d + 16) % 8]!; const l = Math.hypot(a, b); return [a / l, b / l]; };

/**
 * Místa na ochozu jednoho čtverce: na užším dvě vedle sebe podél zdi, na ochozu pro povoz čtyři, dvě u každého kraje.
 * Na věži jsou dvě na každém jejím čtverci, vedle poklopu. Null = tady se místa nepočítají (země, dům, most).
 */
export function postsAt(w: World, x: number, y: number): Post[] | null {
  const s = w.structureAt(x, y);
  if (!s || s.type === 'house' || s.type === 'bridge' || !hasWalk(s)) return null;
  const at = (dx: number, dy: number, look?: [number, number]): Post => ({ x: x + 0.5 + dx, y: y + 0.5 + dy, ...(look ? { look } : {}) });
  if (isTower(s)) {
    if (s.type !== 'tower' || s.size !== 2) return [at(0.15, -0.08), at(-0.08, 0.15)];
    // Ke středu velké věže, aby nikdo nestál v cimbuří.
    const [cx, cy] = [s.at[0] === 0 ? 1 : -1, s.at[1] === 0 ? 1 : -1];
    return [at(0, cy * 0.3, [-cx, 0]), at(cx * 0.3, 0, [0, -cy])];
  }
  const on = armsOn(w, x, y);
  const arms = on.flatMap((v, d) => (v ? [d] : []));
  if (s.thick === 2) {
    const [ax, ay] = unit(arms[0] ?? 0);
    return [-1, 1].flatMap((side) => [-1, 1].map((k) => at(ax * PAIR[0] * k - ay * PAIR[1] * side, ay * PAIR[0] * k + ax * PAIR[1] * side, [-ay * side || 0, ax * side || 0])));
  }
  const [px, py] = innerShift(w, x, y);
  if (arms.length === 0) {
    const [ax, ay] = unit((s.inner ?? 2) + 2);
    return [-1, 1].map((k) => at(px + ax * 0.12 * k, py + ay * 0.12 * k));
  }
  // Dvě ramena, která svírají největší úhel; na každém jeden člověk.
  const turn = (a: number, b: number): number => Math.min((a - b + 8) % 8, (b - a + 8) % 8);
  let pair: [number, number] = [arms[0]!, arms[0]!];
  for (const a of arms) for (const b of arms) if (a < b && turn(a, b) > turn(...pair)) pair = [a, b];
  const step = (d: number, far: number): Post => {
    const side = innerSide(w, x, y, d, on);
    const [nx, ny] = unit(d + 2 * side);
    const [gx, gy] = [DIRS[d]![0] + (side ? nx * INNER_MID : 0) - px, DIRS[d]![1] + (side ? ny * INNER_MID : 0) - py];
    const l = Math.hypot(gx, gy);
    return at(px + (gx / l) * far, py + (gy / l) * far, side ? [-nx || 0, -ny || 0] : undefined);
  };
  // Na konci hradby stojí oba na straně, kam zeď vede.
  return pair[0] === pair[1] ? [step(pair[0], 0), step(pair[0], 0.32)] : [step(pair[0], ALONG), step(pair[1], ALONG)];
}
