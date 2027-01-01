import { climbSpot } from '../climbs';
import { spotOf } from '../homes';
import { type Floor, postsAt } from '../posts';
import type { Unit, World } from '../world';
import { coversAt, coversOfSpot, obstacleAt } from './cover';
import type { At, Battlefield, Cover, Seat } from './field';
import { placeOf } from './places';
import { hasWalk } from '../walls';

/** Bojiště na rovné mapě. Uzel cesty je čtverec + patro × počet čtverců. */
export function worldField(w: World): Battlefield<Unit> {
  const split = (node: number): [number, number, Floor] => { const T = w.w * w.h; return [(node % T) % w.w, Math.floor((node % T) / w.w), Math.floor(node / T) as Floor]; };
  const height = (floor: Floor, x: number, y: number): number => w.unitHeight({ up: floor > 0, roof: floor === 2, path: [], post: 0 } as unknown as Unit, x, y);
  let known: { key: string; seats: Map<number, Seat[] | null>; covers: Map<string, Cover[]> } | null = null;
  /** Místa a zábrany se mění jen se stavbami a terénem. */
  const memory = (): NonNullable<typeof known> => { const key = `${w.rev.structures},${w.rev.terrain},${w.rev.trees}`; return known?.key === key ? known : (known = { key, seats: new Map(), covers: new Map() }); };
  return {
    people: () => w.units,
    place: (u) => placeOf(w, u),
    at(u) {
      if (w.army.brawls(u) || (u.home && !spotOf(w, u.home))) return null;
      return { x: u.x, y: u.y, h: climbSpot(w, u.x, u.y)?.h ?? w.unitHeight(u) };
    },
    left: (u) => u.path.length,
    busy: (u) => u.job.type === 'gather' || u.job.type === 'enter',
    top: (x, y) => obstacleAt(w, x, y),
    covers(u) {
      if (u.home) { const s = spotOf(w, u.home); return s ? coversOfSpot(s) : []; }
      const node = w.nodeOf(u);
      const { covers } = memory();
      const key = `${node},${u.post ?? ''}`;
      let l = covers.get(key);
      if (!l) covers.set(key, l = coversAt(w, ...split(node), u.x, u.y));
      return l;
    },
    face(u, dx, dy) { const d = Math.hypot(dx, dy); if (d > 0) u.heading = [dx / d, dy / d]; },
    ignite: (x, y) => w.catchFire(x, y),
    alight: (x, y) => w.fire !== null && w.fire.burning > 0 && w.fire.alight(w.tile(Math.floor(x), Math.floor(y))),
    rain: () => w.wetness,
    node: (u) => w.nodeOf(u),
    stand(u) {
      if (u.home || u.job.type === 'gather' || u.job.type === 'enter') return null;
      const end = u.path[u.path.length - 1];
      return end === undefined ? { node: w.nodeOf(u), seat: u.seat ?? (u.post !== undefined && u.post >= 0 ? u.post : undefined) } : { node: end, seat: u.seat };
    },
    middle(node): At { const [x, y, f] = split(node); return { x: x + 0.5, y: y + 0.5, h: height(f, x + 0.5, y + 0.5) }; },
    near: (node) => { const f = split(node)[2]; const out: number[] = []; w.steps(node, 0.25, (n) => { if (split(n)[2] === f) out.push(n); }); return out; },
    seats(node) {
      const { seats } = memory();
      let l = seats.get(node);
      if (l === undefined) { const [x, y, f] = split(node); seats.set(node, l = postsAt(w, x, y, f)?.map((p) => ({ ...p, h: height(f, p.x, p.y) })) ?? null); }
      return l;
    },
    route: (u, goal, to) => { const [x, y] = split(to); return w.route(u, goal, x, y); },
    send: (u, path, seat) => w.send(u, path, seat),
    rides: (u, node) => w.rides(u.kind, node),
    look: (u) => u.heading,
    bulwark: (x, y) => w.bulwark(Math.floor(x), Math.floor(y)),
    batter: (x, y, n) => w.batter(Math.floor(x), Math.floor(y), n),
    beside: (node) => { const [x, y] = split(node); return w.besideTile(x, y); },
    deck: (node) => { const [x, y] = split(node); const s = w.structureAt(x, y); return s && s.type !== 'house' && !s.ruined && hasWalk(s) ? w.tile(x, y) + w.w * w.h : null; },
    carry(u, engine, x, y, look) { w.carry(u, engine, x, y, look); },
    wide: (u) => !u.home && w.roomy(w.nodeOf(u)) && (u.path.length === 0 || w.roomy(u.path[0]!)),
  };
}
