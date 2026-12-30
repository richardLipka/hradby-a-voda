import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../src/render/meshBuilder';
import { houseModel } from '../src/render/houseModel';
import { DOOR_SHAPES, nextOpening, openingAt, type Opening, unitTiles, WINDOW_SHAPES } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Osada, prazdna } from '../src/sit/osada';
import { dvere } from '../src/sit/pokladani';
import { at, flat } from './houseHelpers';
import { rules } from './helpers';

describe('střídání tvarů', () => {
  it('klikáním projde všechny tvary a skončí zase podle domu', () => {
    for (const [kind, shapes] of [['okno', WINDOW_SHAPES], ['vrata', DOOR_SHAPES]] as const) {
      const seen: (string | undefined)[] = [];
      let old: Opening | null = null;
      let menu: string | null = null;
      for (let i = 0; i <= Object.keys(shapes).length + 1; i++) { old = nextOpening(old, kind, menu); menu = old!.shape ?? null; seen.push(old!.shape); }
      expect(seen).toEqual([undefined, ...Object.keys(shapes), undefined]);
    }
  });
  it('tvar z menu se napřed použije, zákaz se druhým klikem zruší', () => {
    expect(nextOpening({ kind: 'okno', shape: 'male' }, 'okno', 'gotika')).toEqual({ kind: 'okno', shape: 'gotika' });
    expect(nextOpening({ kind: 'dvere' }, 'okno', null)).toEqual({ kind: 'okno' });
    expect(nextOpening({ kind: 'slepa' }, 'slepa', null)).toBeNull();
    expect(nextOpening({ kind: 'okno' }, null, null)).toBeNull();
  });
});

describe('kreslení a ukládání', () => {
  const positions = (w: World): string => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, 6, 6)); const a = m.build().getAttribute('position').array; expect([...a].every(Number.isFinite)).toBe(true); return [...a].map((v) => v.toFixed(3)).join(); };
  it('každý tvar okna i dveří vypadá na každé zástavbě jinak a uloží se', () => {
    for (const [style, mat] of [['vesnicka', 'hrazdeni'], ['mestska', 'kamen'], ['poustni', 'kamen']] as const) {
      for (const [kind, shapes] of [['okno', WINDOW_SHAPES], ['dvere', DOOR_SHAPES], ['vrata', DOOR_SHAPES]] as const) {
        const looks = new Map<string, string>();
        for (const shape of Object.keys(shapes)) {
          const w = flat([at(6, 6, style, [mat, mat])]);
          w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: 1, floor: 0, kind, shape });
          expect(openingAt(w, 6, 6, 1, 0)).toMatchObject({ kind, shape });
          expect(openingAt(World.load(w.save(), rules), 6, 6, 1, 0)).toMatchObject({ kind, shape });
          const look = positions(w);
          expect(looks.get(look), `${style} ${kind}: ${shape} vypadá stejně jako jiný tvar`).toBeUndefined();
          looks.set(look, shape);
        }
      }
    }
  });
  it('neznámý tvar se zahodí', () => {
    const w = flat([at(6, 6, 'mestska', ['kamen'])]);
    w.apply({ type: 'houseDoor', tile: w.tile(6, 6), side: 1, floor: 0, kind: 'dvere', shape: 'gotika' });
    expect(openingAt(w, 6, 6, 1, 0)).toEqual({ d: 1, k: 0, kind: 'dvere' });
  });
});

it('na křivé síti se okno vloží na danou hranu a dalším klikem vystřídá tvar', () => {
  const g = vytvor({ velikost: 5 });
  const os = new Osada(g, rules);
  const o = prazdna();
  os.postav(o, 0, { style: 'mestska', material: 'kamen' });
  const h = (): unknown => o.domy.get(0)!.doors;
  const z = { b: 0, e: 2, k: 0 };
  expect(dvere(os, o, z, 'okno', 'gotika')).toMatchObject({ proc: null, novy: { kind: 'okno', shape: 'gotika' } });
  expect(h()).toHaveLength(1);
  expect(dvere(os, o, z, 'okno', 'gotika').novy).toEqual({ kind: 'okno', shape: 'velke' });
  expect(h()).toMatchObject([{ kind: 'okno', shape: 'velke' }]);
  expect(dvere(os, o, z, null)).toMatchObject({ proc: null, novy: null });
  expect(h() ?? []).toHaveLength(0);
});
