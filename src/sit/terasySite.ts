import { LEVEL_H } from '../sim/constants';
import { Terraces } from '../sim/terraces';
import type { Obec, Osada } from './osada';

/** Terasy a pěšiny na polích celé sítě; null = nikde žádné pole. */
export function terasySite(osada: Osada, o: Obec): Terraces | null {
  const { crops } = osada.rules.clutter;
  return o.pole.size === 0 ? null : new Terraces({
    cells: [...o.pole.keys()].filter((b) => crops[o.pole.get(b)!]).sort((a, b) => a - b),
    crop: (b) => crops[o.pole.get(b)!]!,
    corners: (b) => osada.g.quads[b]!.map((u) => (osada.vysky?.[u] ?? 0) * LEVEL_H),
    next: (b, k) => { const n = osada.prejdi({ b, r: 0 }, k); return n && o.pole.get(n.b) === o.pole.get(b) ? { t: n.b, f: (k + 2 + n.r) % 4 } : null; },
  });
}
