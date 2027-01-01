import { baseOf, berthTaken, edgeAbove, edgeOf, edgeProblem, hangsOver, pierAt } from './edges';
import { SIDES } from './houses';
import { terraced } from './fieldItems';
import { rampartProblem } from './ramparts';
import type { ClutterRule, Land } from './rules';
import { stairProblem, stairSlot } from './stairs';
import type { World } from './world';

/**
 * Drobná zástavba: věci na čtverci, ploty na hranách mezi čtverci a pole. Nestojí v ní nic, co by zastavilo vodu.
 * Věc u strany čtverce stojí zády k ní (místa 0–3 v pořadí SIDES), věc uprostřed má místo 4–7 podle natočení.
 */
export const SLOTS = 8;
export const CENTER = 4;
export const slotKey = (w: World, x: number, y: number, slot: number): number => w.tile(x, y) * SLOTS + slot;

/** Hrana čtverce na straně d; každá má jediné číslo, i když patří dvěma čtvercům. */
export function edgeKey(w: World, x: number, y: number, d: number): number {
  const [i, j] = [x + Math.min(0, SIDES[d]![0]), y + Math.min(0, SIDES[d]![1])];
  return w.tile(i, j) * 2 + (d % 2);
}
/** Čtverec, ke kterému hrana patří, a zda je to jeho východní (0), nebo jižní (1) strana. */
export const edgeAt = (w: World, e: number): { x: number; y: number; d: 0 | 1 } => { const t = e >> 1; return { x: t % w.w, y: Math.floor(t / w.w), d: (e & 1) as 0 | 1 }; };

export const itemRule = (w: World, kind: string): ClutterRule | undefined => w.rules.clutter.items[kind];
export const isWicket = (r: ClutterRule): boolean => r.place === 'edge' && r.gate === undefined;
/** Věc uprostřed čtverce, nebo null. */
export function centerItem(w: World, t: number): string | null {
  for (let s = CENTER; s < SLOTS; s++) { const k = w.clutter.get(t * SLOTS + s); if (k) return k; }
  return null;
}
export const hasClutter = (w: World, t: number): boolean => { for (let s = 0; s < SLOTS; s++) if (w.clutter.has(t * SLOTS + s)) return true; return false; };

/** Smí na čtverci stát drobnosti? */
export function openGround(w: World, x: number, y: number): boolean {
  if (!w.isLand(x, y) || w.structureAt(x, y) || w.viaductAt(x, y)) return false;
  const t = w.tile(x, y);
  return w.rocks[t] === 0 && !w.sources.some((s) => s.x === x && s.y === y) && w.depthAt(x + 0.5, y + 0.5) < 0.03;
}

/** Unese voda na čtverci loď a je nad ní volno? */
export const FLOAT = 0.12;
export function openWater(w: World, x: number, y: number): boolean {
  if (!w.isLand(x, y) || w.structureAt(x, y) || w.viaductAt(x, y)) return false;
  return w.rocks[w.tile(x, y)] === 0 && !w.sources.some((s) => s.x === x && s.y === y) && w.depthAt(x + 0.5, y + 0.5) >= FLOAT;
}

/** Proč sem věc nepatří, nebo null. */
export function clutterProblem(w: World, kind: string, x: number, y: number, slot: number): string | null {
  const rule = itemRule(w, kind);
  if (!rule || rule.place === 'edge') return 'Tohle se staví na hranu čtverce.';
  if (rule.stone && baseOf(w, x, y) === 'wood') return 'Kamenná věc na prkna nepatří, potřebuje kámen nebo pevnou zem.';
  const cut = w.isLand(x, y) ? stairSlot(w, w.tile(x, y)) : -1;
  if (cut >= 0 && cut !== slot) return 'Je tu vyříznuté schodiště, nic dalšího se nevejde.';
  if (rule.cut) return slot > 3 || !w.isLand(x, y) ? 'Sem se tahle věc nevejde.' : stairProblem(w, kind, x, y, slot);
  if (rule.rampart) return slot >= CENTER ? 'Sem se tahle věc nevejde.' : rampartProblem(w, x, y, slot, kind);
  const bevel = w.isLand(x, y) ? w.bevels[w.tile(x, y)]! : 0;
  // Na šikmém kraji je jediné místo na dlažbě a jediné na vodě pod ní.
  const edge = edgeOf(w, x, y, slot);
  if (!rule.water && (edge?.pier || (bevel && edge))) {
    if (edge.pier && !rule.pier) return 'Na molo se tohle nehodí.';
    const why = edgeProblem(w, kind, x, y, slot);
    return why ?? (rule.edge !== undefined && berthTaken(w, edge) ? 'Pod hranou je uvázaná loď.' : null);
  }
  if (!rule.water && pierAt(w, x, y)) return rule.pier ? 'Na molu to patří k volnému kraji nad vodou.' : 'Na molo se tohle nehodí.';
  if (rule.water && !rule.joins && bevel && (slot >= CENTER || !edgeAbove(w, x, y, slot))) return 'U šikmé hrany se vejde jen člunek podél zdi.';
  if (rule.water && !rule.joins && hangsOver(w, x, y, slot >= CENTER ? undefined : slot)) return 'Visí sem schody nebo žebřík.';
  if (rule.water ? !openWater(w, x, y) : !openGround(w, x, y)) return rule.water ? 'Tohle patří na vodu, tady není dost hluboká nebo volná.' : 'Tady není volná suchá zem.';
  const t = w.tile(x, y);
  const crop = w.fields[t] ? w.rules.clutter.crops[w.cropIds[w.fields[t]! - 1]!] : undefined;
  if (crop && (!rule.field || terraced(crop))) return rule.field ? 'Mezi stromky a révou na to není místo.' : 'Do pole tohle nepatří. Hodí se tam strašák, stoh a další věci ze skupiny Na pole.';
  if ((rule.place === 'center') !== slot >= CENTER) return 'Sem se tahle věc nevejde.';
  if (rule.place === 'center' && w.trees[t]!.length > 0) return 'V cestě je strom.';
  if (rule.edge !== undefined) return edgeProblem(w, kind, x, y, slot) ?? (edge && berthTaken(w, edge) ? 'Pod hranou je uvázaná loď.' : null);
  return null;
}
export function fenceProblem(w: World, x: number, y: number, d: number, kind?: string): string | null {
  const [i, j] = [x + SIDES[d]![0], y + SIDES[d]![1]];
  if (!w.isLand(x, y) || !w.isLand(i, j)) return 'Za okraj pevniny plot nevede.';
  if (!openGround(w, x, y) && !openGround(w, i, j)) return 'Plot potřebuje aspoň z jedné strany volnou suchou zem.';
  if (kind !== undefined && itemRule(w, kind)?.stone && baseOf(w, x, y) === 'wood' && baseOf(w, i, j) === 'wood') return 'Kamenná zídka na prkna nepatří.';
  if ([[x, y, d], [i, j, (d + 2) % 4]].some(([a, b, s]) => stairSlot(w, w.tile(a!, b!)) === s)) return 'Plot by zahradil schodiště k vodě.';
  if (w.viaductAt(x, y) || w.viaductAt(i, j)) return 'Pod mostem plot nestojí.';
  return null;
}
/** Na jak prudkém čtverci se ještě seje; ve svahu má každá plodina terasy. */
const TERRACES = 1.6;
/** Je to trvalá výsadba v řádcích (viz terraced)? */
export const onTerraces = (w: World, crop: string | null | undefined): boolean => { const r = w.rules.clutter.crops[crop ?? '']; return r !== undefined && terraced(r); };
export function fieldProblem(w: World, x: number, y: number): string | null {
  if (!openGround(w, x, y)) return 'Pole potřebuje volnou suchou zem.';
  const t = w.tile(x, y);
  if (w.roads[t]) return 'Na cestě se neseje.';
  if (w.trees[t]!.length > 0) return 'Na poli nesmí být stromy.';
  for (let s = 0; s < SLOTS; s++) { const kind = w.clutter.get(t * SLOTS + s); if (kind && !itemRule(w, kind)?.field) return 'Na čtverci už něco stojí.'; }
  const k = w.corners(x, y);
  const drop = Math.max(...k) - Math.min(...k);
  return drop > TERRACES ? 'Na tak prudký svah se nevejde ani terasa.' : null;
}

/** Evropa, nebo poušť? Rozhodne nejbližší dům, jinak písek pod nohama. */
export function landAt(w: World, x: number, y: number, reach = 6): Land {
  for (let r = 0; r <= reach; r++) for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) {
    if (Math.max(Math.abs(i - x), Math.abs(j - y)) !== r || !w.isLand(i, j)) continue;
    const s = w.structureAt(i, j);
    if (s?.type === 'house') return w.rules.houses.styles[s.house!.style]!.look === 'desert' ? 'poust' : 'evropa';
  }
  return w.rules.soils[w.soilIds[w.soils[w.tile(x, y)]!]!]?.code === 'p' ? 'poust' : 'evropa';
}

/** O kolik je dražší přejít z čtverce na stranu d: plot se přelézá, branka ne. */
export function fenceCost(w: World, x: number, y: number, d: number): number {
  if (w.fences.size === 0) return 0;
  const k = w.fences.get(edgeKey(w, x, y, d));
  return k ? itemRule(w, k)?.slow ?? 0 : 0;
}
export function itemCost(w: World, t: number): number {
  if (w.clutter.size === 0) return 0;
  const k = centerItem(w, t);
  return k ? itemRule(w, k)?.slow ?? 0 : 0;
}

/** Zápis do mapy a uložené hry: druh → trojice x, y, místo. */
export type ClutterKinds = Record<string, number[]>;
