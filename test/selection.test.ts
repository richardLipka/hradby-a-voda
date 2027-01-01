import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { clutterUnder, type Thing, thingLives, thingMark, thingUnder } from '../src/render/things';
import { ghostGeometry } from '../src/render/clutterView';
import { edgeKey, SLOTS } from '../src/sim/clutter';
import type { World } from '../src/sim/world';
import { removal } from '../src/ui/selection';
import { custom, rules } from './helpers';

const { items } = rules.clutter;
/** Šikmý pohled na bod; hit je místo, kde by paprsek narazil na zem. */
function look(at: THREE.Vector3, ground: number): { ray: THREE.Ray; hit: THREE.Vector3 } {
  const dir = new THREE.Vector3(0.12, -0.8, -0.58).normalize();
  const ray = new THREE.Ray(at.clone().addScaledVector(dir, -20), dir);
  return { ray, hit: ray.at((ray.origin.y - ground) / -dir.y, new THREE.Vector3()) };
}
/** Míří na střed prvních pár trojúhelníků; aspoň jeden musí věc trefit. */
function aim(w: World, want: Thing, ground = 1.5): Thing | null {
  const g = want.type === 'clutter' ? ghostGeometry(w, [[want.key, want.kind]], []) : ghostGeometry(w, [], want.type === 'fence' ? [[want.edge, want.kind]] : []);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i += 3 * Math.max(1, Math.floor(p.count / 90))) {
    const c = new THREE.Vector3();
    for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, i + k));
    const { ray, hit } = look(c.divideScalar(3), ground);
    const got = clutterUnder(w, ray, hit)?.thing;
    if (got) return got;
  }
  return null;
}

describe('výběr a mazání věcí', () => {
  it('každé vybavení jde myší najít a smazat samostatně', () => {
    for (const [kind, r] of Object.entries(items)) {
      // Schodiště do mezery potřebuje nábřeží po stranách, zkouší se zvlášť. Schodiště mezi střechami potřebuje dům (zahrady.test.ts).
      if (r.cut === 'gap' || r.roof) continue;
      const w = custom(16, () => 3);
      const t = w.tile(8, 8);
      // Schodiště na hradbu bez ochozu nemá tvar.
      if (r.climb) w.apply({ type: 'build', structure: 'wall', tiles: [7, 8, 9].map((x) => w.tile(x, 8)), free: true, spec: { thick: 0, high: 1, gallery: true } });
      let thing: Thing;
      if (r.place === 'edge') { thing = { type: 'fence', edge: edgeKey(w, 8, 8, 1), kind }; w.fences.set(thing.edge, kind); } else {
        thing = { type: 'clutter', key: t * SLOTS + (r.place === 'center' ? 4 : 1), kind };
        w.clutter.set(thing.key, kind);
        w.clutter.set(w.tile(8, 11) * SLOTS + 1, 'lavicka');
      }
      // Schody a žebříky visí z nábřeží nad níž položené dno.
      if (r.edge !== undefined) {
        w.apply({ type: 'level', x0: 6, y0: 9, x1: 11, y1: 11, level: 1 });
        w.apply({ type: 'road', tiles: [t], road: 'rovny', quay: 'on' });
        w.clutter.set((thing as { key: number }).key, kind);
      }
      expect(aim(w, thing, r.edge === undefined ? 1.5 : 0.5), kind).toEqual(thing);
      expect(thingMark(w, thing).getAttribute('position').count, kind).toBeGreaterThan(20);
      w.apply(removal(w, thing)!);
      expect(thingLives(w, thing), kind).toBe(false);
      expect(w.clutter.size, kind).toBe(r.place === 'edge' ? 0 : 1);
    }
  });
  it('mazání jen vybavení nechá stavby, stromy i dlažbu, na hradbě taky', () => {
    const w = custom(16, () => 3);
    const tiles = [5, 6, 7].map((x) => w.tile(x, 8));
    w.apply({ type: 'build', structure: 'wall', tiles, free: true, spec: { thick: 2 } });
    w.apply({ type: 'road', tiles: [w.tile(9, 8)], road: 'rovny' });
    w.clutter.set(tiles[1]! * SLOTS + 1, 'pochoden');
    w.clutter.set(w.tile(9, 8) * SLOTS + 4, 'kasna');
    w.apply({ type: 'erase', tiles: [...tiles, w.tile(9, 8)], clutterOnly: true });
    expect(w.clutter.size).toBe(0);
    expect(w.structures[tiles[1]!]?.type).toBe('wall');
    expect(w.roads[w.tile(9, 8)]).toBeGreaterThan(0);
  });
  it('najde pramen, strom i skálu a změní je', () => {
    const w = custom(16, () => 3);
    w.apply({ type: 'source', tile: w.tile(4, 4), rate: 1 });
    w.apply({ type: 'tree', tile: w.tile(8, 4), species: 'dub', size: 2, state: 'alive', forest: false, water: false, shrink: 0 });
    w.apply({ type: 'rock', tile: w.tile(12, 4), amount: 60 });
    const at = (x: number, y: number, h: number): Thing | null => { const { ray, hit } = look(new THREE.Vector3(x, h, y), 1.5); return thingUnder(w, ray, hit, null); };
    expect(at(4.5, 4.5, 1.8)).toEqual({ type: 'source', x: 4, y: 4 });
    expect(at(12.5, 4.5, 1.6)).toEqual({ type: 'rock', x: 12, y: 4 });
    // Kroužek kouká nahoru, jinak by nebyl vidět.
    const n = thingMark(w, { type: 'source', x: 4, y: 4 }).getAttribute('normal');
    expect(n.getY(0)).toBeGreaterThan(0.9);
    const tree = w.trees[w.tile(8, 4)]![0]!;
    const thing = at(8.5 + tree.ox, 4.5 + tree.oy, 1.9);
    expect(thing).toEqual({ type: 'tree', tile: w.tile(8, 4), index: 0 });
    w.apply({ type: 'treeSet', tile: w.tile(8, 4), index: 0, size: 3, state: 'dead' });
    expect(tree).toMatchObject({ size: 3, state: 'dead' });
    w.apply({ type: 'source', tile: w.tile(4, 4), rate: 2.5 });
    expect(w.sources).toEqual([{ x: 4, y: 4, rate: 2.5 }]);
    for (const t of [thing!, at(4.5, 4.5, 1.8)!, at(12.5, 4.5, 1.6)!]) { w.apply(removal(w, t)!); expect(thingLives(w, t)).toBe(false); }
    expect(at(8.5, 8.5, 1.5)).toEqual({ type: 'ground', x: 8, y: 8 });
  });
});
