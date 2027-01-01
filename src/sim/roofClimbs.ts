import { type Climb, CLIMB_WIDE, LANDING } from './climbs';
import { itemRule } from './clutter';
import { homeAt } from './homes';
import { SIDES } from './houses';
import type { World } from './world';

/**
 * Schodiště mezi plochými střechami téhož domu: stojí na nižší střeše a vede podél zdi vyšší části na její střechu, tedy o patro výš.
 * Je to věc na čtverci nižší střechy u strany d. Tvar má stejný jako schodiště na hradbu (climbs.ts), jen se měří od středu vyššího čtverce.
 */

/** O kolik se smí střechy lišit: o jedno patro, ať je z kteréhokoli stylu. */
const [LEAST, MOST] = [0.35, 1.05];

const isStair = (w: World, kind: string | undefined): boolean => kind !== undefined && itemRule(w, kind)?.roof === true;
/** Schodiště u strany d čtverce, nebo null. */
export function roofClimbKind(w: World, x: number, y: number, d: number): string | null {
  if (w.clutter.size === 0) return null;
  const kind = w.clutter.get(w.tile(x, y) * 8 + d);
  return isStair(w, kind) ? kind! : null;
}

/** Proč na stranu d schodiště nepatří, nebo null. */
export function roofClimbProblem(w: World, x: number, y: number, d: number): string | null {
  const home = w.isLand(x, y) ? homeAt(w, x, y) : null;
  const low = home?.roof.get(w.tile(x, y));
  if (!home || low === undefined) return 'Schodiště mezi střechami patří na plochou střechu domu, po které se dá chodit.';
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  const high = w.isLand(i, j) ? home.roof.get(w.tile(i, j)) : undefined;
  if (high === undefined) return 'Vedle musí pokračovat stejný dům plochou střechou o patro výš.';
  if (high - low < LEAST) return 'Vedlejší střecha není výš. Klikni na nižší střechu u zdi vyšší části.';
  return high - low > MOST ? 'Vedlejší střecha je o víc než jedno patro výš, tak dlouhé schodiště se nevejde.' : null;
}

/** Tvar schodiště; x, y je nižší čtverec. Platí jen tam, kde roofClimbProblem vrátí null. */
export function roofClimbOf(w: World, x: number, y: number, d: number): Climb {
  const home = homeAt(w, x, y)!;
  const [dx, dy] = SIDES[d]!;
  const [foot, top] = [home.roof.get(w.tile(x, y))!, home.roof.get(w.tile(x + dx, y + dy))!];
  const k = Math.min(home.insets.length - 1, Math.max(0, Math.round((foot - home.base) / home.floor)));
  return { d: (d + 2) % 4, up: 1, along: [dy, -dx], face: 0.5 - home.insets[k]!, top, foot };
}

/** Kde na schodišti je ten, kdo přechází přímkou mezi středy obou čtverců. null, když žádným neprochází. */
export function roofClimbSpot(w: World, px: number, py: number): { x: number; y: number; h: number } | null {
  if (w.clutter.size === 0) return null;
  const [x, y] = [Math.floor(px), Math.floor(py)];
  if (!w.isLand(x, y)) return null;
  for (let d = 0; d < 4; d++) {
    const [ox, oy] = SIDES[d]!;
    // Čtverec pod nohama je ten nižší, nebo ten vyšší.
    for (const [a, b] of [[x, y], [x - ox, y - oy]] as const) {
      if (!w.isLand(a, b) || !roofClimbKind(w, a, b, d) || roofClimbProblem(w, a, b, d) !== null) continue;
      const [fx, fy] = [px - a - 0.5, py - b - 0.5];
      const go = fx * ox + fy * oy;
      if (go < 0.01 || go > 0.99 || Math.abs(fx * oy - fy * ox) > 0.1) continue;
      const c = roofClimbOf(w, a, b, d);
      const o = 1 - c.face - CLIMB_WIDE / 2;
      // Ze středu k patě, nahoru na podestu a mezerou v zábradlí na vyšší střechu.
      const path: [number, number, number][] = [[0, 0, c.foot], [-0.56, o, c.foot], [-0.48, o, c.foot], [LANDING, o, c.top], [0.33, o, c.top], [0.33, 0.72, c.top], [0, 1, c.top]];
      const lens = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i]![0], q[1] - path[i]![1], q[2] - path[i]![2]));
      let left = go * lens.reduce((n, l) => n + l, 0);
      let i = 0;
      while (i < lens.length - 1 && left > lens[i]!) left -= lens[i++]!;
      const t = Math.min(1, left / lens[i]!);
      const [u, v, h] = [0, 1, 2].map((k) => path[i]![k]! + (path[i + 1]![k]! - path[i]![k]!) * t) as [number, number, number];
      return { x: a + 0.5 + ox * v + c.along[0] * u, y: b + 0.5 + oy * v + c.along[1] * u, h };
    }
  }
  return null;
}
