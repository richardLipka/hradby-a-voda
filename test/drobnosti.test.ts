import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { trimsOf, trimUnder } from '../src/render/trims';
import { sitesOf } from '../src/render/works';
import { isGone, trimBit, TRIMS, turnGone, unitTiles } from '../src/sim/houses';
import { World } from '../src/sim/world';
import { Osada, prazdna, zapis } from '../src/sit/osada';
import { smazDrobnost, uklidVybaveni } from '../src/sit/pokladani';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { vytvor } from '../src/sit/generator';
import { custom, rules, run } from './helpers';
import { flat, type S } from './houseHelpers';

const block = (style: string, f: string[], x0: number, y0: number, x1: number, y1: number, unit = 1): S[] => { const out: S[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ type: 'house', x, y, house: { style, floors: f, unit } } as S); return out; };
/** Dům s lavicí nebo jinou věcí u zdi. */
const furnished = (): { w: World; x: number; y: number } => {
  for (let unit = 1; unit < 40; unit++) {
    const w = flat(block('mestska', ['kamen', 'hrazdeni'], 4, 4, 7, 5, unit));
    if (trimsOf(w, unitTiles(w, 4, 4)).length > 1) return { w, x: 4, y: 4 };
  }
  throw new Error('žádný dům nemá nic u zdi');
};
/** Městský dům, kterému západní zeď stojí v kanálu. */
const canal = (unit: number): World => { const w = custom(18, (x, y) => (x >= 7 && x <= 9 && y >= 2 && y <= 16 ? 2 : 4), { structures: block('mestska', ['kamen', 'hrazdeni'], 9, 6, 10, 8, unit), water: [{ x: 6, y: 1, w: 4, h: 16, level: 2.8 }] }); run(w, 4); return w; };
const list = (w: World, x: number, y: number): ReturnType<typeof trimsOf> => trimsOf(w, unitTiles(w, x, y));

describe('mazání drobností u domu', () => {
  it('co je smazané, se s domem otáčí a každý druh má vlastní bity', () => {
    const all = TRIMS.flatMap((k) => [0, 1, 2, 3].map((d) => trimBit(k, d)));
    expect(new Set(all.slice(0, 16)).size).toBe(16);
    for (let d = 0; d < 4; d++) for (let q = -3; q < 5; q++) expect(turnGone(trimBit('molo', d), q)).toBe(trimBit('molo', (d + q + 8) % 4));
    expect(turnGone(trimBit('pramice', 0), 1)).toBe(trimBit('pramice', 0));
    expect(isGone({ gone: trimBit('lod', 2) }, 'lod', 2)).toBe(true);
    expect(isGone({ gone: trimBit('lod', 2) }, 'lod', 1)).toBe(false);
  });
  it('lavice u zdi zmizí sama, dům zůstane, uloží se to a krok zpět ji vrátí', () => {
    const { w, x, y } = furnished();
    const before = list(w, x, y);
    const t = before[0]!;
    const floors = JSON.stringify(w.structures.map((s) => s?.house?.floors));
    w.apply({ type: 'trim', tile: t.tile, side: t.side, what: t.what });
    expect(list(w, x, y)).toEqual(before.slice(1));
    expect(JSON.stringify(w.structures.map((s) => s?.house?.floors))).toBe(floors);
    const o = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(o.structures).toEqual(w.structures);
    expect(list(o, x, y)).toHaveLength(before.length - 1);
  });
  it('paprsek najde, na co hráč kliká, a vedle nic', () => {
    const { w, x, y } = furnished();
    const t = list(w, x, y)[0]!;
    const aim = (px: number, pz: number): ReturnType<typeof trimUnder> => trimUnder(w, new THREE.Ray(new THREE.Vector3(px, t.y + 8, pz), new THREE.Vector3(0, -1, 0)), new THREE.Vector3(px, t.y - 0.1, pz));
    expect(aim(t.x, t.z)).toMatchObject({ tile: t.tile, side: t.side });
    expect(aim(t.x + 5, t.z + 6)).toBeNull();
  });
  it('mazání jen vybavení uklidí všechno u zdi', () => {
    const { w, x, y } = furnished();
    w.apply({ type: 'erase', tiles: unitTiles(w, x, y).map(([i, j]) => w.tile(i, j)), clutterOnly: true });
    expect(list(w, x, y)).toEqual([]);
    expect(w.structureAt(x, y)?.house?.floors).toHaveLength(2);
  });
  it('loď se dá smazat bez mola a smazané molo se nepostaví o čtverec vedle', () => {
    const boats = Array.from({ length: 24 }, (_, i) => canal(i + 1));
    const withBoat = boats.filter((w) => list(w, 9, 6).some((t) => t.what === 'lod'));
    expect(boats.every((w) => list(w, 9, 6).some((t) => t.what === 'molo'))).toBe(true);
    // Loď má jen část domů.
    expect(withBoat.length).toBeGreaterThan(0);
    expect(withBoat.length).toBeLessThan(18);
    const w = withBoat[0]!;
    const boat = list(w, 9, 6).find((t) => t.what === 'lod')!;
    w.apply({ type: 'trim', tile: boat.tile, side: boat.side, what: 'lod' });
    expect(list(w, 9, 6).map((t) => t.what).filter((k) => k !== 'doplnek')).toEqual(['molo']);
    const pier = list(w, 9, 6).find((t) => t.what === 'molo')!;
    w.apply({ type: 'trim', tile: pier.tile, side: pier.side, what: 'molo' });
    run(w, 6);
    expect(sitesOf(w)).toEqual([]);
  });
  it('na křivé síti se smazání pamatuje i po uložení', () => {
    const g = vytvor({ velikost: 8 });
    const os = new Osada(g, rules);
    const o = prazdna();
    const b = nejblizsiBunka(g, 0, 0);
    os.postav(o, b, { style: 'mestska', material: 'kamen' });
    const m = os.mapka([b], 2)!;
    const side = 1;
    expect(smazDrobnost(os, o, { trim: { what: 'doplnek', side } as never, m, b, d: (side + m.rot[m.bunka.indexOf(b)]!) % 4 })).toBeNull();
    expect(o.domy.get(b)!.gone).toBeGreaterThan(0);
    const z = os.nacti(JSON.parse(JSON.stringify(zapis(o))));
    expect(z.domy.get(b)!.gone).toBe(o.domy.get(b)!.gone);
    const w = os.svetPro(m, o, os.prostranstvi(o), undefined, true);
    expect(isGone(w.structures[m.bunka.indexOf(b)]!.house, 'doplnek', side)).toBe(true);
    expect(uklidVybaveni(os, o, [b])).toBeNull();
    expect(os.nacti(JSON.parse(JSON.stringify(zapis(o))))).toEqual(o);
  });
});
