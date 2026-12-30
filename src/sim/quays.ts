import { LEVEL_H, MAX_LEVEL, MIN_LEVEL, SUB } from './constants';
import { SIDES } from './houses';
import type { World } from './world';

/**
 * Nábřeží: dlážděný čtverec u vody je rovná plošina a k vodě spadá kolmou kamennou zdí, podobně jako dům u vody.
 * Výška se ukládá, takže nábřeží zůstane, i když hladina klesne nebo se dno pod ním prohloubí.
 */
export const NO_QUAY = -128;
/** auto = jen tam, kde je na čtverci voda; on = i na suchém svahu; off = dlažba sleduje terén. */
export type QuayWish = 'auto' | 'on' | 'off';

export const isQuay = (w: World, x: number, y: number): boolean => w.quays[w.tile(x, y)] !== NO_QUAY;
/** Smí být z cesty na čtverci nábřeží? */
export const canQuay = (w: World, t: number): boolean => { const k = w.roads[t]!; return k > 0 && w.rules.roads[w.roadIds[k - 1]!]!.quay === true; };

/** Nejvyšší hladina na čtverci, nebo null, když je tam sucho. */
function waterOn(w: World, t: number): number | null {
  const [x, y] = [t % w.w, Math.floor(t / w.w)];
  let top: number | null = null;
  for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) {
    const c = (y * SUB + j) * w.water.nx + x * SUB + i;
    if (w.water.depth[c]! > 0.04) top = Math.max(top ?? -Infinity, w.water.surface(c));
  }
  return top;
}

/** Úroveň nábřeží pro čtverce s čerstvou dlažbou. Čtverce, kde nábřeží nemá být, ve výsledku chybí. */
export function quayLevels(w: World, tiles: number[], wish: QuayWish, level: number | null): Map<number, number> {
  const out = new Map<number, number>();
  if (wish === 'off') return out;
  const own = level === null ? null : Math.min(MAX_LEVEL, Math.max(MIN_LEVEL, Math.round(level)));
  const sunk: number[] = [];
  for (const t of tiles) {
    if (!canQuay(w, t)) continue;
    if (w.quays[t] !== NO_QUAY) { out.set(t, own === null ? w.quays[t]! : Math.max(own, ...w.rawLevels(t))); continue; }
    if (w.structures[t]) continue;
    const k = w.rawLevels(t);
    const [low, high] = [Math.min(...k), Math.max(...k)];
    const water = waterOn(w, t);
    if (water === null && wish === 'auto') continue;
    if (own !== null) { out.set(t, Math.max(own, high)); continue; }
    if (water !== null && water > high * LEVEL_H - 0.02) sunk.push(t);
    else if (high > low) out.set(t, high);
  }
  // Čtverec celý pod vodou sám výšku nemá, převezme ji od nábřeží vedle; tak jde dláždit i dál do vody.
  for (let more = true; more;) {
    more = false;
    for (const t of sunk) {
      if (out.has(t)) continue;
      const [x, y] = [t % w.w, Math.floor(t / w.w)];
      const near = SIDES.flatMap(([dx, dy]) => { if (!w.isLand(x + dx, y + dy)) return []; const n = w.tile(x + dx, y + dy); const v = out.get(n) ?? w.quays[n]!; return v === NO_QUAY ? [] : [v]; });
      const water = waterOn(w, t);
      if (near.length === 0 || Math.max(...near) * LEVEL_H < (water ?? -Infinity)) continue;
      out.set(t, Math.max(...near));
      more = true;
    }
  }
  return out;
}

/**
 * Šikmá hrana: volný čtverec, kterého se nábřeží dotýká právě ze dvou sousedních stran a nejde o roh pravoúhlého přístavu,
 * dostane trojúhelník dlažby. Schodovitý břeh i šikmá dlážděná cesta tak mají rovný kraj a mezi čtverci nezbývají díry.
 * Vrací 0, nebo číslo zakrytého rohu + 1 v pořadí SZ, SV, JV, JZ.
 */
export function bevelAt(w: World, x: number, y: number): number {
  if (x < 1 || y < 1 || x > w.w - 2 || y > w.h - 2) return 0;
  const t = w.tile(x, y);
  if (w.stairs.get(t)?.cut === 'gap' || w.quays[t] !== NO_QUAY || w.structures[t] || w.rocks[t]! > 0 || w.viaductAt(x, y)) return 0;
  const at = (dx: number, dy: number): number => { const n = w.tile(x + dx, y + dy); return w.structures[n] ? NO_QUAY : w.quays[n]!; };
  const near = SIDES.map(([dx, dy]) => at(dx, dy));
  const d = near.findIndex((v, i) => v !== NO_QUAY && near[(i + 1) % 4] === v && near[(i + 2) % 4] === NO_QUAY && near[(i + 3) % 4] === NO_QUAY);
  if (d < 0) return 0;
  const [[ax, ay], [bx, by]] = [SIDES[d]!, SIDES[(d + 1) % 4]!];
  const same = (dx: number, dy: number): boolean => w.quays[w.tile(x + dx, y + dy)] === near[d];
  // Pokračuje-li nábřeží rovně na obě strany, je to roh bazénu a zůstane pravoúhlý.
  if (same(ax - bx, ay - by) && same(bx - ax, by - ay)) return 0;
  const c = (d + 2) % 4;
  const k = w.rawLevels(t);
  const under = [k[c]!, k[(c + 1) % 4]!, k[(c + 3) % 4]!];
  return Math.max(...under) <= near[d]! && Math.min(...under) < near[d]! ? c + 1 : 0;
}
/** Leží bod čtverce (0–1) na trojúhelníku, který šikmá hrana odřízla? */
export function onBevel(bevel: number, fx: number, fy: number): boolean {
  if (bevel === 0) return false;
  const [a, b] = [bevel === 1 || bevel === 4 ? fx : 1 - fx, bevel <= 2 ? fy : 1 - fy];
  return a + b < 1 - 1e-6;
}
/** Výška dlažby na trojúhelníku šikmé hrany. */
export function bevelHeight(w: World, x: number, y: number): number {
  const [dx, dy] = SIDES[(w.bevels[w.tile(x, y)]! + 1) % 4]!;
  return w.corners(x + dx, y + dy)[0];
}
/** Kam míří šikmá hrana ven z dlažby. */
export const bevelOut = (bevel: number): [number, number] => { const q = Math.SQRT1_2; return [bevel === 1 || bevel === 4 ? q : -q, bevel <= 2 ? q : -q]; };

/** O kolik je za šikmou hranou níž než na dlažbě. */
export function bevelDrop(w: World, x: number, y: number): number {
  const [nx, ny] = bevelOut(w.bevels[w.tile(x, y)]!);
  const h = bevelHeight(w, x, y);
  return Math.max(0, h - Math.min(...[-0.68, 0, 0.68].map((u) => w.ground(x + 0.5 + nx * 0.01 - ny * u, y + 0.5 + ny * 0.01 + nx * u))));
}

/** O kolik je za hranou d níž než na nábřeží; 0, když tu hrana není. */
export function quayDrop(w: World, x: number, y: number, d: number): number {
  if (!isQuay(w, x, y)) return 0;
  const [dx, dy] = SIDES[d]!;
  const own = w.corners(x, y)[0];
  // Výřez se schody v sousední dlažbě si stěny kreslí sám.
  const beside = w.isLand(x + dx, y + dy) && isQuay(w, x + dx, y + dy);
  const next = beside ? w.corners(x + dx, y + dy)[0] : Math.min(...[0.05, 0.5, 0.95].map((u) => w.ground(x + (dx === 0 ? u : dx > 0 ? 1.001 : -0.001), y + (dy === 0 ? u : dy > 0 ? 1.001 : -0.001))));
  return Math.max(0, own - next);
}

/** Výškový skok mezi dvěma sousedními čtverci. Mimo nábřeží terén navazuje, takže je nulový. */
export function stepBetween(w: World, x: number, y: number, dx: number, dy: number): number {
  // Na čtverec se šikmou hranou se jde až na jeho střed, tedy dolů z dlažby.
  if (w.bevels[w.tile(x, y)] || w.bevels[w.tile(x + dx, y + dy)]) return Math.abs(w.ground(x + 0.5, y + 0.5) - w.ground(x + dx + 0.5, y + dy + 0.5));
  if (!isQuay(w, x, y) && !isQuay(w, x + dx, y + dy)) return 0;
  return Math.abs(w.ground(x + 0.5 + dx * 0.499, y + 0.5 + dy * 0.499) - w.ground(x + 0.5 + dx * 0.501, y + 0.5 + dy * 0.501));
}
