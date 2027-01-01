import * as THREE from 'three';
import { vineFace } from './vines';
import { houseStyle, SIDES, type TrimKind, unitTiles, VINES } from '../sim/houses';
import type { World } from '../sim/world';
import { houseModel } from './houseModel';
import { laundryAt } from './laundry';
import { MeshBuilder } from './meshBuilder';
import { pondPier, quayModel, type Site, sitesOf, waterBy } from './works';

/** Drobnost, kterou si dům přidal sám a jde smazat jako ostatní vybavení. */
export interface Trim {
  /** Čtverec domu a strana, kterým drobnost patří. */
  tile: number; side: number; what: TrimKind; name: string;
  /** Střed a z jaké dálky se do ní paprsek ještě trefí. */
  x: number; y: number; z: number; r: number;
}

const PIER: Partial<Record<Site['kind'], string>> = { molo: 'Molo', lavka: 'Koželužská lávka', rybnik: 'Molo na rybníku' };

/** Molo a loď u jednoho místa na vodě. */
export function siteTrims(w: World, o: Site, tile: number): Trim[] {
  if (!PIER[o.kind]) return [];
  const { gap, level } = waterBy(w, o);
  const pond = o.kind === 'rybnik';
  const boat = pond ? (o.bare ? null : pondPier(new MeshBuilder(), o, level)) : quayModel(new MeshBuilder(), w, o, gap, level);
  const [dx, dy] = SIDES[o.d]!;
  const off = pond ? 0.95 : 0.5 - o.inset + o.lead + 0.28;
  const out: Trim[] = [{ tile, side: o.d, what: pond ? 'rybnik' : 'molo', name: PIER[o.kind]!, x: o.x + 0.5 + dx * off, y: level + 0.07, z: o.y + 0.5 + dy * off, r: 0.28 }];
  if (boat) out.push({ tile, side: o.d, what: pond ? 'pramice' : 'lod', name: pond ? 'Pramice' : 'Loď u mola', x: boat.x, y: level + 0.07, z: boat.z, r: 0.34 });
  return out;
}

/** Všechno, co u domu na čtvercích tiles jde uklidit, kromě prádla. */
export function trimsOf(w: World, tiles: [number, number][]): Trim[] {
  const first = w.structureAt(...tiles[0]!);
  if (first?.type !== 'house' || first.ruined) return [];
  const m = new MeshBuilder();
  houseModel(m, w, tiles);
  const out = m.trims.map(({ x, y, d, h, name }): Trim => { const [dx, dy] = SIDES[d]!; return { tile: w.tile(x, y), side: d, what: 'doplnek', name, x: x + 0.5 + dx * 0.44, y: h, z: y + 0.5 + dy * 0.44, r: 0.2 }; });
  for (const [x, y] of tiles) for (const { d, kind } of w.structureAt(x, y)!.house!.vines ?? []) {
    const [dx, dy] = SIDES[d]!;
    const off = 0.5 - houseStyle(w, first).inset + 0.02;
    const [px, pz] = [x + 0.5 + dx * off, y + 0.5 + dy * off];
    out.push({ tile: w.tile(x, y), side: d, what: 'popinavka', name: VINES[kind], x: px, y: w.ground(px, pz) + 0.22, z: pz, r: 0.3 });
  }
  if (!tiles.some(([x, y]) => w.structureAt(x, y)!.house!.shore?.length)) return out;
  const pier = (o: Site): number => w.tile(...tiles.find(([x, y]) => w.structureAt(x, y)!.house!.shore?.some((e) => e.kind === 'rybnik' && e.at![0] === o.x && e.at![1] === o.y))!);
  for (const o of sitesOf(w, tiles)) if (PIER[o.kind]) out.push(...siteTrims(w, o, o.kind === 'rybnik' ? pier(o) : w.tile(o.x, o.y)));
  return out;
}

/** Popínavky na čtverci hradby, věže nebo brány. */
export function wallVineTrims(w: World, x: number, y: number): Trim[] {
  return (w.structureAt(x, y)?.vines ?? []).map(({ d, kind }): Trim => {
    const [dx, dy] = SIDES[d]!;
    const off = vineFace(w, x, y) + 0.02;
    const [px, pz] = [x + 0.5 + dx * off, y + 0.5 + dy * off];
    return { tile: w.tile(x, y), side: d, what: 'popinavka', name: VINES[kind], x: px, y: w.ground(px, pz) + 0.22, z: pz, r: 0.3 };
  });
}

/** Drobnosti všech domů, které zasahují do okolí čtverce. */
export function trimsAround(w: World, x: number, y: number, reach: number): Trim[] {
  const units = new Map<number, [number, number][]>();
  for (let j = y - reach; j <= y + reach; j++) for (let i = x - reach; i <= x + reach; i++) if (w.isLand(i, j) && w.structureAt(i, j)?.type === 'house') { const u = unitTiles(w, i, j); units.set(w.tile(...u[0]!), u); }
  const walls: Trim[] = [];
  for (let j = y - reach; j <= y + reach; j++) for (let i = x - reach; i <= x + reach; i++) if (w.isLand(i, j) && w.structureAt(i, j)?.vines) walls.push(...wallVineTrims(w, i, j));
  return [...walls, ...[...units.values()].flatMap((u) => trimsOf(w, u))];
}

/** Nejbližší drobnost, kterou paprsek protne, než narazí na místo hit. */
export function nearestTrim(list: readonly Trim[], ray: THREE.Ray, hit: THREE.Vector3): Trim | null {
  const end = hit.distanceTo(ray.origin) + 0.25;
  const p = new THREE.Vector3();
  let best: { t: Trim; far: number } | null = null;
  for (const t of list) {
    p.set(t.x, t.y, t.z);
    const along = p.clone().sub(ray.origin).dot(ray.direction);
    if (along < 0 || along > end) continue;
    const far = ray.distanceToPoint(p) / t.r;
    if (far < (best?.far ?? 1)) best = { t, far };
  }
  return best?.t ?? null;
}

const known = new WeakMap<World, { key: string; units: Map<number, Trim[]> }>();
/** Kolik posledních dílků paprsku se prohledá. */
const REACH = 5;
/** Drobnost domu pod myší; hit = kam paprsek dopadl na terén nebo stavbu. */
export function trimUnder(w: World, ray: THREE.Ray, hit: THREE.Vector3): Trim | null {
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads},${Math.floor(w.tick / 60)}`;
  let k = known.get(w);
  if (k?.key !== key) known.set(w, k = { key, units: new Map() });
  const list = new Map<number, Trim[]>();
  const ropes: Trim[] = [];
  const seen = new Set<number>();
  const far = hit.distanceTo(ray.origin);
  const add = (x: number, y: number): void => {
    if (!w.isLand(x, y) || seen.has(w.tile(x, y))) return;
    seen.add(w.tile(x, y));
    const s = w.structureAt(x, y);
    if (s?.type === 'house' && !s.ruined) {
      const tiles = unitTiles(w, x, y);
      const id = w.tile(...tiles[0]!);
      if (!k!.units.has(id)) k!.units.set(id, trimsOf(w, tiles));
      list.set(id, k!.units.get(id)!);
    }
    if (s?.vines) list.set(-1 - w.tile(x, y), wallVineTrims(w, x, y));
    const rope = s ? null : laundryAt(w, x, y);
    if (rope) { const [dx, dy] = SIDES[rope.dir]!; ropes.push({ tile: w.tile(x - dx, y - dy), side: rope.dir, what: 'pradlo', name: 'Prádlo', x: x + 0.5, y: rope.h - 0.16, z: y + 0.5, r: 0.24 }); }
  };
  const p = new THREE.Vector3();
  for (let d = Math.max(0, far - REACH); d <= far + 0.25; d += 0.4) {
    ray.at(d, p);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) add(Math.floor(p.x) + i, Math.floor(p.z) + j);
  }
  // Molo na rybníku stojí dál od domu, kterému patří.
  for (const [t, s] of w.structures.entries()) for (const e of s?.house?.shore ?? []) if (e.kind === 'rybnik' && Math.hypot(e.at![0] + 0.5 - hit.x, e.at![1] + 0.5 - hit.z) < 3) add(t % w.w, Math.floor(t / w.w));
  return nearestTrim([...list.values()].flat().concat(ropes), ray, hit);
}

/** Hrany kvádru kolem drobnosti, po dvojicích bodů. */
export function trimEdges({ x, y, z, r }: Trim): [number, number, number][] {
  const [a, h] = [r * 0.9, Math.min(r, 0.2)];
  const c = [[-a, -a], [a, -a], [a, a], [-a, a]] as const;
  return c.flatMap(([u, v], i) => { const [p, q] = c[(i + 1) % 4]!; return [[x + u, y - h, z + v], [x + p, y - h, z + q], [x + u, y + h, z + v], [x + p, y + h, z + q], [x + u, y - h, z + v], [x + u, y + h, z + v]] as [number, number, number][]; });
}
/** Zvýraznění drobnosti v klasické hře. */
export function trimMark(t: Trim): THREE.BufferGeometry {
  const m = new MeshBuilder();
  const e = trimEdges(t);
  for (let i = 0; i < e.length; i += 2) m.branch(e[i]!, e[i + 1]!, 0.012, 0.012, new THREE.Color('#ffffff'), 4);
  return m.build();
}
