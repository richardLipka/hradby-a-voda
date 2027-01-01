import { itemRule } from './clutter';
import { DIRS } from './constants';
import { SIDES } from './houses';
import { crossing, INNER_MID, innerToward } from './innerWalk';
import { BATTLEMENT, hasWalk, links, walkHeight, walkReach } from './walls';
import type { World } from './world';

/**
 * Schodiště ze země na ochoz: vede podél hradby na straně d a nahoře končí podestou u zábradlí.
 * Je to věc na hradbě (viz clutter.ts), tady je jeho tvar, podle kterého se kreslí i chodí.
 */
export interface Climb {
  d: number;
  /** Na kterou stranu podél zdi se stoupá: 1 nebo −1 ve směru along. */
  up: 1 | -1;
  along: [number, number];
  /** Vzdálenost vnitřního okraje od osy zdi. */
  face: number;
  top: number;
  foot: number;
}
export const CLIMB_WIDE = 0.24;
/** Kde na délku čtverce začíná podesta (0 je střed). */
export const LANDING = 0.16;
/** Nejvyšší hradba, na kterou jedno rameno dosáhne. */
const HIGHEST = 1.9;

/** Schodiště na straně d (0–3) čtverce, nebo null. Ptá se hledání cesty, proto nejdřív to nejlevnější. */
export function climbKind(w: World, x: number, y: number, d: number): string | null {
  if (w.clutter.size === 0) return null;
  const kind = w.clutter.get(w.tile(x, y) * 8 + d);
  return kind !== undefined && itemRule(w, kind)?.climb && !itemRule(w, kind)?.roof ? kind : null;
}

/** Tvar schodiště, které na straně d stojí nebo by tam stálo. */
export function climbOf(w: World, x: number, y: number, d: number): Climb {
  const [ox, oy] = SIDES[d]!;
  const along: [number, number] = [-oy, ox];
  // Podesta musí být tam, kde ochoz pokračuje.
  const up = links(w, x, y)[(d * 2 + 2) % 8] ? 1 : -1;
  const face = walkReach(w, x, y, d * 2);
  const o = face + CLIMB_WIDE / 2;
  const foot = w.ground(x + 0.5 + ox * o - along[0] * up * 0.48, y + 0.5 + oy * o - along[1] * up * 0.48);
  return { d, up, along, face, top: walkHeight(w, x, y), foot };
}

/** Proč na stranu d schodiště nepatří, nebo null. */
export function climbProblem(w: World, x: number, y: number, d: number): string | null {
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (s?.type !== 'wall' || s.ruined) return 'Schodiště patří k hradbě.';
  if (s.high === BATTLEMENT) return 'Cimbuří leží u země, schodiště k němu není potřeba.';
  if (!hasWalk(s)) return 'Tenká zeď nemá ochoz, kam by schodiště vedlo. Můžeš jí přidat dřevěný ochoz.';
  if (crossing(w, x, y)) return 'Na křížení ochozů pro schodiště není místo, zkus vedlejší díl.';
  if (s.inner !== undefined && !innerToward(w, x, y, d * 2)) return 'Ochoz je za zdí z druhé strany, schodiště patří tam.';
  if (w.viaductAt(x, y)) return 'Na mostě pro schodiště není místo.';
  const on = links(w, x, y);
  const at = (k: number): boolean => on[(d * 2 + k + 8) % 8]!;
  if (at(0) || at(1) || at(-1)) return 'Tudy hradba pokračuje, zkus druhou stranu.';
  if (!at(2) && !at(-2)) return 'Schodiště potřebuje rovný kus hradby, u šikmé ani samotné není kudy vystoupit.';
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  if (!w.isLand(i, j) || w.structureAt(i, j) || w.viaductAt(i, j)) return 'Před hradbou není volno, ke schodišti by se nedalo dojít.';
  const c = climbOf(w, x, y, d);
  if (c.top - c.foot < 0.2) return 'Ochoz je tu skoro u země.';
  return c.top - c.foot > HIGHEST ? 'Ochoz je tu nad zemí moc vysoko, tak dlouhé schodiště se nevejde. Zkus druhou stranu.' : null;
}

/** Kde na schodišti je ten, kdo zrovna přechází mezi středem hradby a hranou čtverce. Null, když žádným neprochází. */
export function climbSpot(w: World, px: number, py: number): { x: number; y: number; h: number } | null {
  if (w.clutter.size === 0) return null;
  const [x, y] = [Math.floor(px), Math.floor(py)];
  if (!w.isLand(x, y) || w.structureAt(x, y)?.type !== 'wall') return null;
  const [fx, fy] = [px - x - 0.5, py - y - 0.5];
  for (let d = 0; d < 4; d++) {
    const [ox, oy] = SIDES[d]!;
    const out = fx * ox + fy * oy;
    if (out < 0.01 || Math.abs(fx * oy - fy * ox) > 0.1 || !climbKind(w, x, y, d)) continue;
    // Po ochozu za zdí se chodí mimo osu, přechod začíná až tam.
    const start = w.structureAt(x, y)!.inner === undefined ? 0 : INNER_MID;
    if (out < start + 0.01) continue;
    const c = climbOf(w, x, y, d);
    const o = c.face + CLIMB_WIDE / 2;
    // Ze středu na podestu, po schodech dolů a od paty k sousednímu čtverci.
    const path: [number, number, number][] = [[0, start, c.top], [0.3, o, c.top], [LANDING, o, c.top], [-0.48, o, c.foot], [0, 0.5, w.ground(x + 0.5 + ox * 0.499, y + 0.5 + oy * 0.499)]];
    const lens = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i]![0], q[1] - path[i]![1], q[2] - path[i]![2]));
    let left = Math.min(1, (out - start) / (0.5 - start)) * lens.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < lens.length - 1 && left > lens[i]!) left -= lens[i++]!;
    const t = Math.min(1, left / lens[i]!);
    const [a, b, h] = [0, 1, 2].map((k) => path[i]![k]! + (path[i + 1]![k]! - path[i]![k]!) * t) as [number, number, number];
    return { x: x + 0.5 + ox * b + c.along[0] * c.up * a, y: y + 0.5 + oy * b + c.along[1] * c.up * a, h };
  }
  return null;
}
/** Dá se po schodišti ze čtverce hradby ve směru d (0–7) sejít? */
export const climbsAt = (w: World, x: number, y: number, d: number): boolean => d % 2 === 0 && climbKind(w, x, y, d / 2) !== null && DIRS[d] !== undefined && hasWalk(w.structureAt(x, y));
/** Stojí někdo na schodišti, nebo těsně pod jeho prvním schodem? */
export function onClimb(w: World, px: number, py: number): boolean {
  if (w.clutter.size === 0) return false;
  for (let y = Math.floor(py - 0.2); y <= Math.floor(py + 0.2); y++) for (let x = Math.floor(px - 0.2); x <= Math.floor(px + 0.2); x++) {
    if (!w.isLand(x, y) || w.structureAt(x, y)?.type !== 'wall') continue;
    for (let d = 0; d < 4; d++) {
      if (!climbKind(w, x, y, d)) continue;
      const c = climbOf(w, x, y, d);
      const [fx, fy] = [px - x - 0.5, py - y - 0.5];
      const out = fx * SIDES[d]![0] + fy * SIDES[d]![1] - c.face;
      const u = (fx * c.along[0] + fy * c.along[1]) * c.up;
      if (out > 0 && out < CLIMB_WIDE && u > -0.65 && u < 0.5) return true;
    }
  }
  return false;
}
