import * as THREE from 'three';
import type { Army, Fighter } from '../sim/army/army';
import { spotOf } from '../sim/homes';
import { edgeAt, SLOTS } from '../sim/clutter';
import type { World } from '../sim/world';
import { ghostGeometry } from './clutterView';
import { MeshBuilder, type V3 } from './meshBuilder';
import { plantHeight } from './treeModels';

/** Cokoli na mapě, na co jde kliknout. */
export type Thing =
  | { type: 'structure' | 'span' | 'rock' | 'field' | 'ground'; x: number; y: number }
  | { type: 'clutter'; key: number; kind: string }
  | { type: 'fence'; edge: number; kind: string }
  | { type: 'source'; x: number; y: number }
  | { type: 'tree'; tile: number; index: number }
  | { type: 'unit'; id: number };

export const thingKey = (t: Thing | null): string => JSON.stringify(t);

/** Čtverec, na kterém věc leží. */
export function thingTile(w: World, t: Thing): { x: number; y: number } {
  const at = (n: number): { x: number; y: number } => ({ x: n % w.w, y: Math.floor(n / w.w) });
  switch (t.type) {
    case 'clutter': return at(Math.floor(t.key / SLOTS));
    case 'fence': { const { x, y } = edgeAt(w, t.edge); return { x, y }; }
    case 'tree': return at(t.tile);
    case 'unit': { const u = w.units.find((o) => o.id === t.id); return { x: Math.floor(u?.x ?? 0), y: Math.floor(u?.y ?? 0) }; }
    default: return { x: t.x, y: t.y };
  }
}

/** Je věc ještě na mapě? */
export function thingLives(w: World, t: Thing): boolean {
  switch (t.type) {
    case 'structure': return w.structureAt(t.x, t.y) !== null;
    case 'span': return w.viaductAt(t.x, t.y) !== null;
    case 'rock': return w.rocks[w.tile(t.x, t.y)]! > 0;
    case 'field': return w.fields[w.tile(t.x, t.y)]! > 0;
    case 'ground': return true;
    case 'clutter': return w.clutter.get(t.key) === t.kind;
    case 'fence': return w.fences.get(t.edge) === t.kind;
    case 'source': return w.sources.some((s) => s.x === t.x && s.y === t.y);
    case 'tree': return w.trees[t.tile]![t.index] !== undefined;
    case 'unit': return w.units.some((u) => u.id === t.id);
  }
}

const models = new Map<string, THREE.Mesh>();
let modelRev = '';
let modelWorld: World | null = null;
const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
/** Model jedné věci na jejím místě; paprsek se s ním protíná, takže platí přesně to, co je vidět. */
function modelAt(w: World, name: string, items: [number, string][], fences: [number, string][]): THREE.Mesh {
  const rev = `${w.rev.terrain},${w.rev.structures},${w.rev.clutter},${Math.floor(w.tick / 60)}`;
  if (rev !== modelRev || w !== modelWorld) { for (const m of models.values()) m.geometry.dispose(); models.clear(); modelRev = rev; modelWorld = w; }
  let m = models.get(name);
  if (!m) { m = new THREE.Mesh(ghostGeometry(w, items, fences), both); models.set(name, m); }
  return m;
}
/** Výška a poloměr postavy pod myší; jezdec s koněm je větší. */
export const unitPole = ([tall, wide]: readonly [number, number], h: number): [number, number] => [h + tall, wide];

/** Vzdálenost po paprsku k místu, kde nejblíž míjí svislou tyč; Infinity, když ji mine o víc než r. */
export function pole(ray: THREE.Ray, x: number, z: number, y0: number, y1: number, r: number): number {
  const [on, near] = [new THREE.Vector3(), new THREE.Vector3()];
  const d = ray.distanceSqToSegment(new THREE.Vector3(x, y0, z), new THREE.Vector3(x, y1, z), on, near);
  return d <= r * r ? on.distanceTo(ray.origin) : Infinity;
}

/** Drobnost nebo plot pod myší. hit je místo, kde paprsek narazil na zem nebo na stavbu. */
export function clutterUnder(w: World, ray: THREE.Ray, hit: THREE.Vector3): { thing: Thing; at: number } | null {
  // Tenké věci, třeba prkna lavičky nebo lano, mají kolem sebe malou rezervu.
  const side = new THREE.Vector3(-ray.direction.z, 0, ray.direction.x).normalize().multiplyScalar(0.05);
  const up = side.clone().cross(ray.direction);
  for (const [a, b] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const o = side.clone().multiplyScalar(a).addScaledVector(up, b);
    const found = clutterHit(w, new THREE.Ray(ray.origin.clone().add(o), ray.direction), hit.clone().add(o));
    if (found) return found;
  }
  return null;
}
function clutterHit(w: World, ray: THREE.Ray, hit: THREE.Vector3): { thing: Thing; at: number } | null {
  const far = hit.distanceTo(ray.origin) + 0.35;
  const caster = new THREE.Raycaster(ray.origin, ray.direction, 0, far);
  // Věci jsou nejvýš pár čtverců vysoké, stačí projít okolí posledního kusu paprsku.
  const tiles = new Set<number>();
  for (let s = -0.35; s < 5; s += 0.25) {
    const [px, pz] = [hit.x - ray.direction.x * s, hit.z - ray.direction.z * s];
    for (const [ox, oy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) { const [x, y] = [Math.floor(px + ox!), Math.floor(pz + oy!)]; if (w.isLand(x, y)) tiles.add(w.tile(x, y)); }
  }
  let best: { thing: Thing; at: number } | null = null;
  const test = (m: THREE.Mesh, thing: Thing): void => {
    const h = caster.intersectObject(m, false)[0];
    if (h && h.distance < (best?.at ?? Infinity)) best = { thing, at: h.distance };
  };
  for (const t of tiles) {
    for (let s = 0; s < SLOTS; s++) {
      const key = t * SLOTS + s;
      const kind = w.clutter.get(key);
      if (kind) test(modelAt(w, `v${key}`, [[key, kind]], []), { type: 'clutter', key, kind });
    }
    for (const edge of [t * 2, t * 2 + 1]) {
      const kind = w.fences.get(edge);
      if (kind) test(modelAt(w, `p${edge}`, [], [[edge, kind]]), { type: 'fence', edge, kind });
    }
  }
  return best;
}

/** Vzdálenost po paprsku k postavě; dlouhá loď se zkouší na několika místech kýlu. */
export function reachUnit<U extends Fighter>(army: Army<U>, ray: THREE.Ray, u: U, x: number, z: number, h: number): number {
  const size = unitPole(army.stature(u), h);
  const long = army.ship(u) ? army.keel(u) - size[1] : 0;
  if (long <= 0) return pole(ray, x, z, h, ...size);
  const dir = army.fleet.dir(u);
  const n = Math.ceil(long / size[1]);
  let best = Infinity;
  for (let i = -n; i <= n; i++) { const k = (i / n) * long; best = Math.min(best, pole(ray, x + Math.cos(dir) * k, z + Math.sin(dir) * k, h, ...size)); }
  // Kdo stojí na palubě, má před lodí přednost.
  return best + 0.35;
}

/** Postava pod myší, kterou nezakrývá nic, na co paprsek narazil v bodě hit. */
export function unitUnder(w: World, ray: THREE.Ray, hit: THREE.Vector3 | null): number | null {
  const wall = hit ? hit.distanceTo(ray.origin) : Infinity;
  let best: { id: number; at: number } | null = null;
  for (const u of w.units) {
    if (w.army.brawls(u) || (u.home && !spotOf(w, u.home))) continue;
    const h = w.unitHeight(u);
    const at = reachUnit(w.army, ray, u, u.x, u.y, h);
    if (at <= wall + 0.6 && at < (best?.at ?? Infinity)) best = { id: u.id, at };
  }
  return best?.id ?? null;
}

/** Co je pod myší nejblíž kameře. building je stavba nebo most, na které paprsek narazil. */
export function thingUnder(w: World, ray: THREE.Ray, hit: THREE.Vector3, building: Thing | null): Thing | null {
  const wall = hit.distanceTo(ray.origin);
  const [x, y] = [Math.floor(hit.x), Math.floor(hit.z)];
  let best: { thing: Thing; at: number } | null = clutterUnder(w, ray, hit);
  const offer = (at: number, thing: Thing): void => { if (at <= wall + 0.6 && at < (best?.at ?? Infinity)) best = { thing, at }; };
  for (const u of w.units) { if (w.army.brawls(u) || (u.home && !spotOf(w, u.home))) continue; const h = w.unitHeight(u); offer(reachUnit(w.army, ray, u, u.x, u.y, h) - 0.3, { type: 'unit', id: u.id }); }
  for (const s of w.sources) {
    const top = w.water.surface(w.cellAt(s.x + 0.5, s.y + 0.5));
    offer(pole(ray, s.x + 0.5, s.y + 0.5, w.ground(s.x + 0.5, s.y + 0.5), top + 0.7, 0.28), { type: 'source', x: s.x, y: s.y });
  }
  for (let j = Math.floor(hit.z) - 6; j <= hit.z + 6; j++) for (let i = Math.floor(hit.x) - 6; i <= hit.x + 6; i++) {
    if (!w.isLand(i, j)) continue;
    const tile = w.tile(i, j);
    w.trees[tile]!.forEach((tree, index) => {
      const rule = w.rules.trees[tree.species]!;
      const h = tree.state === 'stump' ? 0.12 : plantHeight(rule, tree.size) * (tree.scale ?? 1);
      const [tx, tz] = [i + 0.5 + tree.ox, j + 0.5 + tree.oy];
      const foot = w.ground(tx, tz);
      const crown = Math.min(0.45, Math.max(0.08, h * rule.crown.width * 0.5));
      offer(Math.min(pole(ray, tx, tz, foot + h * 0.35, foot + h * 0.85, crown), pole(ray, tx, tz, foot, foot + h, 0.07)), { type: 'tree', tile, index });
    });
    if (w.rocks[tile]! > 0) { const g = w.ground(i + 0.5, j + 0.5); offer(pole(ray, i + 0.5, j + 0.5, g, g + 0.25, 0.28), { type: 'rock', x: i, y: j }); }
  }
  if (best) return best.thing;
  if (building) return building;
  if (!w.isLand(x, y)) return null;
  return { type: w.fields[w.tile(x, y)]! > 0 ? 'field' : 'ground', x, y };
}

/** Zvýraznění věci: drobnost celá, u ostatních kroužek na zemi. */
export function thingMark(w: World, t: Thing | null): THREE.BufferGeometry {
  if (t?.type === 'clutter') return ghostGeometry(w, [[t.key, t.kind]], []);
  if (t?.type === 'fence') return ghostGeometry(w, [], [[t.edge, t.kind]]);
  const m = new MeshBuilder();
  const ring = (x: number, z: number, r: number, y?: number): void => {
    const at = (i: number, q: number): V3 => { const f = (i / 24) * Math.PI * 2; const [px, pz] = [x + Math.cos(f) * q, z + Math.sin(f) * q]; return [px, (y ?? w.ground(px, pz)) + 0.05, pz]; };
    for (let i = 0; i < 24; i++) m.quad(at(i, r), at(i + 1, r), at(i + 1, r + 0.05), at(i, r + 0.05), new THREE.Color('#ffd34d'));
  };
  if (t?.type === 'tree') { const tree = w.trees[t.tile]![t.index]; if (tree) ring((t.tile % w.w) + 0.5 + tree.ox, Math.floor(t.tile / w.w) + 0.5 + tree.oy, 0.14); }
  if (t?.type === 'unit') { const u = w.units.find((q) => q.id === t.id); if (u && !(u.home && !spotOf(w, u.home))) ring(u.x, u.y, 0.2, w.unitHeight(u)); }
  if (t?.type === 'source') ring(t.x + 0.5, t.y + 0.5, 0.36, Math.max(w.ground(t.x + 0.5, t.y + 0.5), w.water.surface(w.cellAt(t.x + 0.5, t.y + 0.5))));
  if (t?.type === 'rock') ring(t.x + 0.5, t.y + 0.5, 0.36);
  return m.build();
}
