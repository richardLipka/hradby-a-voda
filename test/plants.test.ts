import { describe, expect, it } from 'vitest';
import { treeGeometry, VARIANTS } from '../src/render/treeModels';
import { hasForestShape, SEASONS, type Season, type TreeRule, validateRules } from '../src/sim/rules';
import { MAX_SHRINK, type SaveFile, World } from '../src/sim/world';
import { custom, rules, run, world } from './helpers';

const PLANTS = Object.entries(rules.trees);
const of = (kind: TreeRule['kind']): string[] => PLANTS.filter(([, r]) => r.kind === kind).map(([id]) => id);
const mesh = (r: TreeRule, size: number, variant: number, season: Season, state: 'alive' | 'dead' | 'stump' = 'alive'): { p: Float32Array; c: Float32Array } => {
  const g = treeGeometry(r, size, variant, state, season);
  return { p: g.getAttribute('position').array as Float32Array, c: g.getAttribute('color').array as Float32Array };
};
const top = (p: Float32Array): number => { let m = -Infinity; for (let i = 1; i < p.length; i += 3) m = Math.max(m, p[i]!); return m; };

describe('druhy rostlin', () => {
  it('je jich deset listnatých, pět jehličnatých, pět křovin, čtyři palmy, pět kaktusů a rákosiny', () => {
    expect([of('broadleaf').length, of('conifer').length, of('shrub').length, of('palm').length, of('cactus').length]).toEqual([10, 5, 5, 4, 5]);
    expect(of('reed').length).toBeGreaterThan(0);
  });

  it.each(PLANTS)('%s: všechny podoby mají rozumný model a období se liší', (_id, r) => {
    for (let size = 0; size < 4; size++) for (let v = 0; v < VARIANTS; v++) {
      const looks = SEASONS.map((s) => mesh(r, size, v, s));
      for (const { p, c } of looks) {
        expect(p.length).toBeGreaterThan(0);
        expect(p.length / 9).toBeLessThan(2600);
        expect(p.every(Number.isFinite) && c.every((x) => x >= 0 && Number.isFinite(x))).toBe(true);
        expect(top(p)).toBeGreaterThan(0.1);
        expect(top(p)).toBeLessThan(2.1);
        // Nic nepřesahuje daleko mimo svůj čtverec.
        let far = 0;
        for (let i = 0; i < p.length; i += 3) far = Math.max(far, Math.hypot(p[i]!, p[i + 2]!));
        expect(far).toBeLessThan(0.95);
      }
      expect(new Set(looks.map(({ p, c }) => `${p.length}|${c.reduce((a, x, i) => a + x * ((i % 7) + 1), 0).toFixed(4)}`)).size).toBe(4);
      expect(mesh(r, size, v, 'summer').p).toEqual(looks[1]!.p);
      for (const state of ['dead', 'stump'] as const) {
        expect(mesh(r, size, v, 'spring', state).c).toEqual(mesh(r, size, v, 'winter', state).c);
        expect(mesh(r, size, v, 'winter', state).p.every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('větší velikost je vyšší', () => {
    for (const [, r] of PLANTS) {
      const h = [0, 1, 2, 3].map((s) => top(mesh(r, s, 0, 'winter').p));
      expect(h).toEqual([...h].sort((a, b) => a - b));
    }
  });

  it('v zimě jsou holé listnáče, křoviny a modřín, ostatní jehličnany zelené', () => {
    const bare = PLANTS.filter(([, r]) => !r.leaf.winter).map(([id]) => id).sort();
    expect(bare).toEqual([...of('broadleaf'), ...of('shrub'), 'modrin'].sort());
    for (const id of bare) {
      const r = rules.trees[id]!;
      const bark = { ...r, leaf: { spring: '#ff00ff', summer: '#ff00ff', autumn: ['#ff00ff'] } };
      expect(mesh(bark, 3, 0, 'winter').c).toEqual(mesh(r, 3, 0, 'winter').c);
    }
  });

  it('na jaře přibudou květy a v létě plody', () => {
    for (const [id, r] of PLANTS) {
      const { flower: _f, fruit: _p, ...plain } = r;
      expect(mesh(r, 3, 1, 'spring').p.length, id).toBeGreaterThan(mesh(plain, 3, 1, 'spring').p.length);
      if (r.fruit) expect(mesh(r, 3, 1, 'summer').p.length, id).toBeGreaterThan(mesh(plain, 3, 1, 'summer').p.length);
    }
  });

  it('chybné nastavení koruny hra popíše', () => {
    const bad = structuredClone(rules);
    bad.trees.dub!.crown.width = 9;
    bad.trees.buk!.leaf.autumn = [];
    bad.trees.smrk!.flower!.color = 'zelená';
    const e = validateRules(bad).join(' ');
    for (const text of ['dub.crown.width', 'buk.leaf.autumn', 'smrk.flower.color']) expect(e).toContain(text);
    expect(validateRules(rules)).toEqual([]);
  });
});

describe('lesní tvar', () => {
  const TREES = PLANTS.filter(([, r]) => hasForestShape(r));
  const shape = (r: TreeRule, size: number, v: number, season: Season, forest: boolean): Float32Array => treeGeometry(r, size, v, 'alive', season, forest).getAttribute('position').array as Float32Array;
  /** Největší vzdálenost od kmene v pásu poměrných výšek. */
  const reach = (p: Float32Array, from: number, to: number): number => { let m = 0; const h = top(p); for (let i = 0; i < p.length; i += 3) if (p[i + 1]! >= from * h && p[i + 1]! <= to * h) m = Math.max(m, Math.hypot(p[i]!, p[i + 2]!)); return m; };

  it.each(TREES)('%s: stejně vysoký, s užší korunou a holým kmenem', (_id, r) => {
    for (const season of SEASONS) for (let size = 0; size < 4; size++) for (let v = 0; v < VARIANTS; v++) {
      const [alone, wood] = [shape(r, size, v, season, false), shape(r, size, v, season, true)];
      expect(wood.every(Number.isFinite)).toBe(true);
      expect(Math.abs(top(wood) / top(alone) - 1)).toBeLessThan(0.16);
      expect(reach(wood, 0, 1)).toBeLessThan(reach(alone, 0, 1) * 0.92);
      expect(reach(wood, 0.1, 0.38)).toBeLessThan(0.2);
    }
  });

  it('křoviny a rákosiny ho nemají', () => {
    for (const [, r] of PLANTS.filter(([, x]) => !hasForestShape(x))) expect(shape(r, 2, 1, 'summer', true)).toEqual(shape(r, 2, 1, 'summer', false));
    const w = custom(8, () => 1);
    w.apply({ type: 'tree', tile: w.tile(3, 3), species: 'liska', size: 1, state: 'alive', forest: true });
    expect(w.trees[w.tile(3, 3)]![0]!.forest).toBeUndefined();
  });

  it('strom si tvar pamatuje v uložené hře i mapě a bez volby je solitér', () => {
    const w = custom(8, () => 1);
    w.apply({ type: 'tree', tile: w.tile(3, 3), species: 'dub', size: 3, state: 'alive', forest: true });
    w.apply({ type: 'tree', tile: w.tile(4, 3), species: 'dub', size: 3, state: 'alive' });
    for (const x of [w, World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules), new World(w.toMap('x', 'x', ''), rules)]) {
      expect(x.trees[w.tile(3, 3)]![0]!.forest).toBe(true);
      expect(x.trees[w.tile(4, 3)]![0]!.forest).toBeUndefined();
    }
  });

  it('les v mapě jde vysadit celý v lesním tvaru', () => {
    const w = custom(10, () => 1, { forest: [{ x: 4, y: 4, count: 4, species: ['smrk', 'liska'], dense: true }] });
    for (const t of w.trees[w.tile(4, 4)]!) expect(t.forest === true).toBe(t.species === 'smrk');
  });
});

describe('odchylka velikosti', () => {
  const plant = (shrink?: number): World => {
    const w = custom(24, () => 1);
    for (let y = 2; y < 20; y++) for (let x = 2; x < 20; x++) w.apply({ type: 'tree', tile: w.tile(x, y), species: 'smrk', size: 2, state: 'alive', ...(shrink === undefined ? {} : { shrink }) });
    return w;
  };
  const scales = (w: World): number[] => w.trees.flat().map((t) => t.scale!);

  it('je jen dolů a využije celý zadaný rozsah', () => {
    const s = scales(plant(0.3));
    expect(Math.max(...s)).toBeLessThanOrEqual(1);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(0.7);
    expect(Math.max(...s)).toBeGreaterThan(0.98);
    expect(Math.min(...s)).toBeLessThan(0.72);
  });

  it('nulová odchylka dá přesnou velikost a přehnaná se omezí', () => {
    expect(new Set(scales(plant(0)))).toEqual(new Set([1]));
    expect(Math.min(...scales(plant(5)))).toBeGreaterThanOrEqual(1 - MAX_SHRINK);
    expect(Math.max(...scales(plant(-5)))).toBe(1);
    expect(new Set(scales(plant()))).toEqual(new Set([undefined]));
  });

  it('drží se v uložené hře a menší strom dá méně dřeva', () => {
    const w = custom(12, () => 1, { units: [{ kind: 'worker', x: 3, y: 3 }] });
    w.apply({ type: 'tree', tile: w.tile(4, 3), species: 'dub', size: 3, state: 'alive', shrink: 0 });
    w.trees[w.tile(4, 3)]![0]!.scale = 0.5;
    const b = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(b.trees[w.tile(4, 3)]![0]!.scale).toBe(0.5);
    const was = b.stock.wood!;
    b.apply({ type: 'gather', unit: 1, tile: w.tile(4, 3) });
    run(b, 15);
    expect(b.stock.wood! - was).toBe(rules.trees.dub!.wood[3] / 2);
  });
});

describe('rostliny ve hře', () => {
  it('náhodný strom není nikdy křovina ani rákos', () => {
    const w = custom(16, () => 1);
    for (let t = 0; t < 256; t++) w.apply({ type: 'tree', tile: t, species: null, size: 0, state: 'alive' });
    const kinds = new Set(w.trees.flat().map((t) => rules.trees[t.species]!.kind));
    expect([...kinds].sort()).toEqual(['broadleaf', 'conifer']);
  });

  it('neznámý druh se nezasadí', () => {
    const w = custom(8, () => 1);
    w.apply({ type: 'tree', tile: w.tile(3, 3), species: 'palma', size: 0, state: 'alive' });
    expect(w.trees[w.tile(3, 3)]).toEqual([]);
  });

  it('rákos se nekácí, dělník jde na strom za ním', () => {
    const w = custom(12, () => 1, { units: [{ kind: 'worker', x: 3, y: 3 }] });
    const [reed, tree] = [w.tile(5, 5), w.tile(7, 5)];
    w.apply({ type: 'tree', tile: reed, species: 'rakos', size: 3, state: 'alive' });
    w.apply({ type: 'gather', unit: 1, tile: reed });
    expect(w.units[0]!.job.type).toBe('idle');
    w.apply({ type: 'tree', tile: tree, species: 'dub', size: 0, state: 'alive' });
    w.apply({ type: 'gather', unit: 1, tile: tree });
    run(w, 30);
    expect(w.trees[tree]![0]!.state).toBe('stump');
    expect(w.trees[reed]![0]!.state).toBe('alive');
    expect(w.units[0]!.job.type).toBe('idle');
  });
});

describe('kam se sází', () => {
  const put = (w: World, x: number, y: number, species: string, water?: boolean): number => {
    const t = w.tile(x, y);
    const was = w.trees[t]!.length;
    w.apply({ type: 'tree', tile: t, species, size: 1, state: 'alive', ...(water === undefined ? {} : { water }) });
    return w.trees[t]!.length - was;
  };
  /** Pevnina úrovně 1 s jezerem uprostřed: na kraji mělkým, dál hlubokým. */
  const pond = (): World => custom(16, () => 1, { levels: Array.from({ length: 17 }, (_, y) => Array.from({ length: 17 }, (_, x) => (x > 4 && x < 12 && y > 4 && y < 12 ? (x > 6 && x < 10 && y > 6 && y < 10 ? 'b' : '0') : '1')).join('')), water: [{ x: 4, y: 4, w: 9, h: 9, level: 0.9 }] });

  it('do vody se stromy ani křoviny nesázejí, dokud to hráč nepovolí', () => {
    const w = pond();
    for (const [id, r] of PLANTS.filter(([, x]) => x.kind !== 'reed')) {
      expect(put(w, 8, 8, id), id).toBe(0);
      expect(w.cannotPlant(w.tile(8, 8), id), r.name).toContain('vody');
    }
    expect(put(w, 8, 8, 'dub', true)).toBe(1);
    expect(put(w, 2, 2, 'dub')).toBe(1);
  });

  it('rákos roste v mělčině, ale ne v hloubce', () => {
    const w = pond();
    expect(put(w, 5, 8, 'rakos')).toBe(1);
    expect(put(w, 8, 8, 'rakos')).toBe(0);
  });

  it('na břehu strom stojí na suché části dílku', () => {
    const w = pond();
    let n = 0;
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) for (let k = 0; k < 4; k++) n += put(w, x, y, 'dub');
    expect(n).toBeGreaterThan(20);
    w.trees.forEach((l, t) => { for (const tree of l) expect(w.water.depth[w.cellAt((t % 16) + 0.5 + tree.ox, Math.floor(t / 16) + 0.5 + tree.oy)]).toBeLessThanOrEqual(0.02); });
  });

  it('na žádný dílek stavby, skály ani pramene se nesází a stavba stromy odstraní', () => {
    const w = custom(24, () => 1);
    for (let y = 1; y < 23; y++) for (let x = 1; x < 23; x++) put(w, x, y, 'dub');
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(3, 3)], free: true });
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(8, 4)], free: true, spec: { size: 2 } });
    w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(3, 10), w.tile(4, 10), w.tile(5, 10)], free: true });
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(12, 14)], free: true, spec: { size: 2 } });
    w.apply({ type: 'rock', tile: w.tile(18, 18), amount: 5 });
    w.apply({ type: 'source', tile: w.tile(20, 5), rate: 0.1 });
    let built = 0;
    w.structures.forEach((s, t) => { if (!s) return; built++; expect(w.trees[t]).toEqual([]); for (const water of [false, true]) expect(put(w, t % 24, Math.floor(t / 24), 'dub', water)).toBe(0); });
    expect(built).toBeGreaterThan(9);
    expect(put(w, 18, 18, 'dub')).toBe(0);
    expect(put(w, 20, 5, 'dub')).toBe(0);
  });
});

describe('zima', () => {
  const meadow = (climate = {}): World => custom(16, () => 1, { units: [{ kind: 'worker', x: 3, y: 8 }], climate: { season: 'winter', temperature: -4, ...climate } });
  const walk = (w: World, times: number): void => { for (let i = 0; i < times; i++) { w.apply({ type: 'move', unit: 1, x: i % 2 ? 3 : 12, y: 8 }); run(w, 9); } };
  const at = (w: World, x: number, y: number): number => w.tracks[w.cellAt(x, y)]!;

  it('chůze vyšlape cestu a každý průchod ji prohloubí', () => {
    const w = meadow();
    walk(w, 1);
    const once = at(w, 8.5, 8.5);
    expect(once).toBeGreaterThan(0);
    expect(once).toBeLessThan(1);
    expect(at(w, 8.5, 5.5)).toBe(0);
    walk(w, 3);
    expect(at(w, 8.5, 8.5)).toBe(1);
  });

  it('jinde než v zimě stopy nezůstávají a jaro je smaže', () => {
    const w = meadow({ season: 'summer', temperature: 20 });
    walk(w, 1);
    expect(w.tracks.every((v) => v === 0)).toBe(true);
    const z = meadow();
    walk(z, 1);
    z.apply({ type: 'climate', change: { season: 'spring' } });
    expect(z.tracks.every((v) => v === 0)).toBe(true);
  });

  it('mráz sám stopy nezasype, sněžení ano, a voda ze sněhu nepřibude', () => {
    const w = meadow();
    walk(w, 1);
    const was = at(w, 8.5, 8.5);
    run(w, 10);
    expect(at(w, 8.5, 8.5)).toBe(was);
    w.apply({ type: 'climate', change: { rain: 0.003 } });
    expect(w.snowing).toBe(true);
    run(w, 3);
    expect(at(w, 8.5, 8.5)).toBeLessThan(was);
    expect(at(w, 8.5, 8.5)).toBeGreaterThan(0);
    run(w, 20);
    expect(w.tracks.every((v) => v === 0)).toBe(true);
    expect(w.water.rained).toBe(0);
    w.apply({ type: 'climate', change: { temperature: 3 } });
    expect(w.snowing).toBe(false);
    run(w, 1);
    expect(w.water.rained).toBeGreaterThan(0);
  });

  it('uložená hra si cesty i období pamatuje a pokračuje stejně', () => {
    const a = meadow();
    walk(a, 1);
    a.apply({ type: 'climate', change: { rain: 0.001 } });
    a.apply({ type: 'move', unit: 1, x: 5, y: 4 });
    run(a, 1);
    const b = World.load(JSON.parse(JSON.stringify(a.save())) as SaveFile, rules);
    expect(b.climate.season).toBe('winter');
    expect(b.tracks).toEqual(a.tracks);
    run(a, 6);
    run(b, 6);
    expect(b.tracks).toEqual(a.tracks);
    expect(a.toMap('x', 'x', '').climate!.season).toBe('winter');
  });

  it('stará hra bez období je v létě', () => {
    const f = JSON.parse(JSON.stringify(meadow().save())) as SaveFile;
    delete (f.climate as { season?: string }).season;
    delete f.tracks;
    expect(World.load(f, rules).climate.season).toBe('summer');
  });

  it('zahrada a oáza ukazují dohromady všechny druhy a nic neleží ve stavbě', () => {
    const w = world('zahrada');
    const all = [...w.trees, ...world('oaza').trees].flat();
    expect(new Set(all.map((t) => t.species)).size).toBe(PLANTS.length);
    w.trees.forEach((l, t) => { if (l.length > 0) expect(w.structures[t]).toBeNull(); });
    expect(w.climate.season).toBe('spring');
  });
});
