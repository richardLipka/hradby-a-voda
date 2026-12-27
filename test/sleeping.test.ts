import { describe, expect, it } from 'vitest';
import { validateSoils } from '../src/sim/rules';
import { WaterSurface } from '../src/render/waterSurface';
import { encodeLevel, validateMap, World } from '../src/sim/world';
import { loadMap, rules, run, world } from './helpers';

const LAND = (w: World, i: number): boolean => !w.water.sea[i];

/** Žádný průtok nesmí vést proti spádu a žádná hloubka nesmí být záporná. */
function checkRules(w: World): void {
  const { water: a } = w;
  let up = 0; let negative = 0;
  for (let i = 0; i < a.n; i++) {
    if (LAND(w, i) && a.depth[i]! < 0) negative++;
  }
  // Krok po kroku: co by se opakovalo, musí téct dolů z hladiny na začátku kroku.
  const before = Float64Array.from({ length: a.n }, (_, i) => a.surface(i));
  a.step(1 / 60);
  for (let i = 0; i < a.n; i++) {
    if (a.qx[i] !== 0 && a.qx[i]! * (before[i]! - before[i + 1]!) < 0) up++;
    if (a.qy[i] !== 0 && a.qy[i]! * (before[i]! - before[i + a.nx]!) < 0) up++;
  }
  expect({ up, negative }).toEqual({ up: 0, negative: 0 });
}

describe('uspávání ustálené vody', () => {
  it('klidné jezero usne celé a hladina se už nepohne', () => {
    const w = world('nadrz');
    run(w, 5);
    expect(w.water.awakeBlocks).toBe(0);
    const v = w.water.volume();
    run(w, 5);
    expect(w.water.volume()).toBe(v);
  });

  it('stálá řeka z větší části spí, i když teče', () => {
    const w = world('reka');
    run(w, 60);
    expect(w.water.awakeBlocks / w.water.asleep.length).toBeLessThan(0.3);
    expect(w.water.drained).toBeGreaterThan(1);
  });

  it.each(['reka', 'plneni', 'hraz', 'ohrada', 'dest', 'velehory'])('%s: bilance sedí a voda neteče do kopce', (id) => {
    const w = world(id);
    for (let i = 0; i < 8; i++) { run(w, 5); checkRules(w); }
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-6);
  });

  it.each(['reka', 'plneni', 'velehory'])('%s: dopadne stejně jako plný výpočet', (id) => {
    const a = world(id); const b = world(id);
    b.water.sleeping = false;
    run(a, 45); run(b, 45);
    let sum = 0;
    for (let i = 0; i < a.water.n; i++) sum += Math.abs(a.water.depth[i]! - b.water.depth[i]!);
    expect(sum / a.water.n).toBeLessThan(0.005);
    expect(Math.abs(a.water.volume() / b.water.volume() - 1)).toBeLessThan(0.01);
  });

  it('zásah do terénu spící jezero probudí a voda odteče', () => {
    const w = world('nadrz'); const full = world('nadrz');
    full.water.sleeping = false;
    const v = w.water.volume();
    for (const x of [w, full]) { run(x, 5); x.apply({ type: 'level', x0: 1, y0: 19, x1: 20, y1: 21, level: 0 }); run(x, 20); }
    const lost = v - full.water.volume();
    expect(lost).toBeGreaterThan(5);
    expect(Math.abs(v - w.water.volume() - lost)).toBeLessThan(lost * 0.02);
    expect(Math.abs(w.water.balanceError())).toBeLessThan(1e-8);
  });

  it('uložená hra pokračuje bitově stejně', () => {
    const a = world('reka');
    run(a, 20);
    const b = World.load(JSON.parse(JSON.stringify(a.save())), rules);
    run(a, 10); run(b, 10);
    expect(Buffer.from(a.water.depth.buffer).equals(Buffer.from(b.water.depth.buffer))).toBe(true);
  });

  it('postupně obnovovaná hladina vypadá stejně jako spočítaná najednou', () => {
    for (const id of ['velehory', 'ohrada', 'hraz']) {
      const w = world(id);
      const s = new WaterSurface(w);
      for (let i = 0; i < 40; i++) { run(w, 0.5); s.update(); }
      const f = new WaterSurface(w); f.update();
      expect(f.quads).toBe(s.quads);
      let worst = 0;
      for (let i = 1; i < f.pos.length; i += 3) worst = Math.max(worst, Math.abs(f.pos[i]! - s.pos[i]!));
      expect(worst, id).toBeLessThan(0.02);
    }
  });
});

describe('výšky a povrchy', () => {
  it('terén jde od −10 do 15 a přežije uložení mapy', () => {
    const w = world('udoli');
    const v = 20 * (w.w + 1) + 20;
    for (let i = 0; i < 30; i++) w.apply({ type: 'raise', verts: [v], delta: 1 });
    expect(w.levels[v]).toBe(15);
    w.apply({ type: 'raise', verts: [v + 1], delta: -30 });
    expect(w.levels[v + 1]).toBe(-10);
    const m = w.toMap('x', 'x', '');
    expect(validateMap(m)).toEqual([]);
    expect([...new World(m, rules).levels]).toEqual([...w.levels]);
    expect([encodeLevel(-10), encodeLevel(0), encodeLevel(9), encodeLevel(15)]).toEqual(['j', '0', '9', 'F']);
  });

  it('dolík pod úrovní moře uprostřed pevniny zůstane suchý', () => {
    const w = new World({ ...loadMap('udoli'), water: [], sources: [] }, rules);
    w.apply({ type: 'level', x0: 20, y0: 20, x1: 22, y1: 22, level: -10 });
    const before = w.water.fromSea;
    run(w, 5);
    expect(w.water.fromSea).toBe(before);
  });

  it('editor: nový povrch platí hned, uloží se se hrou a smazaný se nahradí základním', () => {
    const w = world('udoli');
    const soils = structuredClone(w.rules.soils);
    soils.raselina = { ...soils.trava!, name: 'Rašelina', code: 'r', soak: 0.01, fertility: 0.5, hardness: 0.1 };
    w.apply({ type: 'soilRules', soils });
    const t = w.tile(20, 20);
    w.apply({ type: 'soil', tiles: [t], soil: 'raselina' });
    expect(w.soilAt(t).name).toBe('Rašelina');
    const loaded = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(loaded.soilAt(t).name).toBe('Rašelina');
    const less = structuredClone(soils);
    delete less.raselina;
    w.apply({ type: 'soilRules', soils: less });
    expect(w.soilAt(t).name).toBe(rules.soils.trava!.name);
  });

  it('chybné hodnoty se odmítnou', () => {
    const s = structuredClone(rules.soils);
    s.trava!.fertility = 2; s.pisek!.name = ' '; s.jil!.code = 't';
    expect(validateSoils(s).length).toBeGreaterThanOrEqual(3);
    const w = world('udoli');
    w.apply({ type: 'soilRules', soils: s });
    expect(w.rules.soils.trava!.fertility).toBe(rules.soils.trava!.fertility);
  });
});
