import { describe, expect, it } from 'vitest';
import { CLUTTER, cropModel } from '../src/render/clutterModels';
import { modelOf } from '../src/render/clutterView';
import { MeshBuilder } from '../src/render/meshBuilder';
import { CENTER, edgeAt, edgeKey, isWicket, SLOTS } from '../src/sim/clutter';
import { doorOf, SIDES, unitTiles } from '../src/sim/houses';
import { SEASONS, validateRules } from '../src/sim/rules';
import { validateMap, World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';
import { at, flat } from './houseHelpers';

const { items, crops, groups } = rules.clutter;
const all = [...Object.keys(groups), 'pole'];
const village = (): World => flat([at(4, 4, 'vesnicka', ['hrazdeni']), at(5, 4, 'vesnicka', ['hrazdeni']), at(10, 10, 'vesnicka', ['cihla'])]);

describe('data a modely', () => {
  it('data jsou v pořádku a každá věc má model a naopak', () => {
    expect(validateRules(rules)).toEqual([]);
    expect(Object.keys(CLUTTER).sort()).toEqual(Object.keys(items).sort());
  });
  it('model se vejde na své místo a stojí na zemi', () => {
    for (const [id, r] of Object.entries(items)) for (const season of SEASONS) for (const seed of [1, 7, 23]) {
      const p = modelOf(id, { seed, season }).part().position;
      expect(p.length, id).toBeGreaterThan(100);
      const of = (k: number): number[] => Array.from({ length: p.length / 3 }, (_, i) => p[i * 3 + k]!);
      const [x, y, z] = [of(0), of(1), of(2)];
      const lo = (a: number[]): number => a.reduce((n, v) => Math.min(n, v), 9);
      const hi = (a: number[]): number => a.reduce((n, v) => Math.max(n, v), -9);
      expect(p.every(Number.isFinite), id).toBe(true);
      // Živý plot sousední díl trochu překryje.
      expect(Math.max(-lo(x), hi(x)), id).toBeLessThan(r.place === 'edge' ? 0.6 : 0.56);
      // Mola a kůly stojí na dně, schody a žebříky visí z hrany dolů.
      expect(lo(y), id).toBeGreaterThan(r.edge !== undefined ? -1.1 : r.water ? -1 : -0.2);
      // Krucifix na zeď jediný visí; sloupy a sochy na podstavci jsou vyšší než ostatní.
      if (id !== 'krucifix_zed') expect(lo(y), id).toBeLessThan(0.03);
      expect(hi(y), id).toBeLessThan(r.group === 'krize' ? 2 : 1.35);
      if (r.edge !== undefined) { expect(lo(z), id).toBeGreaterThan(-0.75); expect(hi(z), id).toBeLessThan(r.cut === 'gap' ? 1.02 : r.cut === 'in' ? 0.9 : r.cut ? 0.5 : 0.16); } else if (r.place === 'side') { expect(lo(z), id).toBeGreaterThan(r.roof ? -0.6 : -0.05); expect(hi(z), id).toBeLessThan(r.roof ? 0.6 : 0.4); } else expect(Math.max(-lo(z), hi(z)), id).toBeLessThan(0.52);
    }
  });
  it('kraj má pět plodin, vinici, citrusové zahrady a v Evropě i chmelnici a každá se s ročním obdobím mění', () => {
    for (const [land, n] of [['evropa', 9], ['poust', 8]] as const) expect(Object.values(crops).filter((c) => c.lands.includes(land))).toHaveLength(n);
    for (const c of Object.values(crops)) {
      const looks = SEASONS.map((s) => { const m = new MeshBuilder(); cropModel(m, c, s, 5); const p = m.part(); return [...p.position.slice(0, 900), ...p.color.slice(0, 900)].reduce((n, v, i) => n + v * (i + 1), p.position.length); });
      expect(new Set(looks).size, c.name).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('ruční umístění', () => {
  it('věc se položí, vrátí, uloží a stavba ji odklidí', () => {
    const w = village();
    const t = w.tile(8, 8);
    w.apply({ type: 'clutter', tile: t, slot: 1, kind: 'lavicka' });
    w.apply({ type: 'clutter', tile: t, slot: CENTER + 2, kind: 'kasna' });
    w.apply({ type: 'clutter', tile: t, slot: CENTER, kind: 'studna' });
    w.apply({ type: 'fence', edges: [edgeKey(w, 8, 8, 0), edgeKey(w, 8, 8, 3)], kind: 'zidka' });
    w.apply({ type: 'field', tiles: [w.tile(3, 9)], crop: 'zeli' });
    expect([...w.clutter.values()]).toEqual(['lavicka', 'studna']);
    const same = (o: World): void => { expect(o.clutter).toEqual(w.clutter); expect(o.fences).toEqual(w.fences); expect(o.fields).toEqual(w.fields); };
    same(World.load(w.save(), rules));
    const map = w.toMap('x', 'x', '');
    expect(validateMap(map)).toEqual([]);
    same(new World(map, rules));
    w.apply({ type: 'build', structure: 'house', tiles: [t, w.tile(3, 9)], free: true, spec: { style: 'vesnicka', material: 'cihla' } });
    expect([w.clutter.size, w.fields[w.tile(3, 9)]]).toEqual([0, 0]);
  });
  it('nepatří na dům, do moře ani na pole; mazání ji odnese', () => {
    const w = village();
    w.apply({ type: 'clutter', tile: w.tile(4, 4), slot: 0, kind: 'lavicka' });
    w.apply({ type: 'clutter', tile: w.tile(0, 4), slot: 0, kind: 'lavicka' });
    w.apply({ type: 'clutter', tile: w.tile(8, 8), slot: CENTER, kind: 'lavicka' });
    w.apply({ type: 'field', tiles: [w.tile(8, 8), w.tile(4, 4)], crop: 'psenice' });
    w.apply({ type: 'clutter', tile: w.tile(8, 8), slot: 0, kind: 'lavicka' });
    expect([w.clutter.size, w.fields.filter((k) => k > 0).length]).toEqual([0, 1]);
    w.apply({ type: 'erase', tiles: [w.tile(8, 8)] });
    expect(w.fields.some((k) => k > 0)).toBe(false);
  });
  it('dělník plot obejde brankou, a když branka není, přeleze ho', () => {
    const go = (gate: boolean): number[][] => {
      const w = custom(16, () => 1, { units: [{ kind: 'worker', x: 7, y: 6 }] });
      w.apply({ type: 'fence', edges: Array.from({ length: 14 }, (_, i) => edgeKey(w, i + 1, 7, 1)), kind: 'zidka' });
      if (gate) w.apply({ type: 'fence', edges: [edgeKey(w, 9, 7, 1)], kind: 'branka_zidka' });
      w.apply({ type: 'move', unit: w.units[0]!.id, x: 7, y: 9 });
      const seen: number[][] = [];
      run(w, 20, () => { const u = w.units[0]!; if (Math.floor(u.y) === 7) seen.push([Math.floor(u.x)]); });
      expect(Math.floor(w.units[0]!.y)).toBe(9);
      return seen;
    };
    expect(go(true).at(-1)).toEqual([9]);
    expect(go(false).at(-1)).toEqual([7]);
  });
});

describe('náhodné vybavení', () => {
  const area = { x0: 1, y0: 1, x1: 58, y1: 58 };
  it('stejné semínko dá stejný výsledek a „tidy“ všechno odnese', () => {
    const [a, b] = [0, 1].map(() => new World(loadMap('zahrady'), rules)) as [World, World];
    expect(a.clutter.size).toBeGreaterThan(150);
    expect(a.fences.size).toBeGreaterThan(80);
    expect([...a.clutter]).toEqual([...b.clutter]);
    a.apply({ type: 'tidy', ...area });
    expect([a.clutter.size, a.fences.size, a.fields.some((k) => k > 0)]).toEqual([0, 0, false]);
  });
  it('věci u stran mají za zády zeď nebo plot, dveře zůstanou volné a kraje se nemíchají', () => {
    const w = new World(loadMap('zahrady'), rules);
    for (const [k, kind] of w.clutter) {
      const t = Math.floor(k / SLOTS);
      const [x, y, slot] = [t % w.w, Math.floor(t / w.w), k % SLOTS];
      expect(items[kind]!.lands).toContain(x <= 31 ? 'evropa' : 'poust');
      if (slot >= CENTER) continue;
      const s = w.structureAt(x + SIDES[slot]![0], y + SIDES[slot]![1]);
      const f = w.fences.get(edgeKey(w, x, y, slot));
      expect(s?.type === 'house' || (f !== undefined && !isWicket(items[f]!))).toBe(true);
    }
    w.structures.forEach((s, t) => {
      if (s?.type !== 'house') return;
      const door = doorOf(w, unitTiles(w, t % w.w, Math.floor(t / w.w)));
      if (!door) return;
      const [i, j] = [door.x + SIDES[door.d]![0], door.y + SIDES[door.d]![1]];
      expect(w.clutter.has(w.tile(i, j) * SLOTS + ((door.d + 2) % 4))).toBe(false);
    });
  });
  it('každé náměstí dostane kašnu, zahrady branku a v poli roste plodina', () => {
    const w = new World(loadMap('zahrady'), rules);
    const kinds = [...w.clutter.values()];
    expect(kinds.filter((k) => ['kasna', 'fontana'].includes(k)).length).toBeGreaterThan(0);
    expect(kinds.filter((k) => ['kasna_hvezda', 'bazenek'].includes(k)).length).toBeGreaterThan(0);
    expect([...w.fences.values()].filter((k) => isWicket(items[k]!)).length).toBeGreaterThan(5);
    expect(new Set([...w.fields].filter((k) => k > 0)).size).toBeGreaterThanOrEqual(8);
  });
  it('jen vybrané skupiny a jen vybraná oblast', () => {
    const w = village();
    w.apply({ type: 'furnish', x0: 3, y0: 3, x1: 7, y1: 6, groups: ['ploty'], density: 1, land: null });
    expect(w.clutter.size).toBe(0);
    expect(w.fences.size).toBeGreaterThan(3);
    for (const e of w.fences.keys()) { const { x, y } = edgeAt(w, e); expect(x >= 2 && x <= 7 && y >= 2 && y <= 6).toBe(true); }
    expect(all).toContain('ploty');
  });
});
