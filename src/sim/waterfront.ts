import { openShore, waterStyle } from './crafts';
import { houseStyle, isMasonry, isShed, seedOf, spotSeed, unitBase } from './houses';
import type { World } from './world';
import { hash } from './hash';

/**
 * Průčelí městského domu nad vodou: kde vede arkáda na pilířích, kde visí arkýř, balkon a jeřáb na náklad.
 * Severské domy z cihel nic z toho nemají, jen jeřáb a štíty s kladkou (viz northGable v houseRoof.ts).
 * Nic se neukládá, rozhoduje číslo domu; voda se pozná podle uloženého mola, aby se dům s hladinou neměnil.
 */
export interface Front {
  /** Kolik podlaží arkády stojí před zdí, 0 = žádná. */
  arcade: number;
  /** Podlaží, ze kterého se jeřábem tahá náklad, nebo −1. */
  crane: number;
  /** Podlaží, na kterém začíná arkýř, nebo −1; sahá nejvýš přes dvě. */
  oriel: number;
  balcony(k: number): boolean;
}
/** Od kolika čtverců je dům dost velký na arkádu nad vodou. */
const LARGE = 4;

export const frontKey = (x: number, y: number, d: number): string => `${x},${y},${d}`;
export function waterfront(w: World, tiles: [number, number][]): Map<string, Front> {
  const out = new Map<string, Front>();
  const [x0, y0] = tiles[0]!;
  const first = w.structureAt(x0, y0)!;
  if (first.ruined || houseStyle(w, first).rank !== 'town' || isShed(w, x0, y0) || w.viaductAt(x0, y0)) return out;
  const unit = seedOf(first.house!);
  const base = unitBase(w, x0, y0);
  const floors = (x: number, y: number): string[] => w.structureAt(x, y)!.house!.floors;
  const quay = (x: number, y: number, d: number): boolean => w.structureAt(x, y)!.house!.shore?.some((e) => e.d === d && e.kind === 'molo') ?? false;
  const north = waterStyle(w, tiles) === 'sever';
  const cranes: { key: string; k: number; best: number }[] = [];
  for (let d = 0; d < 4; d++) {
    const [along, across] = d % 2 === 0 ? [1, 0] : [0, 1];
    const wall = tiles.filter(([x, y]) => openShore(w, x, y, d, base)).sort((a, b) => a[across]! - b[across]! || a[along]! - b[along]!);
    for (let i = 0; i < wall.length;) {
      let j = i + 1;
      while (j < wall.length && wall[j]![across] === wall[i]![across] && wall[j]![along] === wall[j - 1]![along]! + 1) j++;
      const run = wall.slice(i, j);
      i = j;
      if (!run.some(([x, y]) => quay(x, y, d))) continue;
      const large = tiles.length >= LARGE && run.length >= 2 && run.every(([x, y]) => isMasonry(w.rules.houses.materials[floors(x, y)[0]!]!));
      // Rozhoduje celý dům, aby arkáda na nároží nekončila, když voda pokračuje za roh.
      const arcade = north || !large || hash(unit, 101) >= 0.5 ? 0 : run.every(([x, y]) => floors(x, y).length >= 3) && hash(unit, 102) < 0.4 ? 2 : 1;
      let hung = false;
      for (const [x, y] of run) {
        const n = floors(x, y).length;
        const gate = quay(x, y, d);
        const from = Math.max(1, arcade);
        const oriel: number = !north && !gate && !hung && n > from && hash(unit, ...spotSeed(w, x, y, d), 104) < 0.4 ? from : -1;
        hung = oriel >= 0;
        const key = frontKey(x, y, d);
        // Jeřáb patří nad molo; v nízkém domě je tam sál, tak visí vedle.
        if (n > Math.max(gate ? 2 : 1, arcade)) cranes.push({ key, k: n - 1, best: (gate ? 1 : 0) + hash(unit, ...spotSeed(w, x, y).slice(0, 2), 106) });
        out.set(key, { arcade, crane: -1, oriel, balcony: (k) => !north && k >= Math.max(gate || n > 2 ? 2 : 1, arcade) && k < n && !(oriel >= 0 && k <= oriel + 1) && hash(unit, x, y, d, k, 105) < 0.4 });
      }
    }
  }
  if (cranes.length > 0 && hash(unit, 103) < (north ? 0.3 : 0.55)) {
    const c = cranes.reduce((a, b) => (b.best > a.best ? b : a));
    const front = out.get(c.key)!;
    front.crane = c.k;
    if (front.oriel >= 0 && front.oriel + 1 >= c.k) front.oriel = -1;
  }
  return out;
}
