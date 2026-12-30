import { itemRule } from './clutter';
import { SIDES } from './houses';
import { bevelDrop, bevelHeight, bevelOut, isQuay, quayDrop } from './quays';
import { isWooden, roadAt } from './roads';
import type { RoadRule } from './rules';
import { stairSlot } from './stairs';
import type { World } from './world';

/** Hrana nad vodou, ke které se staví vybavení nábřeží: strana dlážděného čtverce, jeho šikmý kraj, nebo volná strana mola. */
export interface Edge {
  x: number; y: number;
  /** Místo pro věc na dlažbě. */
  slot: number;
  /** Střed hrany a směr ven nad vodu. */
  px: number; pz: number; out: [number, number];
  deck: number;
  /** Molo, na kterém hrana je, nebo null u nábřeží. */
  pier: string | null;
  /** Místo na vodě pod hranou, kam se uváže člun. */
  berth: { x: number; y: number; slot: number };
}

/** Kolik je deska mola nad hladinou a jak daleko od středu čtverce má volný kraj. */
export const PIER_HALF = 0.38;
export const pierTop = (kind: string): number => (kind === 'molo_kamen' ? 0.12 : 0.09);
/** Povrch, který na šikmém kraji pokračuje ze sousedního nábřeží. */
export function bevelRoad(w: World, x: number, y: number): RoadRule | null { const [dx, dy] = SIDES[(w.bevels[w.tile(x, y)]! + 1) % 4]!; return roadAt(w, x + dx, y + dy); }
/** Z čeho je podklad, na kterém věc stojí. Na dřevo nepatří nic kamenného. */
export function baseOf(w: World, x: number, y: number): 'wood' | 'stone' | 'ground' {
  if (!w.isLand(x, y)) return 'ground';
  const pier = pierAt(w, x, y);
  if (pier) return pier === 'molo_kamen' ? 'stone' : 'wood';
  const road = w.bevels[w.tile(x, y)] ? bevelRoad(w, x, y) : roadAt(w, x, y);
  return isWooden(road) ? 'wood' : road?.quay ? 'stone' : 'ground';
}
/** Od jakého schodu je kraj dlažby hranou, u které se dá něco uvázat. */
const LEAST = 0.2;
const SHALLOW = 0.05;
/** Kolik pod hladinu schody a žebříky vedou. */
const DIP = 0.24;

export function pierAt(w: World, x: number, y: number): string | null {
  if (w.clutter.size === 0 || !w.isLand(x, y)) return null;
  const t = w.tile(x, y);
  for (let s = 4; s < 8; s++) { const k = w.clutter.get(t * 8 + s); if (k) { const r = itemRule(w, k); return r?.joins && r.water ? k : null; } }
  return null;
}
const surface = (w: World, x: number, y: number): number => { const d = w.depthAt(x, y); return w.ground(x, y) + (d > SHALLOW ? d : 0); };
/** Výška prken mola na čtverci, nebo −∞. */
export function pierHeight(w: World, x: number, y: number): number { const k = pierAt(w, x, y); return k ? surface(w, x + 0.5, y + 0.5) + pierTop(k) : -Infinity; }
/** Kde paprsek cestou k bodu far narazí na prkna mola nebo na hladinu; jinak vrátí far. Dno pod nimi se jinak promítá jinam, než kam myš ukazuje. */
export function floatingHit<V extends { x: number; y: number; z: number }>(w: World, from: V, far: V): { x: number; y: number; z: number } {
  const n = Math.min(4000, Math.ceil(Math.hypot(far.x - from.x, far.y - from.y, far.z - from.z) / 0.04));
  for (let i = Math.max(0, n - 400); i < n; i++) {
    const p = { x: from.x + ((far.x - from.x) * i) / n, y: from.y + ((far.y - from.y) * i) / n, z: from.z + ((far.z - from.z) * i) / n };
    if (!w.isLand(Math.floor(p.x), Math.floor(p.z))) continue;
    const water = w.depthAt(p.x, p.z) > SHALLOW ? surface(w, p.x, p.z) : -Infinity;
    if (p.y <= Math.max(water, pierHeight(w, Math.floor(p.x), Math.floor(p.z)))) return p;
  }
  return far;
}
const taken = (w: World, x: number, y: number): boolean => !w.isLand(x, y) || w.structureAt(x, y) !== null || w.viaductAt(x, y) !== null;

/** Hrana u místa slot, nebo null. level je hladina, na které molo stojí; když chybí, změří se. */
export function edgeOf(w: World, x: number, y: number, slot: number, level?: number): Edge | null {
  if (slot > 3 || taken(w, x, y)) return null;
  const bevel = w.bevels[w.tile(x, y)]!;
  if (bevel) {
    if (slot !== bevel - 1 || bevelDrop(w, x, y) < LEAST) return null;
    return { x, y, slot, px: x + 0.5, pz: y + 0.5, out: bevelOut(bevel), deck: bevelHeight(w, x, y), pier: null, berth: { x, y, slot: (slot + 2) % 4 } };
  }
  const [dx, dy] = SIDES[slot]!;
  const [i, j] = [x + dx, y + dy];
  if (taken(w, i, j)) return null;
  // Do schodiště v mezeře se z nábřeží nic nevěší.
  if (w.stairs.get(w.tile(i, j))?.cut === 'gap') return null;
  const berth = { x: i, y: j, slot: (slot + 2) % 4 };
  if (isQuay(w, x, y)) return quayDrop(w, x, y, slot) < LEAST ? null : { x, y, slot, px: x + 0.5 + dx / 2, pz: y + 0.5 + dy / 2, out: [dx, dy], deck: w.corners(x, y)[0], pier: null, berth };
  const pier = pierAt(w, x, y);
  if (!pier || pierAt(w, i, j) || (level === undefined && w.depthAt(i + 0.5, j + 0.5) < SHALLOW)) return null;
  return { x, y, slot, px: x + 0.5 + dx * PIER_HALF, pz: y + 0.5 + dy * PIER_HALF, out: [dx, dy], deck: (level ?? surface(w, x + 0.5, y + 0.5)) + pierTop(pier), pier, berth };
}
/** Hrana nad místem na vodě, u kterého je uvázaný člun. */
export function edgeAbove(w: World, x: number, y: number, slot: number): Edge | null {
  const bevel = w.isLand(x, y) ? w.bevels[w.tile(x, y)]! : 0;
  if (bevel) return slot === (bevel + 1) % 4 ? edgeOf(w, x, y, bevel - 1) : null;
  const [dx, dy] = SIDES[slot]!;
  return w.isLand(x + dx, y + dy) && !w.bevels[w.tile(x + dx, y + dy)] ? edgeOf(w, x + dx, y + dy, (slot + 2) % 4) : null;
}

/** Je pod hranou voda? Kraj nad nižší dlažbou nebo trávou k vybavení přístavu nepatří. */
export const overWater = (w: World, e: Edge): boolean => w.depthAt(e.px + e.out[0] * 0.2, e.pz + e.out[1] * 0.2) > SHALLOW;

/** Kam až schody nebo žebřík dolů dosáhnou: kousek pod hladinu, na dno, nebo na molo pod zdí. */
export function footOf(w: World, e: Edge): number {
  const [x, z] = [e.px + e.out[0] * 0.2, e.pz + e.out[1] * 0.2];
  const pier = e.pier ? null : pierAt(w, Math.floor(x), Math.floor(z));
  const top = surface(w, x, z);
  if (pier) return Math.min(e.deck, surface(w, Math.floor(x) + 0.5, Math.floor(z) + 0.5) + pierTop(pier));
  return w.depthAt(x, z) > SHALLOW ? Math.max(w.ground(x, z), top - DIP) : top;
}

/** Proč se věc na hranu nehodí, nebo null. Platí jen pro věci, které přes ni visí. */
export function edgeProblem(w: World, kind: string, x: number, y: number, slot: number): string | null {
  const reach = itemRule(w, kind)?.edge;
  if (reach === undefined) return null;
  const e = edgeOf(w, x, y, slot);
  if (!e) return 'Tohle patří na hranu nábřeží nebo mola nad vodou.';
  if (e.deck - footOf(w, e) > reach) return 'Zeď je tu na to moc vysoká, použij žebřík.';
  return null;
}
/** Věc uvázaná nebo plovoucí pod hranou, která by se s věcí visící dolů srazila. */
export function berthTaken(w: World, e: Edge): boolean {
  const t = w.tile(e.berth.x, e.berth.y);
  if (stairSlot(w, t) >= 0) return true;
  if (w.clutter.has(t * 8 + e.berth.slot)) return true;
  for (let s = 4; s < 8; s++) { const k = w.clutter.get(t * 8 + s); if (k && !itemRule(w, k)?.joins) return true; }
  return false;
}
/** Visí dolů nad tenhle čtverec vody schody nebo žebřík? side = jen nad jedním místem u strany. */
export function hangsOver(w: World, x: number, y: number, side?: number): boolean {
  for (let s = 0; s < 4; s++) {
    if (side !== undefined && s !== side) continue;
    const e = edgeAbove(w, x, y, s);
    const k = e && w.clutter.get(w.tile(e.x, e.y) * 8 + e.slot);
    if (k && itemRule(w, k)?.edge !== undefined) return true;
  }
  return false;
}
