import { terraced } from './fieldItems';
import { roadAt } from './roads';
import type { CropRule, RoadRule, Rules } from './rules';
import { type Fields, LANE, PATH, Terraces } from './terraces';
import type { World } from './world';

/**
 * Jak se po zemi jde: po zpevněné cestě rychleji a za každého počasí stejně, po vyšlapané cestě o něco rychleji než volnou půdou, ale déšť
 * ji rozmočí stejně jako půdu kolem. Čísla jsou v combat.json, „march.ground“. Společné rovné mapě i křivé síti.
 */
export function pace({ march: { ground: g } }: Rules['combat'], road: RoadRule | null, rain: number): number {
  if (road?.paved) return g.paved;
  // I mrholení je znát; v lijáku už je bláta tolik, že víc deště nic nezmění.
  return (road && road.half !== null ? g.track : 1) * (1 - (1 - g.mud) * Math.sqrt(Math.min(1, rain / g.rain)));
}
/** Nejrychlejší možná chůze; podle ní se odhaduje zbytek cesty. */
export const fastest = ({ march: { ground: g } }: Rules['combat']): number => Math.max(1, g.paved, g.track);

/** O kolik se opatrnému prodlouží cesta přes pole: po pěšinách a schodištích skoro vůbec, přes záhony hodně. */
export function toll(T: Terraces, cell: number): number {
  const p = T.plots.get(cell);
  if (!p) return 0;
  if (p.path !== 0 || p.cross !== 0) return 0.2;
  const crop = T.net.crop(cell);
  return p.slope && crop.look === 'citrus' ? 0.8 : terraced(crop) ? 4 : 8;
}
/** Kudy buňkou pole projít, aby se nešláplo na záhon: schodiště, pěšina nebo kamenná cestička; null = nic takového tu není. */
export function pathSpot(T: Terraces, cell: number): [number, number] | null {
  const p = T.plots.get(cell);
  if (!p) return null;
  const side = 0.5 - PATH / 2;
  const lane = p.slope && T.net.crop(cell).look === 'citrus' ? LANE : 0;
  if (p.slope) return p.path !== 0 ? T.point(cell, p.path * side, lane) : lane ? T.point(cell, 0, lane) : null;
  return p.path === 0 && p.cross === 0 ? null : T.point(cell, p.cross * side, p.path * side);
}

const known = new WeakMap<World, { key: string; fields: Fields }>();
const given = new WeakMap<World, Fields>();
/** Rozvržení polí pro celou čtvercovou mapu; drží se, dokud se nic nezmění. */
export function fieldsOf(w: World): Fields {
  const own = given.get(w);
  if (own) return own;
  const key = [w.rev.terrain, w.rev.clutter, w.rev.structures, w.rev.roads].join();
  const old = known.get(w);
  if (old?.key === key) return old.fields;
  const cells = [...w.fields].flatMap((k, t) => (k > 0 ? [t] : []));
  const terraces = new Terraces({
    cells,
    crop: (t): CropRule => w.rules.clutter.crops[w.cropIds[w.fields[t]! - 1]!]!,
    corners: (t) => w.corners(t % w.w, Math.floor(t / w.w)),
    next: (t, k) => { const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k]!; const [x, y] = [(t % w.w) + dx!, Math.floor(t / w.w) + dy!]; return w.isLand(x, y) && w.fields[w.tile(x, y)] === w.fields[t] ? { t: w.tile(x, y), f: (k + 2) % 4 } : null; },
  });
  const fields: Fields = { terraces, cell: (t) => ({ t, rot: 0 }) };
  known.set(w, { key, fields });
  return fields;
}
/** Kus mapy z křivé sítě nevidí celé pole, rozvržení proto dostane zvenku. */
export function withFields<T>(w: World, fields: Fields | undefined, f: () => T): T { if (!fields) return f(); given.set(w, fields); try { return f(); } finally { given.delete(w); } }

/** Rychlost chůze po zemi na čtverci rovné mapy; v průchodu stavbou se nemění. */
export function footing(w: World, t: number, rain: number): number {
  const road = roadAt(w, t % w.w, Math.floor(t / w.w));
  return !road && w.structures[t] ? 1 : pace(w.rules.combat, road, rain);
}
