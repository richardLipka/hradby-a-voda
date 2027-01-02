import { craftOf } from '../crafts';
import { homeAt } from '../homes';
import { isStronghold } from '../walls';
import type { Unit, World } from '../world';
import type { Place } from './holders';

/** Budova na čtverci, kterou jde držet: obyvatelný dům, věž nebo věžová brána. */
export function buildingAt(w: World, x: number, y: number): Place | null {
  const home = homeAt(w, x, y);
  if (home) return { key: home.id, house: true, craft: craftOf(w, ...home.tiles[0]!) };
  const s = w.structureAt(x, y);
  return s && !s.ruined && isStronghold(s) ? { key: w.tile(x - s.at[0], y - s.at[1]), house: false, craft: null } : null;
}

/** Budova, ve které postava je. Kdo věží nebo hradem jen prochází, nepočítá se, jinak by vlajka při pochodu po hradbě blikala. */
export function placeOf(w: World, u: Unit): Place | null {
  if (u.home) return buildingAt(w, u.home.tile % w.w, Math.floor(u.home.tile / w.w));
  const place = u.roof || (u.up && u.path.length === 0) ? buildingAt(w, Math.floor(u.x), Math.floor(u.y)) : null;
  return place && u.roof ? { ...place, out: true } : place;
}
