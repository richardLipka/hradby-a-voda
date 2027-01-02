import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { LOOPS, type LoopKind, windowKind, WINDOWS, type WindowKind } from '../src/render/houseParts';
import { roofShape } from '../src/sim/housePlan';
import { type HouseTile, isMasonry, unitBase, unitTiles } from '../src/sim/houses';
import { ROOF_SHAPES, type RoofShape, validateRules } from '../src/sim/rules';
import { type MapFile, World } from '../src/sim/world';
import { custom, mapIds, rules, run, world } from './helpers';
import { at, flat, floors, materials, put, type S, shaped, sides, styles, tops } from './houseHelpers';

describe('podlaží', () => {
  it('klik na volné místo postaví dům, další klik přidá podlaží a mazání ho zase strhne', () => {
    const w = flat();
    put(w, 5, 5, 'mestska', 'kamen');
    put(w, 5, 5, 'mestska', 'hrazdeni');
    put(w, 5, 5, 'vesnicka', 'drevo'); // zástavbu určuje dům, ne nástroj
    expect(floors(w, 5, 5)).toEqual(['kamen', 'hrazdeni', 'drevo']);
    expect(w.structureAt(5, 5)!.house!.style).toBe('mestska');
    const before = w.water.bed[w.cellAt(5.5, 5.5)]!;
    w.apply({ type: 'erase', tiles: [w.tile(5, 5)] });
    expect(floors(w, 5, 5)).toEqual(['kamen', 'hrazdeni']);
    expect(w.water.bed[w.cellAt(5.5, 5.5)]).toBeCloseTo(before - styles.mestska!.floorHeight, 9);
    w.apply({ type: 'erase', tiles: [w.tile(5, 5)], whole: true });
    expect(w.structureAt(5, 5)).toBeNull();
  });

  it('hradní dům má od začátku dvě podlaží a pod ně se strhne celý', () => {
    const w = flat();
    put(w, 5, 5, 'hradni', 'kamen');
    expect(floors(w, 5, 5)).toEqual(['kamen', 'kamen']);
    w.apply({ type: 'erase', tiles: [w.tile(5, 5)] });
    expect(w.structureAt(5, 5)).toBeNull();
  });

  it.each(Object.keys(styles).flatMap((s) => Object.keys(materials).map((m) => [s, m] as const)))('%s, %s: výš než dovolí zástavba a nosnost to nejde', (style, material) => {
    const w = flat();
    for (let i = 0; i < 8; i++) put(w, 5, 5, style, material);
    expect(floors(w, 5, 5)!.length).toBe(Math.min(styles[style]!.maxFloors, materials[material]!.carries));
    expect(w.events.at(-1)!.text).toMatch(/nejvýš/);
  });

  it('těžší materiál na lehčí nejde, lehčí na těžší ano', () => {
    const w = flat();
    put(w, 5, 5, 'mestska', 'hrazdeni');
    put(w, 5, 5, 'mestska', 'cihla');
    expect(floors(w, 5, 5)).toEqual(['hrazdeni']);
    expect(w.events.at(-1)!.text).toMatch(/lehčí/);
    put(w, 5, 5, 'mestska', 'drevo');
    put(w, 5, 5, 'mestska', 'drevo');
    put(w, 5, 5, 'mestska', 'drevo'); // hrázdění unese i se sebou tři
    expect(floors(w, 5, 5)).toEqual(['hrazdeni', 'drevo', 'drevo']);
  });

  it('platí se každé podlaží a bez surovin se nestaví', () => {
    const w = flat();
    w.stock.stone = 100;
    const { wood, stone } = w.stock;
    put(w, 5, 5, 'hradni', 'cihla', false);
    expect([w.stock.wood, w.stock.stone]).toEqual([wood! - 8, stone! - 28]);
    put(w, 5, 5, 'hradni', 'cihla', false);
    expect(w.stock.stone).toBe(stone! - 42);
    w.stock.stone = 0;
    put(w, 5, 5, 'hradni', 'cihla', false);
    expect(floors(w, 5, 5)!.length).toBe(3);
  });

  it('dům nestojí na hradbě, skále ani prameni', () => {
    const w = custom(16, () => 1, { structures: [{ type: 'wall', x: 4, y: 4 }], rocks: [{ x: 6, y: 4, amount: 5 }], sources: [{ x: 8, y: 4, rate: 0.1 }] });
    for (const x of [4, 6, 8]) put(w, x, 4, 'vesnicka', 'drevo');
    expect([4, 6, 8].map((x) => w.structureAt(x, 4)?.type)).toEqual(['wall', undefined, undefined]);
  });
});

describe('spojování', () => {
  const fill = (w: World, style: string, n: number, m = 1): void => w.apply({ type: 'build', structure: 'house', tiles: Array.from({ length: n * m }, (_, i) => w.tile(2 + (i % n), 3 + Math.floor(i / n))), free: true, spec: { style, material: 'kamen' } });
  const units = (w: World): number[] => { const seen = new Map<number, number>(); w.structures.forEach((s) => { if (s?.house) seen.set(s.house.unit, (seen.get(s.house.unit) ?? 0) + 1); }); return [...seen.values()]; };

  it('vesnický dům má nejvýš 4 čtverce, městský v řadě 1 až 3, hradní je jeden', () => {
    const v = flat(); fill(v, 'vesnicka', 12);
    expect(units(v)).toEqual([4, 4, 4]);
    const t = flat(); fill(t, 'mestska', 12);
    expect(Math.max(...units(t))).toBeLessThanOrEqual(3);
    expect(new Set(units(t)).size).toBeGreaterThan(1);
    const c = flat(); fill(c, 'hradni', 8, 5);
    expect(units(c)).toEqual([40]);
  });

  it('mezi vesnickými domy projde voda, městská řada a palác jí uhnout nedají', () => {
    const gap = (style: string): boolean => { const w = flat(); fill(w, style, 12); return Array.from({ length: 11 }, (_, i) => w.water.bed[w.cellAt(3 + i + 0.05, 3.5)]! > 1).every(Boolean); };
    expect([gap('vesnicka'), gap('mestska'), gap('hradni')]).toEqual([false, true, true]);
  });

  it('přistavení nezmění okolní domy; smazání uprostřed palác rozdělí a nová část ho zase spojí', () => {
    const w = flat();
    fill(w, 'mestska', 10);
    const before = w.structures.map((s) => s?.house?.unit);
    put(w, 12, 3, 'mestska', 'kamen');
    before.forEach((u, t) => { if (u !== undefined) expect(w.structures[t]!.house!.unit).toBe(u); });
    const c = flat();
    fill(c, 'hradni', 5);
    c.apply({ type: 'erase', tiles: [c.tile(4, 3)], whole: true });
    expect(unitTiles(c, 2, 3).length).toBe(2);
    put(c, 4, 3, 'hradni', 'kamen');
    expect(unitTiles(c, 2, 3).length).toBe(5);
  });

  it('na svahu má dům jednu podlahu a po úpravě terénu se posune celý', () => {
    const w = flat([at(5, 5, 'hradni', ['kamen']), at(6, 5, 'hradni', ['kamen']), at(7, 5, 'hradni', ['kamen'])]);
    expect(unitBase(w, 5, 5)).toBeCloseTo(0.5, 9);
    w.apply({ type: 'level', x0: 8, y0: 5, x1: 8, y1: 6, level: 3 });
    expect(unitBase(w, 5, 5)).toBeCloseTo(1.5, 9);
    expect(w.water.bed[w.cellAt(5.5, 5.5)]).toBeCloseTo(1.5 + 2 * styles.hradni!.floorHeight, 9);
  });

  it('přes velké převýšení se domy nespojí', () => {
    const w = flat([], (x) => (x > 5 ? 4 : 1));
    put(w, 4, 5, 'vesnicka', 'drevo');
    put(w, 6, 5, 'vesnicka', 'drevo');
    put(w, 5, 5, 'vesnicka', 'drevo');
    expect(unitTiles(w, 4, 5).length).toBe(1);
  });
});

describe('střechy a model', () => {
  const S1 = styles.hradni!;
  /** Náhodný dům: každý čtverec 5×5 má dům s pravděpodobností 2/3 a jiný počet podlaží. */
  const random = (style: string, seed: number): World => {
    const list: S[] = [];
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      const r = Math.abs(Math.sin(seed * 91.7 + x * 12.9 + y * 78.2) * 43758.5) % 1;
      if (r < 0.66) list.push(at(4 + x, 4 + y, style, Array<string>(1 + Math.floor(r * 7.5)).fill('kamen')));
    }
    return flat(list, (x, y) => 1 + ((x * y + seed) % 3 === 0 ? 1 : 0));
  };

  it.each(Object.keys(styles).flatMap((s) => [1, 2, 3, 4, 5, 6].map((n) => [s, n] as const)))('%s, náhodný půdorys %i: každý dům je celý zastřešený a nic netrčí', (style, seed) => {
    const w = random(style, seed);
    const p = structuresGeometry(w).getAttribute('position').array;
    expect(p.every(Number.isFinite)).toBe(true);
    for (let y = 4; y < 9; y++) for (let x = 4; x < 9; x++) {
      const s = w.structureAt(x, y);
      if (!s) continue;
      const eaves = unitBase(w, x, y) + s.house!.floors.length * styles[style]!.floorHeight;
      for (const [dx, dz] of [[0.3, 0.41], [0.52, 0.27], [0.71, 0.66]] as const) {
        const [top] = tops(w, x + dx, y + dz);
        expect(top).toBeGreaterThanOrEqual(eaves - 0.09);
        expect(top).toBeLessThan(eaves + 2.2);
      }
    }
  });

  it('křídla do L mají úžlabí: nad vnitřním rohem je střecha níž než na obou hřebenech', () => {
    const w = shaped(flat([at(4, 4, 'hradni', ['kamen']), at(5, 4, 'hradni', ['kamen']), at(6, 4, 'hradni', ['kamen']), at(4, 5, 'hradni', ['kamen']), at(4, 6, 'hradni', ['kamen'])]), 'hip');
    const h = (x: number, z: number): number => tops(w, x, z)[0]!;
    expect(h(5.501, 4.501)).toBeCloseTo(h(4.501, 5.501), 2);
    expect(h(4.86, 4.86)).toBeLessThan(h(5.501, 4.501) - 0.2);
    expect(h(5.501, 4.501)).toBeCloseTo(0.5 + 2 * S1.floorHeight + S1.roof.pitch * (0.5 - S1.inset), 2);
  });

  it('nižší přístavek má pultovou střechu, která stoupá k vyšší zdi a vejde se pod okna', () => {
    const w = flat([at(5, 5, 'vesnicka', ['kamen', 'kamen']), at(5, 6, 'vesnicka', ['kamen'])]);
    const eaves = 0.5 + styles.vesnicka!.floorHeight;
    const [near, middle, far] = [6.05, 6.4, 6.75].map((z) => tops(w, 5.45, z)[0]!);
    expect(near).toBeGreaterThan(middle!);
    expect(middle).toBeGreaterThan(far!);
    expect(near! - eaves).toBeLessThan(0.8 * styles.vesnicka!.floorHeight);
  });

  it.each(ROOF_SHAPES.flatMap((s) => [1, 2, 3].map((n) => [s, n] as const)))('střecha %s nad náhodným půdorysem %i: bez děr a bez vad', (shape, seed) => {
    for (const style of Object.keys(styles)) {
      const w = shaped(random(style, seed + 20), shape, 1);
      expect(structuresGeometry(w).getAttribute('position').array.every(Number.isFinite)).toBe(true);
      for (let y = 4; y < 9; y++) for (let x = 4; x < 9; x++) {
        const s = w.structureAt(x, y);
        if (!s) continue;
        const eaves = unitBase(w, x, y) + s.house!.floors.length * styles[style]!.floorHeight;
        for (const [dx, dz] of [[0.31, 0.42], [0.5, 0.29], [0.69, 0.64]] as const) expect(tops(w, x + dx, y + dz)[0]).toBeGreaterThanOrEqual(eaves - 0.09);
      }
    }
  });

  const pair = (shape: RoofShape, style = 'vesnicka'): World => shaped(flat([at(5, 5, style, ['kamen', 'kamen']), at(6, 5, style, ['kamen', 'kamen'])]), shape);
  const eave = (style: string): number => 0.5 + 2 * styles[style]!.floorHeight;

  it('polovalba seřízne konec hřebene, uprostřed zůstane stejně vysoká', () => {
    const [g, h] = [pair('gable'), pair('halfhip')];
    const end = 5 + styles.vesnicka!.inset + 0.02;
    expect(tops(h, end, 5.501)[0]!).toBeLessThan(tops(g, end, 5.501)[0]! - 0.1);
    expect(tops(h, 6.001, 5.501)[0]).toBeCloseTo(tops(g, 6.001, 5.501)[0]!, 6);
  });

  it('stupňovitý štít přečnívá střechu, ploché cimbuří lemuje rovnou plochu', () => {
    const [g, s] = [pair('gable', 'mestska'), pair('stepped', 'mestska')];
    const end = 5 + styles.mestska!.inset + 0.02;
    expect(tops(s, end, 5.501)[0]!).toBeGreaterThan(tops(g, end, 5.501)[0]!);
    const b = pair('battlement', 'hradni');
    expect(tops(b, 6.001, 5.501)[0]).toBeCloseTo(eave('hradni'), 6);
    expect(tops(b, 5 + styles.hradni!.inset - 0.02, 5.45)[0]!).toBeGreaterThan(eave('hradni') + 0.1);
  });

  it('za cimbuřím vede ochoz a teprve za ním stoupá střecha', () => {
    const w = pair('parapet', 'hradni');
    const z = 5 + styles.hradni!.inset;
    expect(tops(w, 5.95, z + 0.1)[0]).toBeCloseTo(eave('hradni'), 6);
    expect(tops(w, 5.95, z + 0.3)[0]!).toBeGreaterThan(eave('hradni') + 0.1);
  });

  it('vikýř vystoupí nad plochu střechy, jen když ho pravidla chtějí', () => {
    const at2 = (dormers: number): number => tops(shaped(flat([at(5, 5, 'mestska', ['kamen']), at(6, 5, 'mestska', ['kamen'])].map((s) => ({ ...s, house: { ...s.house!, unit: 7 } }))), 'gable', dormers), 5.5, 5 + styles.mestska!.inset + 0.09)[0]!;
    expect(at2(1)).toBeGreaterThan(at2(0) + 0.1);
  });

  it('cimbuří, kupole ani stupňovité štíty nestojí na dřevě a hrázdění', () => {
    for (let u = 1; u < 60; u++) for (const s of Object.values(styles)) expect(['stepped', 'parapet', 'battlement', 'dome', 'cupolas']).not.toContain(roofShape(s, u, 2, false, false));
  });

  it('střílny patří na hrad do přízemí, okna do ostatních podlaží; katalog se využije celý', () => {
    const seen = new Set<WindowKind | LoopKind>();
    for (let u = 1; u < 80; u++) for (const s of Object.values(styles)) for (const m of Object.values(materials)) for (const n of [1, 3]) for (let k = 0; k < n; k++) {
      const kind = windowKind(s, m, k, n, u);
      seen.add(kind);
      expect((LOOPS as readonly string[]).includes(kind)).toBe(s.rank === 'castle' && k === 0);
    }
    expect([...seen].sort()).toEqual([...LOOPS, ...WINDOWS].sort());
  });

  it('ukázková mapa předvede všechny tvary šikmých střech i střílen', () => {
    const w = world('domy');
    const [shapes, loops] = [new Set<string>(), new Set<string>()];
    w.structures.forEach((s) => {
      if (!s?.house || s.house.unit < 5000 || s.house.unit > 5400) return;
      const rule = styles[s.house.style]!;
      const top = materials[s.house.floors.at(-1)!]!;
      shapes.add(roofShape(rule, s.house.unit, s.house.floors.length, isMasonry(top), false));
      if (rule.look === 'castle') loops.add(windowKind(rule, materials[s.house.floors[0]!]!, 0, s.house.floors.length, s.house.unit));
    });
    expect([...shapes].sort()).toEqual(ROOF_SHAPES.filter((s) => !['terrace', 'dome', 'cupolas'].includes(s)).sort());
    expect(loops.size).toBe(4);
  });

  it('boční zeď přístavku dosáhne pod střechou až k vyšší zdi', () => {
    for (const style of ['vesnicka', 'mestska']) {
      const w = shaped(flat([at(5, 5, style, ['kamen', 'kamen']), at(5, 6, style, ['kamen'])]), 'gable');
      const eaves = 0.5 + styles[style]!.floorHeight;
      const i = styles[style]!.inset;
      for (const z of [6 - i + 0.02, 5.99, 6.02]) {
        const hits = sides(w, eaves + 0.2, z);
        expect(hits.some((x) => Math.abs(x - 5 - i) < 0.01)).toBe(true);
        expect(hits.some((x) => Math.abs(x - 6 + i) < 0.01)).toBe(true);
      }
    }
  });

  it('z kamenného domu zbudou pobořené zdi, základy jsou nízké, zřítí se celý dům a na jejich místě jde stavět znovu', () => {
    const w = custom(16, (x, y) => (x === 1 || y === 1 || x === 15 || y === 15 ? 5 : 1), { structures: [at(6, 6, 'hradni', ['kamen', 'kamen', 'kamen']), at(7, 6, 'hradni', ['kamen'])], water: [{ x: 1, y: 1, w: 14, h: 14, level: 2 }] });
    const top = (): number => Math.max(...structuresGeometry(w).getAttribute('position').array.filter((_, i) => i % 3 === 1));
    const whole = top();
    run(w, 4);
    expect([w.structureAt(6, 6)!.ruined, w.structureAt(7, 6)!.ruined]).toEqual([true, true]);
    expect(w.structureAt(6, 6)!.house!.ruin).toBe(2);
    expect(top()).toBeLessThan(whole * 0.95);
    w.apply({ type: 'ruin', tile: w.tile(6, 6), level: 3, free: true });
    expect(top()).toBeLessThan(1.2);
    put(w, 6, 6, 'vesnicka', 'drevo');
    expect(w.structureAt(6, 6)).toMatchObject({ ruined: false, house: { style: 'vesnicka', floors: ['drevo'] } });
  });

  it('po změně se model složí stejně jako načisto', () => {
    const w = random('mestska', 9);
    structuresGeometry(w);
    put(w, 9, 6, 'mestska', 'cihla');
    w.apply({ type: 'erase', tiles: [w.tile(5, 5), w.tile(6, 6)] });
    const fresh = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(structuresGeometry(w).getAttribute('position').array).toEqual(structuresGeometry(fresh).getAttribute('position').array);
  });
});

describe('ukládání a pravidla', () => {
  it('uložená hra i mapa si pamatují podlaží a rozdělení na domy', () => {
    const w = world('domy');
    const houses = (o: World): (HouseTile | undefined)[] => o.structures.map((s) => s?.house);
    expect(houses(World.load(JSON.parse(JSON.stringify(w.save())), rules))).toEqual(houses(w));
    expect(houses(new World(JSON.parse(JSON.stringify(w.toMap('a', 'a', ''))) as MapFile, rules))).toEqual(houses(w));
  });

  it('domy starších map jsou vesnické, hrázděné a přízemní', () => {
    expect(world('hraz').structureAt(17, 22)!.house).toMatchObject({ style: 'vesnicka', floors: ['hrazdeni'] });
  });

  it('domy ve vestavěných mapách dodržují nosnost a pořadí materiálů', () => {
    for (const id of mapIds) for (const s of world(id).structures) {
      s?.house?.floors.forEach((m, i, all) => {
        expect(all.length - i).toBeLessThanOrEqual(materials[m]!.carries);
        if (i > 0) expect(materials[m]!.weight).toBeLessThanOrEqual(materials[all[i - 1]!]!.weight);
      });
    }
  });

  it('chyba v houses.json se srozumitelně ohlásí', () => {
    expect(validateRules(rules)).toEqual([]);
    const bad = structuredClone(rules);
    bad.houses.styles.hradni!.minFloors = 9;
    bad.houses.materials.drevo!.cost = { zlato: 1 };
    bad.houses.styles.mestska!.roof.shapes = ['kopule' as never];
    expect(validateRules(bad).join()).toMatch(/roof\.shapes/);
    expect(validateRules(bad).join()).toMatch(/minFloors.*zlato|zlato.*minFloors/s);
    expect(validateRules({ ...rules, houses: undefined as never }).join()).toMatch(/houses\.json/);
  });
});
