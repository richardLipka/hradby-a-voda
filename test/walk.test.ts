import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { EYE, type Wish, Walker } from '../src/render/walker';
import type { MapFile, World } from '../src/sim/world';
import { custom, world } from './helpers';

const STILL: Wish = { ahead: 0, aside: 0, rise: 0, jump: false, fast: false };
const EAST = -Math.PI / 2;
const walker = (w: World, x: number, z: number, yaw = EAST): Walker => {
  const p = new Walker(w, () => structuresGeometry(w).getAttribute('position').array);
  p.place(x, z, yaw);
  return p;
};
const go = (p: Walker, seconds: number, wish: Partial<Wish>, each?: () => void): Walker => {
  for (let i = 0; i < seconds * 60; i++) { p.update(1 / 60, { ...STILL, ...wish }); each?.(); }
  return p;
};
const flat = (extra: Partial<MapFile> = {}): World => custom(16, () => 1, extra);
const wall = (w: World, x: number): void => { w.apply({ type: 'build', structure: 'wall', tiles: Array.from({ length: 14 }, (_, i) => w.tile(x, i + 1)), free: true, spec: { kind: 'kamen', thick: 1, high: 1 } }); };

describe('chození', () => {
  it('jde tam, kam se dívá, úkrok je kolmo a běh je rychlejší', () => {
    const w = flat();
    const a = go(walker(w, 4, 8), 1, { ahead: 1 });
    expect(a.pos.x).toBeGreaterThan(5.3);
    expect(a.pos.z).toBeCloseTo(8, 3);
    expect(go(walker(w, 4, 8), 1, { aside: 1 }).pos.z).toBeGreaterThan(9.3); // vpravo od východu je jih
    expect(go(walker(w, 4, 8), 1, { ahead: 1, fast: true }).pos.x).toBeGreaterThan(a.pos.x + 1.2);
    const slant = go(walker(w, 4, 8), 1, { ahead: 1, aside: 1 }).pos;
    expect(Math.hypot(slant.x - 4, slant.z - 8)).toBeCloseTo(a.pos.x - 4, 2);
  });

  it('vyskočí, dopadne a ve vzduchu znovu neskočí', () => {
    const p = walker(flat(), 4, 8);
    const floor = p.pos.y;
    let top = 0;
    go(p, 0.05, { jump: true });
    go(p, 1.5, {}, () => { top = Math.max(top, p.pos.y - floor); });
    expect(top).toBeGreaterThan(0.25);
    expect(p.pos.y).toBeCloseTo(floor, 5);
    top = 0;
    go(p, 3, { jump: true }, () => { top = Math.max(top, p.pos.y - floor); });
    expect(top).toBeLessThan(0.36);
  });

  it('po svahu jde, na příliš strmý nevyjde ani skákáním', () => {
    const hill = custom(16, (x) => (x < 6 ? 1 : x > 9 ? 7 : 1 + (x - 6) * 2));
    expect(go(walker(hill, 4, 8), 6, { ahead: 1 }).pos.y).toBeCloseTo(3.5, 1);
    const cliff = custom(16, (x) => (x < 8 ? 1 : 7));
    expect(go(walker(cliff, 4, 8), 8, { ahead: 1, jump: true, fast: true }).pos.x).toBeLessThan(8.1);
  });

  it('stojí na zemi i při chůzi z kopce', () => {
    const hill = custom(16, (x) => (x < 6 ? 7 : x > 9 ? 1 : 7 - (x - 6) * 2));
    const p = walker(hill, 4, 8);
    go(p, 0.2, {});
    go(p, 4, { ahead: 1 }, () => expect(p.onGround).toBe(true));
    expect(p.pos.y).toBeCloseTo(0.5, 2);
  });
});

describe('překážky', () => {
  it('zdí neprojde ani během, zavřenou bránou také ne, otevřenou ano', () => {
    const w = flat();
    wall(w, 8);
    expect(go(walker(w, 5, 8.5), 4, { ahead: 1, fast: true }).pos.x).toBeLessThan(8.5);
    expect(go(walker(w, 5, 8.5), 4, { ahead: 1, jump: true }).pos.x).toBeLessThan(8.5);
    const tile = w.tile(8, 8);
    w.apply({ type: 'build', structure: 'gate', tiles: [tile], free: true });
    w.apply({ type: 'gate', tile, open: false });
    expect(go(walker(w, 5, 8.5), 4, { ahead: 1 }).pos.x).toBeLessThan(8.7);
    w.apply({ type: 'gate', tile, open: true });
    expect(go(walker(w, 5, 8.5), 4, { ahead: 1 }).pos.x).toBeGreaterThan(10);
  });

  it('podél zdi klouže a po ochozu se dá chodit', () => {
    const w = flat();
    wall(w, 8);
    const p = go(walker(w, 7, 4, EAST - 0.8), 3, { ahead: 1 });
    expect(p.pos.x).toBeLessThan(8.5);
    expect(p.pos.z).toBeGreaterThan(6);
    const up = walker(w, 8.5, 4.5, Math.PI); // na jih po zdi
    const high = up.pos.y;
    expect(high).toBeGreaterThan(1);
    go(up, 3, { ahead: 1 });
    expect(up.pos.z).toBeGreaterThan(8);
    expect(Math.abs(up.pos.y - high)).toBeLessThan(0.3);
  });

  it('kmen a skálu obejde, křovím projde', () => {
    const w = flat();
    const plant = (species: string): void => w.apply({ type: 'tree', tile: w.tile(8, 8), species, size: 3, state: 'alive', shrink: 0 });
    plant('dub');
    const tree = w.trees[w.tile(8, 8)]![0]!;
    const z = 8.5 + tree.oy;
    let near = 9;
    const p = walker(w, 6, z);
    go(p, 3, { ahead: 1 }, () => { near = Math.min(near, Math.hypot(p.pos.x - 8.5 - tree.ox, p.pos.z - z)); });
    expect(near).toBeGreaterThan(0.1);
    w.trees[w.tile(8, 8)] = [];
    w.rev.trees++;
    plant('liska');
    expect(go(walker(w, 6, 8.5), 3, { ahead: 1 }).pos.x).toBeGreaterThan(10);
  });

  it('rychlým letem se zdí neproletí', () => {
    const w = flat();
    wall(w, 8);
    const p = walker(w, 4, 8.5);
    p.setFlying(true);
    expect(go(p, 2, { ahead: 1, fast: true }).pos.x).toBeLessThan(8.5);
  });

  it('z mapy se neodejde', () => {
    const p = walker(flat(), 4, 8);
    p.setFlying(true);
    go(p, 3, { rise: 1, fast: true });
    go(p, 4, { ahead: 1, fast: true });
    expect(p.pos.x).toBeLessThanOrEqual(16);
  });
});

describe('létání a voda', () => {
  it('stoupá, visí ve vzduchu, míří pohledem a po vypnutí spadne', () => {
    const p = walker(flat(), 4, 8);
    const floor = p.pos.y;
    p.setFlying(true);
    go(p, 1, { rise: 1 });
    go(p, 1, {});
    const high = p.pos.y;
    expect(high).toBeGreaterThan(floor + 3);
    expect(go(p, 1, {}).pos.y).toBeCloseTo(high, 2);
    p.look(0, -0.8);
    expect(go(p, 1, { ahead: 1 }).pos.y).toBeGreaterThan(high + 2);
    p.setFlying(false);
    expect(go(p, 4, {}).pos.y).toBeCloseTo(floor, 5);
    expect(p.onGround).toBe(true);
  });

  it('v hluboké vodě plave s očima nad hladinou', () => {
    const w = world('oaza');
    const p = walker(w, 24.5, 13.5, 0);
    const level = w.water.surface(w.cellAt(24.5, 13.5));
    go(p, 3, {});
    expect(p.swimming).toBe(true);
    expect(p.pos.y + EYE).toBeGreaterThan(level + 0.05);
    expect(p.pos.y + EYE).toBeLessThan(level + 0.35);
    // Z jezírka se dá vyplavat na břeh.
    go(p, 8, { ahead: 1 });
    expect(p.swimming).toBe(false);
    expect(p.pos.y).toBeGreaterThan(level);
  });

  it('svět se procházkou nezmění', () => {
    const w = world('oaza');
    const was = JSON.stringify(w.save());
    go(walker(w, 10, 20), 3, { ahead: 1, fast: true, jump: true });
    expect(JSON.stringify(w.save())).toBe(was);
  });
});
