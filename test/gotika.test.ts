import { describe, expect, it } from 'vitest';
import { TOWERS, towerKind } from '../src/render/church';
import { houseModel } from '../src/render/houseModel';
import { MeshBuilder } from '../src/render/meshBuilder';
import { churchBody, isShed, leanOf, unitTiles } from '../src/sim/houses';
import type { World } from '../src/sim/world';
import { flat, type S } from './houseHelpers';

const box = (x0: number, y0: number, x1: number, y1: number, floors: string[], unit = 9): S[] => { const out: S[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ type: 'house', x, y, house: { style: 'gotika', floors, unit } } as S); return out; };
const model = (w: World, x: number, y: number): MeshBuilder => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, y)); return m; };
const K = 'kamen';
const cathedral = (stuff = K): World => flat([...box(3, 3, 10, 7, [stuff, stuff, stuff, stuff], 3), ...box(2, 5, 2, 5, Array(6).fill(stuff) as string[], 3)]);

describe('gotický kostel', () => {
  it('velká kamenná katedrála má fiály a chrliče, malá kaple ze dřeva ne', () => {
    const big = model(cathedral(), 5, 5).marks;
    expect(big.get('fiala')).toBeGreaterThan(5);
    expect(big.get('chrlic')).toBeGreaterThan(3);
    const wood = model(flat(box(4, 4, 6, 5, ['drevo'], 3)), 4, 4).marks;
    for (const k of ['fiala', 'chrlic', 'jehlan']) expect(wood.has(k), k).toBe(false);
  });
  it('kámen je bohatší než hrázděné zdivo', () => {
    const [stone, timber] = [model(cathedral(), 5, 5), model(cathedral('hrazdeni'), 5, 5)];
    expect(timber.marks.has('chrlic')).toBe(false);
    expect(timber.marks.has('fiala')).toBe(false);
    expect(stone.part().position.length).toBeGreaterThan(timber.part().position.length * 1.2);
  });
  it('věže mají tři gotické podoby', () => {
    expect(TOWERS).toHaveLength(3);
    expect(new Set(Array.from({ length: 30 }, (_, u) => towerKind(u))).size).toBe(3);
  });
  it('dřevo u kamenného kostela je přístavek, samostatné je kaple', () => {
    const w = flat([...box(3, 3, 8, 6, [K, K, K], 1), ...box(4, 7, 5, 7, ['drevo'], 2), ...box(11, 11, 12, 12, ['drevo'], 4)]);
    expect(isShed(w, 4, 7)).toBe(true);
    expect(leanOf(w, unitTiles(w, 4, 7))).not.toBeNull();
    expect(churchBody(w, unitTiles(w, 4, 7))).toBeNull();
    expect(isShed(w, 11, 11)).toBe(false);
    expect(churchBody(w, unitTiles(w, 11, 11))).not.toBeNull();
    expect(model(w, 4, 7).marks.has('zvonice')).toBe(false);
  });
});
