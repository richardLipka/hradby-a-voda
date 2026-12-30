import { itemRule } from './clutter';
import { SUB } from './constants';
import { baseOf, berthTaken, edgeOf, edgeProblem, footOf } from './edges';
import { SIDES } from './houses';
import { isQuay } from './quays';
import { isWooden, roadAt } from './roads';
import type { World } from './world';

/**
 * Schodiště vyříznuté do nábřeží: podél hrany (along), kolmo dovnitř (in), nebo přes celou mezeru mezi dvěma nábřežími (gap).
 * Je to skutečný zářez v dlažbě, dá se po něm sejít a voda do něj zateče.
 */
export type StairCut = 'along' | 'in' | 'gap';
export interface Stair { cut: StairCut; /** Strana, kterou schodiště vede k vodě. */ d: number; top: number; foot: number; /** Schody podél hrany klesají na druhou stranu. */ flip: boolean }
/** Poloviční šířka podél hrany a délka od hrany dovnitř; násobky vodní buňky, aby voda a kresba seděly na sebe. */
export const CUT_SIZE: Record<StairCut, { half: number; deep: number }> = { along: { half: 0.5, deep: 2 / SUB }, in: { half: 1.5 / SUB, deep: 4 / SUB }, gap: { half: 0.5, deep: 1 } };
/** Nejširší mezera, kterou schodiště zaplní. */
export const GAP_MAX = 3;
const WET = 0.05;
export const stepCount = (drop: number): number => Math.max(1, Math.round(drop / 0.085));

/** Výška schodu v bodě čtverce (0–1), nebo null, když tam výřez není. */
export function stairHeight(s: Stair, fx: number, fy: number): number | null {
  const [ox, oy] = SIDES[s.d]!;
  const { half, deep } = CUT_SIZE[s.cut];
  const across = (fx - 0.5) * -oy + (fy - 0.5) * ox;
  const inward = 0.5 - (fx - 0.5) * ox - (fy - 0.5) * oy;
  if (Math.abs(across) > half + 1e-9 || inward > deep + 1e-9) return null;
  const t = s.cut === 'along' ? (s.flip ? -across : across) + 0.5 : 1 - inward / deep;
  const n = stepCount(s.top - s.foot);
  return s.top - ((s.top - s.foot) * Math.min(n, Math.floor(Math.max(0, t) * n) + 1)) / n;
}
/** Obdélník výřezu ve čtverci: x0, y0, x1, y1. */
export function cutRect(s: Stair): [number, number, number, number] {
  const [ox, oy] = SIDES[s.d]!;
  const { half, deep } = CUT_SIZE[s.cut];
  const span = (o: number): [number, number] => (o === 0 ? [0.5 - half, 0.5 + half] : o > 0 ? [1 - deep, 1] : [0, deep]);
  const [[x0, x1], [y0, y1]] = [span(ox), span(oy)];
  return [x0, y0, x1, y1];
}

/** Místo, na kterém ve čtverci stojí vyříznuté schodiště, nebo −1. */
export function stairSlot(w: World, t: number): number {
  for (let s = 0; s < 4; s++) { const k = w.clutter.get(t * 8 + s); if (k && itemRule(w, k)?.cut) return s; }
  return -1;
}

const free = (w: World, x: number, y: number): boolean => w.isLand(x, y) && !w.structureAt(x, y) && !w.viaductAt(x, y);
export interface Gap { d: number; tiles: [number, number][]; top: number; wood: boolean }
/** Mezera v nábřeží, do které čtverec patří: po stranách nábřeží, za zády suchá zem nebo dlažba, vpředu voda. placed = schodiště už stojí, voda smí opadnout. */
export function gapOf(w: World, x: number, y: number, placed = false, only?: number): Gap | null {
  const hole = (i: number, j: number): boolean => { if (!free(w, i, j) || isQuay(w, i, j)) return false; const t = w.tile(i, j); return w.rocks[t] === 0 && w.trees[t]!.length === 0 && !w.fields[t] && !w.sources.some((s) => s.x === i && s.y === j); };
  if (!hole(x, y)) return null;
  for (let d = 0; d < 4; d++) {
    if (only !== undefined && only < 4 && d !== only) continue;
    const [ox, oy] = SIDES[d]!;
    const [ax, ay] = [-oy, ox];
    /** Čtverec mezery: ven otevřený, dovnitř zem. */
    const fits = (i: number, j: number): boolean => hole(i, j) && free(w, i + ox, j + oy) && !isQuay(w, i + ox, j + oy) && free(w, i - ox, j - oy)
      && (placed || (w.depthAt(i + 0.5 + ox * 0.6, j + 0.5 + oy * 0.6) > WET && w.depthAt(i + 0.5 - ox * 0.7, j + 0.5 - oy * 0.7) < WET));
    if (!fits(x, y)) continue;
    let [lo, hi] = [0, 0];
    while (hi - lo < GAP_MAX && fits(x + ax * (lo - 1), y + ay * (lo - 1))) lo--;
    while (hi - lo < GAP_MAX && fits(x + ax * (hi + 1), y + ay * (hi + 1))) hi++;
    const sides = [lo - 1, hi + 1].map((k): [number, number] => [x + ax * k, y + ay * k]);
    if (hi - lo + 1 > GAP_MAX || !sides.every(([i, j]) => free(w, i, j) && isQuay(w, i, j))) continue;
    const tiles = Array.from({ length: hi - lo + 1 }, (_, k): [number, number] => [x + ax * (lo + k), y + ay * (lo + k)]);
    const top = Math.max(...tiles.flatMap(([i, j]) => [-0.45, 0, 0.45].map((u) => w.bareGround(i + 0.5 - ox * 0.501 + ax * u, j + 0.5 - oy * 0.501 + ay * u))));
    // Svah za mezerou smí být nad dlažbou jen o kousek, jinak by schody končily ve stěně.
    if (top > Math.max(...sides.map(([i, j]) => w.corners(i, j)[0])) + 0.3) continue;
    return { d, tiles, top, wood: sides.every(([i, j]) => isWooden(roadAt(w, i, j))) };
  }
  return null;
}
/** Jak hluboko schody do mezery povedou: kousek pod hladinu, nebo na dno. */
function gapFoot(w: World, x: number, y: number, d: number): number {
  const [px, py] = [x + 0.5 + SIDES[d]![0] * 0.6, y + 0.5 + SIDES[d]![1] * 0.6];
  const [bed, deep] = [w.bareGround(px, py), w.depthAt(px, py)];
  return deep > WET ? Math.max(bed, bed + deep - 0.24) : bed;
}

/** Tvar schodiště na čtverci, nebo null, když pro něj místo není. Pata se jednou určí podle hladiny a pak se už nemění. */
export function stairOf(w: World, kind: string, x: number, y: number, slot: number): Stair | null {
  const rule = itemRule(w, kind);
  if (!rule?.cut || slot > 3) return null;
  const kept = w.stairFeet.get(w.tile(x, y));
  const [ox, oy] = SIDES[slot]!;
  const bed = w.isLand(x + ox, y + oy) ? w.bareGround(x + 0.5 + ox * 0.6, y + 0.5 + oy * 0.6) : -Infinity;
  const shape = (top: number, foot: number, flip: boolean): Stair | null => { const low = Math.round(Math.max(bed, foot) * 100) / 100; return top - low < 0.12 || top - low > rule.edge! + 0.01 ? null : { cut: rule.cut!, d: slot, top, foot: low, flip }; };
  if (rule.cut === 'gap') {
    const gap = gapOf(w, x, y, kept !== undefined, slot);
    return gap && shape(gap.top, kept ?? Math.min(...gap.tiles.map(([i, j]) => gapFoot(w, i, j, slot))), false);
  }
  const e = edgeOf(w, x, y, slot);
  if (!e || e.pier || !isQuay(w, x, y)) return null;
  const level = (k: number): boolean => { const [i, j] = [x - oy * k, y + ox * k]; return w.isLand(i, j) && isQuay(w, i, j) && w.corners(i, j)[0] === e.deck; };
  return shape(e.deck, kept ?? footOf(w, e), rule.cut === 'along' && !level(-1) && level(1));
}

export function stairProblem(w: World, kind: string, x: number, y: number, slot: number): string | null {
  const { cut, edge } = itemRule(w, kind)!;
  const t = w.tile(x, y);
  for (let s = 0; s < 8; s++) if (s !== slot && w.clutter.has(t * 8 + s)) return 'Vyříznuté schodiště potřebuje čtverec bez dalších věcí.';
  if (cut === 'gap') {
    const gap = gapOf(w, x, y, false, slot);
    if (!gap) return `Tohle schodiště patří do mezery mezi dvěma nábřežími u vody, široké nejvýš ${GAP_MAX} čtverce.`;
    if (gap.top - gapFoot(w, x, y, slot) > edge!) return 'Mezera je na schodiště moc hluboká.';
    return stairOf(w, kind, x, y, slot) ? null : 'Tady není kam klesat, voda je skoro v úrovni dlažby.';
  }
  const e = edgeOf(w, x, y, slot);
  if (!e || e.pier || !isQuay(w, x, y)) return 'Zapustit schodiště jde jen do rovné hrany nábřeží nad vodou.';
  if (w.fences.has(w.tile(x + Math.min(0, SIDES[slot]![0]), y + Math.min(0, SIDES[slot]![1])) * 2 + (slot % 2))) return 'Na hraně stojí plot.';
  return edgeProblem(w, kind, x, y, slot) ?? (berthTaken(w, e) ? 'Před hranou je uvázaná loď nebo jiné schodiště.' : null);
}

/** Do mezery v nábřeží patří schodiště, které ji zaplní celou, ať hráč vybral kterékoli schody. Míří se na mezeru, na hranu do ní, nebo na vodu před ní. */
export function fillGap(w: World, kind: string, x: number, y: number, slot: number): { kind: string; slot: number; tiles: number[] } | null {
  const rule = itemRule(w, kind);
  const fills = rule?.cut === 'gap' ? kind : rule?.fills;
  if (!fills || !w.isLand(x, y)) return null;
  const e = isQuay(w, x, y) ? edgeOf(w, x, y, slot) : null;
  let gap = e ? (w.isLand(e.berth.x, e.berth.y) ? gapOf(w, e.berth.x, e.berth.y) : null) : gapOf(w, x, y);
  // Stačí ukázat i na vodu těsně před mezerou.
  if (!e && !gap && !isQuay(w, x, y)) for (let d = 0; d < 4 && !gap; d++) { const [i, j] = [x - SIDES[d]![0], y - SIDES[d]![1]]; if (w.isLand(i, j)) gap = gapOf(w, i, j, false, d); }
  if (!gap || gap.tiles.some(([i, j]) => stairProblem(w, fills, i, j, gap.d) !== null || (itemRule(w, fills)!.stone && baseOf(w, i, j) === 'wood'))) return null;
  return { kind: fills, slot: gap.d, tiles: gap.tiles.map(([i, j]) => w.tile(i, j)) };
}
