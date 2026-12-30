import { describe, expect, it } from 'vitest';
import { BUILDING, GROUND, LAYERS, ROOF } from '../src/sim/fire';
import { World, type MapFile } from '../src/sim/world';
import { fireWeather } from '../src/sim/fuel';
import { custom, loadMap, rules, run as play } from './helpers';

const N = 24;
/** Jen oheň; voda v testech, kde na ní nezáleží, stojí, aby nezdržovala. */
const run = (w: World, seconds: number): void => { for (let i = 0; i < seconds * 3; i++) w.fire?.step(1 / 3, fireWeather(w.climate)); };
/** Horké léto, kdy tráva hoří i bez větru. */
const HOT = { temperature: 34 };
const flat = (extra: Partial<MapFile> = {}, level = 2): World => custom(N, () => level, { ...extra, climate: { ...HOT, ...extra.climate } });
const at = (w: World, x: number, y: number): number => w.tile(x, y);
const burnt = (w: World, x: number, y: number): boolean => (w.fire?.scorch[at(w, x, y)] ?? 0) > 0;
const count = (w: World, f: (x: number, y: number) => boolean = () => true): number => { let n = 0; for (let y = 0; y < w.h; y++) for (let x = 0; x < w.w; x++) if (burnt(w, x, y) && f(x, y)) n++; return n; };
const column = (x: number): number[] => Array.from({ length: N - 2 }, (_, i) => (i + 1) * N + x);
const light = (w: World, x: number, y: number): void => w.apply({ type: 'ignite', tiles: [at(w, x, y)] });

describe('požár', () => {
  it('tráva se rozhoří do všech stran a za ohněm zůstane spáleniště', () => {
    const w = flat();
    light(w, 12, 12);
    run(w, 150);
    expect(count(w)).toBeGreaterThan(60);
    expect(burnt(w, 12, 12)).toBe(true);
    const [l, r, u, d] = [count(w, (x) => x < 12), count(w, (x) => x > 12), count(w, (_, y) => y < 12), count(w, (_, y) => y > 12)];
    for (const n of [l, r, u, d]) expect(n).toBeGreaterThan(20);
  });
  it('dlažba, kamenná zeď ani voda oheň nepustí, ani úhlopříčně', () => {
    for (const make of ['road', 'wall', 'water'] as const) {
      const w = make === 'water' ? custom(N, (x, y) => { const d = Math.max(Math.abs(x - 6), Math.abs(y - 12)); return d === 5 || d === 6 ? 0 : 2; }, { water: [{ x: 1, y: 1, w: N - 2, h: N - 2, level: 1.5 }] }) : flat();
      if (make === 'road') w.apply({ type: 'road', tiles: column(12), road: 'kocici' });
      if (make === 'wall') w.apply({ type: 'build', structure: 'wall', tiles: column(12), spec: { kind: 'kamen', thick: 1, high: 1 }, free: true });
      for (let y = 10; y < 15; y++) light(w, 6, y);
      run(w, 220);
      expect(count(w, (x) => x < 11) + (w.fire!.burning), make).toBeGreaterThan(make === 'water' ? 10 : 100);
      expect(count(w, (x) => x > 13), make).toBe(0);
    }
    const w = flat();
    w.apply({ type: 'road', tiles: Array.from({ length: N - 2 }, (_, i) => (i + 1) * N + i + 1), road: 'kocici' });
    light(w, 15, 5);
    run(w, 260);
    expect(count(w, (x, y) => x > y)).toBeGreaterThan(100);
    expect(count(w, (x, y) => x < y)).toBe(0);
  });
  it('kamenná hradba zůstane, její dřevěný ochoz shoří', () => {
    const w = flat();
    w.apply({ type: 'build', structure: 'wall', tiles: column(12), spec: { kind: 'kamen', thick: 0, high: 0, gallery: true }, free: true });
    expect(w.structureAt(12, 12)!.gallery).toBe(true);
    light(w, 12, 12);
    run(w, 120);
    expect(w.structureAt(12, 12)?.type).toBe('wall');
    expect(w.structureAt(12, 12)!.gallery).toBeUndefined();
    expect(w.structureAt(12, 14)!.gallery).toBeUndefined();
    const p = flat();
    p.apply({ type: 'build', structure: 'wall', tiles: column(12), spec: { kind: 'drevo', thick: 0, high: 0 }, free: true });
    light(p, 12, 12);
    run(p, 120);
    expect(p.structureAt(12, 12)).toBeNull();
  });
  it('vítr žene oheň před sebou a jiskry přeskočí i širokou dlažbu', () => {
    const wind = (n: number): World => {
      const w = flat({ climate: { wind: n, windDir: 0 } });
      w.apply({ type: 'road', tiles: [12, 13, 14].flatMap(column), road: 'kocici' });
      // Z trávy jiskry skoro nelétají, ze sena ano.
      for (let y = 3; y < N - 3; y++) w.apply({ type: 'clutter', tile: at(w, 10, y), slot: 4, kind: 'seno' });
      for (let y = 3; y < N - 3; y++) w.apply({ type: 'ignite', tiles: [at(w, 9, y)] });
      run(w, 180);
      return w;
    };
    expect(count(wind(0), (x) => x > 14)).toBe(0);
    expect(count(wind(1), (x) => x > 14)).toBeGreaterThan(0);
    const w = flat({ climate: { wind: 0.5, windDir: 0 } });
    light(w, 12, 12);
    run(w, 60);
    expect(count(w, (x) => x > 12)).toBeGreaterThan(2 * count(w, (x) => x < 12));
  });
  it('živý strom odolá trávě líp než suchý; po ohni zbude zuhelnatělý kmen, ne suché dřevo', () => {
    const w = flat();
    for (let x = 4; x < 20; x++) w.apply({ type: 'replant', trees: [...w.trees.flatMap((l, t) => (l.length ? [[t, l] as [number, typeof l]] : [])), [at(w, x, 12), [{ species: 'dub', size: 3, seed: x, ox: 0, oy: 0, state: x < 12 ? 'dead' : 'alive', wet: 0 }]]] });
    for (let x = 3; x < 21; x++) light(w, x, 9);
    run(w, 100);
    const rows = Array.from({ length: 16 }, (_, i) => w.trees[at(w, i + 4, 12)]![0]!);
    const dead = rows.slice(0, 8).filter((t) => t.burnt).length;
    const live = rows.slice(8).filter((t) => t.burnt).length;
    expect(dead).toBeGreaterThan(5);
    expect(live).toBeLessThan(dead);
    expect(rows.slice(0, 8).filter((t) => t.burnt).every((t) => t.state === 'dead')).toBe(true);
    light(w, 18, 12);
    const x = w.trees[at(w, 18, 12)]![0]!;
    if (!x.burnt) { run(w, 60); expect(w.trees[at(w, 18, 12)]![0]).toMatchObject({ state: 'dead', burnt: true }); }
  });
  it('déšť oheň uhasí, ale až po chvíli; mrholení ho jen zbrzdí', () => {
    const w = flat();
    light(w, 12, 12);
    run(w, 10);
    w.apply({ type: 'climate', change: { rain: 0.001 } });
    run(w, 5);
    expect(w.fire!.burning).toBeGreaterThan(0);
    run(w, 45);
    expect(w.fire!.burning).toBe(0);
    expect(count(w)).toBeLessThan(350);
    const drizzle = flat({ climate: { rain: 0.0003 } });
    light(drizzle, 12, 12);
    run(drizzle, 70);
    const dry = flat();
    light(dry, 12, 12);
    run(dry, 70);
    expect(count(drizzle)).toBeLessThan(count(dry));
  });
  it('záplava uhasí trávu hned, vysoký ochoz ale hoří dál', () => {
    const w = flat();
    w.apply({ type: 'build', structure: 'wall', tiles: [at(w, 12, 12)], spec: { kind: 'kamen', thick: 0, high: 1, gallery: true }, free: true });
    w.apply({ type: 'ignite', tiles: [at(w, 12, 12), at(w, 6, 6)] });
    for (let i = 0; i < w.water.n; i++) if (!w.water.sea[i]) w.water.depth[i] = Math.max(0, 1.3 - w.water.bed[i]!);
    play(w, 1);
    expect(w.fire!.flame[at(w, 6, 6) * LAYERS + GROUND]).toBe(0);
    expect(w.fire!.flame[at(w, 12, 12) * LAYERS + 2]).toBeGreaterThan(0);
  });
  it('dům z hořlavého materiálu vyhoří celý, pole i seno zmizí', () => {
    const w = flat();
    w.apply({ type: 'build', structure: 'house', tiles: [at(w, 12, 12), at(w, 13, 12)], spec: { style: 'vesnicka', material: 'drevo' }, free: true });
    w.apply({ type: 'field', tiles: [at(w, 12, 14), at(w, 12, 15)], crop: 'psenice' });
    w.apply({ type: 'clutter', tile: at(w, 12, 16), slot: 4, kind: 'seno' });
    light(w, 12, 15);
    run(w, 260);
    expect(w.structureAt(12, 12)!.ruined).toBe(true);
    expect(w.structureAt(13, 12)!.ruined).toBe(true);
    expect(w.fields[at(w, 12, 14)]).toBe(0);
    expect([...w.clutter.values()]).toEqual(['ohorele_tramy']);
  });
  it('tráva na spáleništi časem doroste', () => {
    const w = flat();
    light(w, 12, 12);
    run(w, 70);
    w.apply({ type: 'quench', tiles: null });
    const n = count(w);
    expect(n).toBeGreaterThan(0);
    run(w, 330);
    expect(count(w)).toBe(0);
  });
  it('v zimě pod sněhem se tráva nerozhoří', () => {
    const w = flat({ climate: { season: 'winter', temperature: -5 } });
    light(w, 12, 12);
    run(w, 40);
    expect(count(w)).toBeLessThan(3);
  });
  it('uložená hra i mapa hoří dál úplně stejně', () => {
    const w = flat({ climate: { wind: 0.75, windDir: 1 } });
    light(w, 6, 6);
    run(w, 12);
    const back = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    const map = new World(JSON.parse(JSON.stringify(w.toMap('a', 'a', ''))), rules);
    expect(back.fire!.save()).toEqual(w.fire!.save());
    expect(map.fire!.save()).toEqual(w.fire!.save());
    play(w, 10); play(back, 10);
    expect(back.fire!.save()).toEqual(w.fire!.save());
    expect(back.climate).toMatchObject({ wind: 0.75, windDir: 1 });
  });
  it('krok zpět vrátí shořelé i oheň', () => {
    const w = flat();
    w.apply({ type: 'field', tiles: [at(w, 12, 12)], crop: 'psenice' });
    const m = w.mark();
    light(w, 12, 12);
    run(w, 40);
    expect(w.fields[at(w, 12, 12)]).toBe(0);
    w.restore(m);
    expect(w.fields[at(w, 12, 12)]).toBeGreaterThan(0);
    expect(w.fire!.burning).toBe(0);
    expect(count(w)).toBe(0);
  });
  it('vlhkost: jarní, mokrá a pobřežní tráva hoří hůř než vyprahlá', () => {
    const line = (w: World): number => { for (let y = 2; y < N - 2; y++) light(w, 6, y); run(w, 60); return count(w, (x) => x !== 6) + w.fire!.burning; };
    const climate = { ...HOT, wind: 0.5, windDir: 0 };
    const dry = line(flat({ climate }));
    expect(dry).toBeGreaterThan(80);
    expect(line(flat({ climate: { ...climate, temperature: 20 } }))).toBeLessThan(0.75 * dry);
    expect(line(flat({ climate: { ...climate, season: 'spring', temperature: 20 } }))).toBeLessThan(0.1 * dry);
    const wet = flat({ climate });
    wet.water.moisture.set(wet.water.capacity);
    expect(line(wet)).toBeLessThan(0.1 * dry);
  });
  it('kamenný dům chytne od hořící střechy vedle, ne od trávy; vyhoří na trosky, které ještě doutnají', () => {
    const town = (): World => {
      const w = flat({ climate: { temperature: 20 } });
      for (const [x, style] of [[8, 'hradni'], [10, 'mestska'], [12, 'hradni']] as const) for (let k = 0; k < 2; k++) w.apply({ type: 'build', structure: 'house', tiles: [at(w, x, 12), at(w, x + 1, 12)], spec: { style, material: 'kamen' }, free: true });
      return w;
    };
    const w = town();
    light(w, 8, 12);
    let smoulders = false;
    for (let i = 0; i < 150; i++) { run(w, 1); if (w.structureAt(8, 12)!.ruined && w.fire!.flame[at(w, 8, 12) * LAYERS + BUILDING]! > 0) smoulders = true; }
    expect(smoulders).toBe(true);
    for (const x of [8, 10, 12]) expect(w.structureAt(x, 12)!.ruined, String(x)).toBe(true);
    const g = town();
    for (let x = 1; x < N - 1; x++) light(g, x, 15);
    run(g, 200);
    expect(g.structures.some((s) => s?.ruined)).toBe(false);
  });
  it('věž z kamene přijde jen o střechu, palisáda se změní na ohořelé trámy', () => {
    const w = flat();
    w.apply({ type: 'build', structure: 'tower', tiles: [at(w, 6, 6)], spec: { kind: 'kamen', roof: true }, free: true });
    w.apply({ type: 'build', structure: 'wall', tiles: [at(w, 14, 14)], spec: { kind: 'drevo', thick: 0, high: 0 }, free: true });
    expect(w.fire?.fuel(0) ?? []).toHaveLength(0);
    light(w, 6, 6); light(w, 14, 14);
    expect(w.fire!.flame[at(w, 6, 6) * LAYERS + ROOF]).toBeGreaterThan(0);
    run(w, 90);
    expect(w.structureAt(6, 6)).toMatchObject({ type: 'tower', ruined: false, roof: false });
    expect(w.structureAt(14, 14)).toBeNull();
    expect([...w.clutter.values()]).toEqual(['ohorele_tramy']);
  });
  it('požár uložený se třemi vrstvami se přečísluje', () => {
    const w = flat();
    light(w, 5, 5);
    const t = at(w, 5, 5);
    w.fire!.load({ cells: [[t * 3 + 2, 1, 0.5, 9], [t * 3, 1, 0.7, 5]] });
    expect(w.fire!.flame[t * LAYERS + BUILDING]).toBe(0.5);
    expect(w.fire!.flame[t * LAYERS + GROUND]).toBe(0.7);
  });
  it('velký les hoří rychleji, než běží hra', () => {
    const w = new World(loadMap('lesy'), rules);
    w.apply({ type: 'climate', change: { wind: 0.5 } });
    w.apply({ type: 'ignite', tiles: [10, 20, 30].map((y) => at(w, 8, y)) });
    run(w, 30);
    const start = performance.now();
    for (let i = 0; i < 60; i++) w.fire!.step(1 / 3, { rain: 0, snowing: false, temperature: 20, winter: false, wind: 0.5, to: [1, 0] });
    expect((performance.now() - start) / 60).toBeLessThan(40);
    expect(w.fire!.burning + w.fire!.scorched).toBeGreaterThan(20);
  });
});
