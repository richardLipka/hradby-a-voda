import { DX, SEA_LEVEL } from './constants';
import { moundLift } from './shaping';
import type { Water } from './water';

/** Napouštění a vypouštění jezer. Počítá jen s buňkami vody, takže platí na klasické mapě i na křivé síti. */
export interface Basin {
  readonly water: Water;
  /** Patří buňka vody do mapy? Mimo ni a v moři voda odteče. */
  inside(i: number): boolean;
  /** Okraj mapy vodu drží, takže zvolená hladina smí být i nad ním. */
  readonly holds: boolean;
}
/** Napuštěná kotlina: hladina v metrech, objem a buňky vody pod ní. */
export interface Pool { level: number; volume: number; cells: number[]; /** Přání bylo vyšší, než co břeh udrží. */ lowered: boolean }

/** Nejvyšší hladina, kterou kotlina kolem buňky udrží, než voda přeteče pryč z mapy. */
export function rimOf({ water: { bed, sea, nx, n }, inside }: Basin, start: number): number {
  const heap = new Heap();
  const seen = new Uint8Array(n);
  heap.push(bed[start]!, start);
  seen[start] = 1;
  let level = -Infinity;
  for (;;) {
    const next = heap.pop();
    if (!next) return level;
    const [z, i] = next;
    level = Math.max(level, z);
    for (const j of [i - 1, i + 1, i - nx, i + nx]) {
      // Moře je níž než každá hráz; kde okraj vodu drží, bere se jako přepad vršek jeho nejnižšího místa.
      if (j < 0 || j >= n || sea[j] || !inside(j)) return Math.max(level, SEA_LEVEL);
      if (!seen[j]) { seen[j] = 1; heap.push(bed[j]!, j); }
    }
  }
}

/** Co by se zalilo z místa start; wish null = po okraj. Vrátí důvod, když tu voda stát nemůže. */
export function poolAt(b: Basin, start: number, wish: number | null): Pool | string {
  const { water } = b;
  if (water.sea[start]) return 'Tohle místo zalévá moře.';
  const rim = rimOf(b, start);
  const floor = water.bed[start]!;
  const top = b.holds && wish !== null ? Infinity : rim - 0.02;
  const level = Math.min(wish ?? Infinity, top);
  if (top < floor + 0.05) return rim <= SEA_LEVEL ? 'Tohle místo zalévá moře.' : 'Tady voda nemá kde stát. Vyhlub nejdřív prohlubeň, nebo zvol „Vyhloubit a naplnit“.';
  if (level < floor + 0.02) return 'Zvolená hladina je pod zemí. Zvyš ji, nebo klikni na níž položené místo.';
  const seen = new Uint8Array(water.n);
  const cells = [start];
  seen[start] = 1;
  let volume = 0;
  for (const i of cells) {
    volume += level - water.bed[i]!;
    for (const j of [i - 1, i + 1, i - water.nx, i + water.nx]) if (!seen[j] && b.inside(j) && !water.sea[j] && water.bed[j]! < level) { seen[j] = 1; cells.push(j); }
  }
  return { level, volume: volume * DX * DX, cells, lowered: wish !== null && wish > level + 1e-6 };
}

export function pour(water: Water, { cells, level }: Pick<Pool, 'cells' | 'level'>): void {
  for (const i of cells) { const d = level - water.bed[i]!; water.added += (d - water.depth[i]!) * DX * DX; water.depth[i] = d; }
  calm(water, cells);
}
/** Vypustí souvislou vodu, která sahá do některé z buněk; vrátí objem a odkud zmizela. */
export function drain({ water, inside }: Basin, from: readonly number[]): { volume: number; cells: number[] } {
  const cells = from.filter((i) => water.depth[i]! > 0.004 && !water.sea[i]);
  const seen = new Set(cells);
  for (const i of cells) for (const j of [i - 1, i + 1, i - water.nx, i + water.nx]) if (!seen.has(j) && inside(j) && !water.sea[j] && water.depth[j]! > 0) { seen.add(j); cells.push(j); }
  let sum = 0;
  for (const i of cells) { sum += water.depth[i]!; water.depth[i] = 0; }
  water.drained += sum * DX * DX;
  calm(water, cells);
  return { volume: sum * DX * DX, cells };
}
/** Vodu na místech zastaví, aby si nová hladina nepamatovala starý proud. */
export function calm(water: Water, cells: Iterable<number>): void {
  const { qx, qy, px, py, nx } = water;
  for (const i of cells) for (const [q, p] of [[qx, px], [qy, py]] as const) for (const j of [i, i - (q === qx ? 1 : nx)]) { q[j] = 0; p[j] = 0; }
  water.wakeAll();
}
/** Celá mapa vyschne, moře zůstane. */
export function dryOut(water: Water): void {
  for (let i = 0; i < water.n; i++) if (!water.sea[i]) water.depth[i] = 0;
  for (const a of [water.qx, water.qy, water.px, water.py, water.moisture]) a.fill(0);
  water.wakeAll();
}
/** Bilance vody začne znovu od toho, co na mapě právě je. */
export const resetBalance = (water: Water): void => { Object.assign(water, { initial: water.volume(), added: 0, drained: 0, fromSea: 0, rained: 0, evaporated: 0, percolated: 0 }); };

/** Nové úrovně bodů, když se kolem bodu centre vyhloubí jezero. */
export function pit(levels: ArrayLike<number>, distance: (i: number) => number, centre: number, radius: number, depth: number, fixed: (i: number) => boolean = () => false): Map<number, number> {
  const [out, lift] = [new Map<number, number>(), new Map<number, number>()];
  // Na svahu se dno měří od nejnižšího břehu, jinak by voda vytekla dolů.
  let shore = levels[centre]!;
  for (let i = 0; i < levels.length; i++) {
    const d = distance(i);
    if (d > radius + 1.2 || fixed(i)) continue;
    const l = moundLift({ radius, height: -depth, flat: 0.45, form: 'dome' }, d);
    if (l !== 0) lift.set(i, l); else shore = Math.min(shore, levels[i]!);
  }
  for (const [i, l] of lift) if (Math.round(l) < 0) out.set(i, Math.min(levels[i]!, shore + Math.round(l)));
  return out;
}

/** Vydává čísla od nejnižší výšky. */
export class Heap {
  private readonly z: number[] = [];
  private readonly i: number[] = [];
  push(z: number, i: number): void {
    let k = this.z.length;
    for (; k > 0; ) { const p = (k - 1) >> 1; if (this.z[p]! <= z) break; this.z[k] = this.z[p]!; this.i[k] = this.i[p]!; k = p; }
    this.z[k] = z; this.i[k] = i;
  }
  pop(): [number, number] | null {
    if (this.z.length === 0) return null;
    const out: [number, number] = [this.z[0]!, this.i[0]!];
    const [z, i] = [this.z.pop()!, this.i.pop()!];
    const n = this.z.length;
    if (n > 0) {
      let k = 0;
      for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && this.z[c + 1]! < this.z[c]!) c++; if (this.z[c]! >= z) break; this.z[k] = this.z[c]!; this.i[k] = this.i[c]!; k = c; }
      this.z[k] = z; this.i[k] = i;
    }
    return out;
  }
}
