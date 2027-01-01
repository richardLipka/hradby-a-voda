import { CENTER, clutterProblem, slotKey } from './clutter';
import { edgeAbove, edgeOf } from './edges';
import { SIDES } from './houses';
import { rampartSide } from './ramparts';
import { roofClimbProblem } from './roofClimbs';
import type { World } from './world';

/** Kam na čtverci patří věc, na kterou hráč ukázal. Společné rovné i křivé mapě. */

/** Strana čtverce v pořadí SIDES, ke které je bod nejblíž. */
export function sideAt(px: number, pz: number): number {
  const [u, v] = [px - Math.floor(px) - 0.5, pz - Math.floor(pz) - 0.5];
  return Math.abs(u) > Math.abs(v) ? (u > 0 ? 0 : 2) : v > 0 ? 1 : 3;
}
/** Totéž u hrany nábřeží: na šikmém je jen jedna strana, na dlažbě u hrany a na vodě pod ní. */
export function edgeSide(w: World, px: number, pz: number, water: boolean): number {
  const [x, y] = [Math.floor(px), Math.floor(pz)];
  const bevel = w.isLand(x, y) ? w.bevels[w.tile(x, y)]! : 0;
  if (bevel && edgeOf(w, x, y, bevel - 1)) return water ? (bevel + 1) % 4 : bevel - 1;
  return sideAt(px, pz);
}
/** Čtverec a místo na něm; turn = natočení věci uprostřed. */
export function itemSpot(w: World, kind: string, turn: number, px: number, pz: number): { x: number; y: number; slot: number } {
  const rule = w.rules.clutter.items[kind]!;
  const [x, y] = [Math.floor(px), Math.floor(pz)];
  if (rule.roof && w.isLand(x, y)) {
    // Ke schodišti stačí ukázat i na zeď nebo okraj vyšší střechy.
    const [u, v] = [px - x - 0.5, pz - y - 0.5];
    const order = [0, 1, 2, 3].sort((a, b) => SIDES[b]![0] * u + SIDES[b]![1] * v - SIDES[a]![0] * u - SIDES[a]![1] * v);
    const own = order.find((d) => roofClimbProblem(w, x, y, d) === null);
    if (own !== undefined) return { x, y, slot: own };
    for (const d of order) { const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]]; if (w.isLand(i, j) && roofClimbProblem(w, i, j, (d + 2) % 4) === null) return { x: i, y: j, slot: (d + 2) % 4 }; }
    return { x, y, slot: order[0]! };
  }
  const slot = rule.place === 'center' ? CENTER + turn : rule.rampart && w.isLand(x, y) && w.structureAt(x, y) ? rampartSide(w, x, y, px - x - 0.5, pz - y - 0.5, kind) : edgeSide(w, px, pz, rule.water === true);
  // Schodům stačí ukázat i na vodu těsně pod hranou.
  const above = rule.edge !== undefined && w.isLand(x, y) && !edgeOf(w, x, y, slot) ? edgeAbove(w, x, y, slot) : null;
  return above ? { x: above.x, y: above.y, slot: above.slot } : { x, y, slot };
}
/** Otočení věci stejného druhu: odkud a kam se přestaví; to = null, když jiná strana volná není. again = místo, kam přibyla minulým klikem. */
export function turnSpot(w: World, kind: string, x: number, y: number, slot: number, again = -1): { from: number; to: number | null } | null {
  const has = (k: number): boolean => w.clutter.get(slotKey(w, x, y, k)) === kind;
  const from = slot >= CENTER ? [4, 5, 6, 7].find(has) : again >= 0 && again < CENTER && has(again) ? again : has(slot) ? slot : undefined;
  if (from === undefined) return null;
  const first = slot >= CENTER ? CENTER : 0;
  const to = [1, 2, 3].map((k) => first + ((from - first + k) % 4)).find((k) => slot >= CENTER || (!w.clutter.has(slotKey(w, x, y, k)) && clutterProblem(w, kind, x, y, k) === null));
  return { from, to: to ?? null };
}
