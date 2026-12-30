import { describe, expect, it } from 'vitest';
import { canQuay, isQuay, quayDrop } from '../src/sim/quays';
import { type SaveFile, World } from '../src/sim/world';
import { WaterSurface } from '../src/render/waterSurface';
import { quayModel } from '../src/render/quayModel';
import { custom, rules, run } from './helpers';

/** Rovina na úrovni 3 s jezerem o dvě úrovně hlouběji uprostřed. */
function lake(): World {
  const w = custom(24, () => 3);
  w.apply({ type: 'level', x0: 8, y0: 8, x1: 16, y1: 16, level: 1 });
  for (let y = 7; y < 17; y++) for (let x = 7; x < 17; x++) for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) {
    const c = (y * 5 + j) * w.water.nx + x * 5 + i;
    w.water.depth[c] = Math.max(0, 1 - w.water.bed[c]!);
  }
  w.water.wakeAll();
  run(w, 1);
  return w;
}
const pave = (w: World, x0: number, x1: number, y: number, more = {}): void => w.apply({ type: 'road', tiles: Array.from({ length: x1 - x0 + 1 }, (_, i) => w.tile(x0 + i, y)), road: 'rovny', ...more });

describe('nábřeží', () => {
  it('dlažba na břehu se srovná a k vodě spadne kolmo', () => {
    const w = lake();
    const before = w.water.depth.reduce((a, b) => a + b, 0);
    pave(w, 9, 14, 7);
    expect(isQuay(w, 10, 7)).toBe(true);
    expect([0.02, 0.5, 0.98].map((v) => w.ground(10.5, 7 + v))).toEqual([1.5, 1.5, 1.5]);
    expect(w.ground(10.5, 8.01)).toBeCloseTo(0.5, 5);
    expect(quayDrop(w, 10, 7, 1)).toBeCloseTo(1, 5);
    expect(quayDrop(w, 10, 7, 3)).toBe(0);
    expect(w.water.depth.reduce((a, b) => a + b, 0)).toBeCloseTo(before, 6);
    expect(w.depthAt(10.5, 7.5)).toBe(0);
    run(w, 6);
    expect(w.depthAt(10.5, 7.5)).toBeLessThan(0.02);
    expect(w.depthAt(10.5, 8.5)).toBeGreaterThan(0.3);
  });
  it('na suchém svahu ani z pěšiny samo nevznikne, na přání ano', () => {
    const w = custom(24, () => 3);
    w.apply({ type: 'level', x0: 8, y0: 8, x1: 16, y1: 16, level: 1 });
    pave(w, 9, 14, 7);
    expect(isQuay(w, 10, 7)).toBe(false);
    pave(w, 9, 14, 7, { quay: 'on' });
    expect(isQuay(w, 10, 7)).toBe(true);
    pave(w, 9, 14, 7, { quay: 'off' });
    expect(isQuay(w, 10, 7)).toBe(false);
    const l = lake();
    l.apply({ type: 'road', tiles: [l.tile(10, 7)], road: 'pesina' });
    expect(isQuay(l, 10, 7)).toBe(false);
    expect(canQuay(l, l.tile(10, 7))).toBe(false);
  });
  it('jde dláždit dál do vody a nastavit výšku', () => {
    const w = lake();
    w.apply({ type: 'road', tiles: [w.tile(11, 9), w.tile(11, 8), w.tile(11, 7)], road: 'kamenna' });
    expect([7, 8, 9].map((y) => w.corners(11, y)[0])).toEqual([1.5, 1.5, 1.5]);
    w.apply({ type: 'quay', tiles: [w.tile(11, 9)], level: 5 });
    expect(w.corners(11, 9)[0]).toBe(2.5);
    w.apply({ type: 'quay', tiles: [w.tile(11, 9)], level: null });
    expect(isQuay(w, 11, 9)).toBe(false);
  });
  it('zmizí s dlažbou a když ho zasype zem, dům na něm stojí ve stejné výšce', () => {
    const w = lake();
    pave(w, 9, 14, 7);
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(12, 7)], free: true });
    expect(isQuay(w, 12, 7)).toBe(true);
    w.apply({ type: 'road', tiles: [w.tile(10, 7)], road: null });
    expect(w.ground(10.5, 7.9)).toBeLessThan(0.8);
    w.apply({ type: 'level', x0: 8, y0: 8, x1: 16, y1: 16, level: 3 });
    expect([...w.quays].every((v) => v === -128)).toBe(true);
  });
  it('dělník z něj neskočí do vody', () => {
    const w = custom(24, () => 5, { units: [{ kind: 'worker', x: 10, y: 5 }] });
    w.apply({ type: 'level', x0: 8, y0: 8, x1: 16, y1: 16, level: 2 });
    w.apply({ type: 'level', x0: 7, y0: 7, x1: 17, y1: 7, level: 5 });
    pave(w, 7, 16, 7, { quay: 'on' });
    for (const x of [7, 16]) w.apply({ type: 'road', tiles: Array.from({ length: 10 }, (_, i) => w.tile(x, 7 + i)), road: 'rovny', quay: 'on' });
    pave(w, 7, 16, 16, { quay: 'on' });
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 12, y: 12 });
    expect(w.events.some((e) => e.text === 'Tam se nedá dojít.')).toBe(true);
  });
  it('vybavení zmizí s nábřežím a čluny pod novou dlažbou', () => {
    const w = lake();
    pave(w, 9, 14, 7);
    w.apply({ type: 'clutter', tile: w.tile(10, 7), slot: 1, kind: 'lavicka_voda' });
    w.apply({ type: 'clutter', tile: w.tile(10, 8), slot: 3, kind: 'clunek' });
    expect(w.clutter.size).toBe(2);
    w.apply({ type: 'road', tiles: [w.tile(10, 7)], road: null });
    expect([...w.clutter.values()]).toEqual(['clunek']);
    w.apply({ type: 'road', tiles: [w.tile(10, 8), w.tile(11, 8)], road: 'rovny' });
    expect(w.clutter.size).toBe(0);
  });
  it('uloží se a načte, i do mapy', () => {
    const w = lake();
    pave(w, 9, 14, 7);
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(back.quays).toEqual(w.quays);
    expect(back.water.bed).toEqual(w.water.bed);
    expect(new World(w.toMap('a', 'a', ''), rules).water.bed).toEqual(w.water.bed);
  });
  it('hladina u zdi zůstane vodorovná a zeď se nakreslí', () => {
    const w = lake();
    pave(w, 9, 14, 7);
    run(w, 6);
    const s = new WaterSurface(w);
    s.update();
    const near: number[] = [];
    for (let i = 0; i < s.quads * 4; i++) if (Math.abs(s.pos[i * 3 + 2]! - 8) < 0.01 && s.pos[i * 3]! > 10 && s.pos[i * 3]! < 14 && s.data[i * 4]! > 0.1) near.push(s.pos[i * 3 + 1]!);
    expect(near.length).toBeGreaterThan(10);
    expect(Math.max(...near) - Math.min(...near)).toBeLessThan(0.05);
    expect(quayModel(w).part().position.length).toBeGreaterThan(500);
  });
});
