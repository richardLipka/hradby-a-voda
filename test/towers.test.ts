import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { housePlan } from '../src/render/housePlan';
import { MeshBuilder } from '../src/render/meshBuilder';
import { housesMeet, isCityTower, towerRise, unitTiles } from '../src/sim/houses';
import { type SaveFile, World } from '../src/sim/world';
import { custom, rules } from './helpers';

const place = (w: World, x: number, y: number, style: string, material: string, floors: number): void => { for (let k = 0; k < floors; k++) w.apply({ type: 'build', tiles: [w.tile(x, y)], structure: 'house', spec: { style, material }, free: true } as never); };
const plan = (w: World, x: number, y: number): ReturnType<typeof housePlan> => housePlan(w, unitTiles(w, x, y));
const model = (w: World, x: number, y: number): MeshBuilder => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, y)); return m; };
const finite = (m: MeshBuilder): void => { const p = m.part().position; expect(p.length).toBeGreaterThan(100); expect(p.every(Number.isFinite)).toBe(true); };

describe('věže domů', () => {
  it('vesnický dům 2 × 3 je jeden a smí mít věžičku, větší ani užší ne', () => {
    for (const style of ['vesnicka', 'poustni_vesnice']) for (const floors of [1, 2]) {
      const w = custom(20, () => 3);
      for (let y = 5; y < 7; y++) for (let x = 5; x < 8; x++) place(w, x, y, style, 'kamen', floors);
      expect(unitTiles(w, 5, 5)).toHaveLength(6);
      w.apply({ type: 'dress', tiles: [w.tile(5, 5)], tower: true });
      expect(plan(w, 5, 5).turret).not.toBeNull();
      finite(model(w, 5, 5));
      w.apply({ type: 'dress', tiles: [w.tile(5, 5)], tower: false });
      expect(plan(w, 5, 5).turret).toBeNull();
      const row = custom(20, () => 3);
      for (let x = 5; x < 11; x++) place(row, x, 5, style, 'kamen', 1);
      expect(unitTiles(row, 5, 5).length).toBeLessThanOrEqual(4);
      expect(plan(row, 5, 5).turret).toBeNull();
    }
  });
  it('samostatný kamenný nebo cihlový sloupec od dvou podlaží je renesanční věž', () => {
    for (const material of ['kamen', 'cihla']) for (const floors of [2, 3, 4]) for (const x of [4, 9, 14]) {
      const w = custom(20, () => 3);
      place(w, x, 6, 'mestska', material, floors);
      expect(plan(w, x, 6).palazzo).toBe(true);
      finite(model(w, x, 6));
    }
    const w = custom(20, () => 3);
    place(w, 4, 4, 'mestska', 'kamen', 1);
    place(w, 8, 4, 'mestska', 'hrazdeni', 3);
    place(w, 12, 4, 'vesnicka', 'kamen', 2);
    for (const x of [4, 8, 12]) expect(plan(w, x, 4).palazzo, String(x)).toBe(false);
  });
  it('věž může růst z domu i z řady, zmizí až u stejně vysokého souseda', () => {
    for (const style of ['mestska', 'poustni']) for (const material of ['kamen', 'cihla']) {
      const w = custom(20, () => 3);
      place(w, 5, 6, style, material, 4);
      for (const x of [6, 7, 8, 9, 10]) place(w, x, 6, style, 'cihla', x === 6 ? 2 : 1);
      expect([towerRise(w, 5, 6), isCityTower(w, 5, 6), isCityTower(w, 6, 6)]).toEqual([2, true, false]);
      expect(plan(w, 5, 6).partAt(5, 6)!.free).toBe(2);
      finite(model(w, 5, 6));
      place(w, 5, 5, style, 'hrazdeni', 4);
      expect(plan(w, 5, 6).partAt(5, 6)!.free).toBe(-1);
    }
  });
  it('cizí nižší dům v řadě se věže dotýká jen po svou střechu', () => {
    const w = custom(20, () => 3);
    place(w, 5, 6, 'mestska', 'kamen', 4);
    place(w, 6, 6, 'mestska', 'hrazdeni', 2);
    w.structureAt(6, 6)!.house!.unit = 999;
    w.rev.structures++;
    expect([0, 1, 2, 3].map((k) => housesMeet(w, 5, 6, 1, 0, k))).toEqual([true, true, false, false]);
    w.apply({ type: 'dress', tiles: [w.tile(5, 6)], tower: false });
    expect(housesMeet(w, 5, 6, 1, 0, 3)).toBe(true);
    // O jediné podlaží vyšší dům v řadě je věž, jen když si to hráč přeje.
    place(w, 6, 6, 'mestska', 'hrazdeni', 1);
    w.apply({ type: 'dress', tiles: [w.tile(5, 6)], tower: null });
    expect([towerRise(w, 5, 6), isCityTower(w, 5, 6)]).toEqual([1, false]);
    w.apply({ type: 'dress', tiles: [w.tile(5, 6)], tower: true });
    expect(isCityTower(w, 5, 6)).toBe(true);
    finite(model(w, 5, 6));
  });
  it('věž je se střechou i bez ní v obou slozích a volba se uloží', () => {
    for (const [style, mark] of [['mestska', 'renesance'], ['poustni', 'arabska_vez']] as const) for (const x of [3, 5, 7, 9, 11, 13]) {
      const w = custom(20, () => 3);
      place(w, x, 6, style, 'kamen', 3);
      const tops = [true, false].map((roofed) => {
        w.apply({ type: 'dress', tiles: [w.tile(x, 6)], roofed });
        const m = model(w, x, 6);
        finite(m);
        expect([m.marks.has(mark), m.marks.has('plosina')]).toEqual([true, !roofed]);
        return Math.max(...m.part().position.filter((_, i) => i % 3 === 1));
      });
      expect(tops[0]!).toBeGreaterThan(tops[1]!);
      const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
      expect(back.structureAt(x, 6)!.house!.roofed).toBe(false);
    }
  });
  it('hráč smí věž vypnout; volba se uloží', () => {
    const w = custom(20, () => 3);
    place(w, 12, 6, 'mestska', 'cihla', 2);
    w.apply({ type: 'dress', tiles: [w.tile(12, 6)], tower: false });
    expect(plan(w, 12, 6).palazzo).toBe(false);
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(back.structureAt(12, 6)!.house!.tower).toBe(false);
  });
});
