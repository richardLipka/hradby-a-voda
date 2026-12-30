import { describe, expect, it } from 'vitest';
import { bandTops, buildLand, growPlants, type LandKind, LANDS, landscapeOf, LIMITS, readLandscape, USES } from '../src/sim/landscape';
import { enlarge, groundOf, landMap, standingOf, tileOfGround } from '../src/sim/mapTools';
import { validateMap, World } from '../src/sim/world';
import { vytvor } from '../src/sit/generator';
import { Krajina } from '../src/sit/krajina';
import { VYCHOZI_DOMY } from '../src/sit/domy';
import { bezStaveb, mestoNaMape } from '../src/sit/mestoNaMape';
import { krajinaNaSit } from '../src/sit/novaKrajina';
import { rules, run, world } from './helpers';

const KINDS = Object.keys(LANDS) as LandKind[];
const g = groundOf(48, 40);

describe('generátor krajiny', () => {
  it.each(KINDS)('%s: stejné nastavení dá stejnou krajinu, jiné semínko jinou, a drží se nejvyšší výšky', (kind) => {
    const l = landscapeOf(kind, 5);
    const a = buildLand(l, g, rules.soils);
    expect(buildLand(l, g, rules.soils)).toEqual(a);
    if (kind !== 'prazdna') expect([...buildLand({ ...l, seed: 6 }, g, rules.soils).levels]).not.toEqual([...a.levels]);
    expect(Math.max(...a.levels)).toBeLessThanOrEqual(Math.max(l.height, l.base) + 1);
    // Každá krajina nechá místo, kde se dá stavět.
    const flat = g.cells.filter((q, i) => !a.wet.has(i) && Math.max(...q.map((p) => a.levels[p]!)) - Math.min(...q.map((p) => a.levels[p]!)) <= 1).length;
    expect(flat / g.cells.length).toBeGreaterThan(['hory', 'fjordy', 'souostrovi'].includes(kind) ? 0.1 : 0.2);
  });
  it.each(KINDS)('%s: každý nabízený posuvník něco změní a krajní hodnoty nic nerozbijí', (kind) => {
    const l = landscapeOf(kind, 3);
    const now = [...buildLand(l, g, rules.soils).levels].join();
    for (const k of USES[kind]) {
      const [lo, hi] = LIMITS[k];
      const ends = [lo, hi].map((v) => { const b = buildLand({ ...l, [k]: v }, g, rules.soils); expect(b.levels.every(Number.isFinite)).toBe(true); return [...b.levels].join(); });
      expect(ends.some((e) => e !== now), k).toBe(true);
    }
  });
  it('podíl moře odpovídá posuvníku', () => {
    const dry = (sea: number): number => g.cells.length - buildLand({ ...landscapeOf('ostrov', 2), sea }, g, rules.soils).wet.size;
    expect(dry(0.1)).toBeGreaterThan(dry(0.4));
    expect(dry(0.4)).toBeGreaterThan(dry(0.75));
  });
  it('cizí zápis se ořízne na smysluplné hodnoty', () => {
    const l = readLandscape({ kind: 'nic', height: 999, sea: 'x', plants: { bands: [{ top: 7, species: ['dub', 3], density: -1 }] } });
    expect([l.kind, l.height, l.sea]).toEqual(['ostrov', 15, landscapeOf('ostrov').sea]);
    expect(l.plants.bands).toEqual([{ top: 1, species: ['dub'], density: 0 }]);
    expect(readLandscape(JSON.parse(JSON.stringify(landscapeOf('sopka', 9))))).toEqual(landscapeOf('sopka', 9));
  });
});

describe('porost podle výškových pásem', () => {
  it.each(['hory', 'pahorkatina', 'udoli', 'ostrov', 'poust'] as const)('%s: každý druh roste jen ve svém pásmu', (kind) => {
    const l = landscapeOf(kind, 4);
    const b = buildLand(l, g, rules.soils);
    const list = growPlants(l.plants, l.seed, l.height, g, b.levels, b.wet, rules.trees);
    expect(list.length).toBeGreaterThan(20);
    const tops = bandTops(l.plants, l.height);
    for (const p of list) {
      expect(b.wet.has(p.cell)).toBe(false);
      const c = g.cells[p.cell]!.map((v) => b.levels[v]!);
      const mid = (Math.min(...c) + Math.max(...c)) / 2;
      const own = l.plants.bands.some((x, i) => x.species.includes(p.species) && mid <= tops[i]! + 0.51 && mid >= (i === 0 ? -9 : tops[i - 1]!) - 0.51);
      expect(own || l.plants.shore.species.includes(p.species), `${p.species} ve výšce ${mid}`).toBe(true);
    }
  });
  it('na rovné mapě v úrovni nula také něco vyroste', () => {
    const l = landscapeOf('ostrov', 2);
    expect(growPlants(l.plants, 2, 2, g, new Int8Array(g.nodes.length), new Set(), rules.trees).length).toBeGreaterThan(100);
  });
  it('nad posledním pásmem nic neroste a vypnutý porost je prázdný', () => {
    const l = landscapeOf('hory', 4);
    const b = buildLand(l, g, rules.soils);
    const plants = { ...l.plants, bands: [{ top: 0.3, species: ['dub'], density: 1 }], shore: { species: [], density: 0 } };
    const list = growPlants(plants, 1, l.height, g, b.levels, b.wet, rules.trees);
    for (const p of list) expect(Math.min(...g.cells[p.cell]!.map((v) => b.levels[v]!))).toBeLessThanOrEqual(1 + 14 * 0.3 + 1);
    expect(growPlants({ ...plants, on: false }, 1, l.height, g, b.levels, b.wet, rules.trees)).toEqual([]);
  });
});

describe('krajina ve hře', () => {
  it.each(KINDS)('%s: vznikne platná klasická mapa i terén křivé sítě', (kind) => {
    const l = landscapeOf(kind, 2);
    const m = landMap(l, 40, 36, rules, 'Zkouška');
    expect(validateMap(m)).toEqual([]);
    const w = new World(m, rules);
    expect(w.units.length).toBe(1);
    expect(w.isLand(Math.floor(w.units[0]!.x), Math.floor(w.units[0]!.y))).toBe(true);
    // Moře je plné hned od začátku a drží klid.
    const before = w.water.volume();
    if (w.sources.length === 0) { run(w, 3); expect(w.water.volume()).toBeCloseTo(before, -1); }
    const net = vytvor({ velikost: 9 });
    const { teren, stromy } = krajinaNaSit(l, net, rules);
    expect(teren.urovne.length).toBe(net.P.length);
    const k = new Krajina(net, rules, teren);
    k.obnovVodu();
    for (const [c, list] of stromy) { expect(net.quads[c]).toBeDefined(); expect(list.length).toBeLessThanOrEqual(3); }
    // Jezera se opravdu napustí a prameny leží na souši.
    for (const c of teren.jezera.keys()) expect(k.mokro(c), 'jezero').toBeGreaterThan(0.1);
    for (const lake of w.lakes) expect(w.depthAt(lake.x + 0.5, lake.y + 0.5), 'jezero na klasické mapě').toBeGreaterThan(0.1);
  });
  it('řeka v údolí doteče od pramene do moře', () => {
    const l = { ...landscapeOf('udoli', 2), count: 0 };
    const w = new World(landMap(l, 32, 32, rules, 'Údolí'), rules);
    expect(w.sources.length).toBe(1);
    run(w, 60);
    expect(w.water.drained).toBeGreaterThan(1);
  });
});

describe('klasická mapa', () => {
  it('jezero, vysušení a nové napuštění jdou vrátit i uložit', () => {
    const w = new World(landMap({ ...landscapeOf('jezera', 3), count: 1 }, 32, 32, rules, 'Jezero'), rules);
    const l = w.lakes[0]!;
    const t = w.tile(l.x, l.y);
    const at = (x = w): number => x.depthAt(l.x + 0.5, l.y + 0.5);
    const full = at();
    const before = w.mark();
    w.apply({ type: 'drain', tile: t });
    expect([at(), w.lakes.length]).toEqual([0, 0]);
    const dry = w.mark();
    w.restore(before);
    expect(at()).toBeCloseTo(full, 4);
    w.restore(dry);
    expect(at()).toBe(0);
    w.apply({ type: 'lake', tile: t, level: null });
    expect(at()).toBeCloseTo(full, 2);
    expect(World.load(JSON.parse(JSON.stringify(w.save())), rules).lakes).toEqual(w.lakes);
    w.apply({ type: 'refill', empty: true });
    expect(w.water.volume()).toBe(0);
  });
  it('zvětšením se nic nepohne a uvnitř zůstane všechno', () => {
    for (const id of ['mosty', 'nadrz', 'zahrady'] as const) {
      const w = world(id);
      const old = w.toMap('x', 'x', '');
      const big = enlarge(old, { west: 3, north: 2, east: 4, south: 5 });
      expect(validateMap(big)).toEqual([]);
      const b = new World(big, rules);
      expect([b.w, b.h]).toEqual([w.w + 7, w.h + 7]);
      const count = (x: World): number[] => [x.structures.filter(Boolean).length, x.viaducts.length, x.trees.flat().length, x.roads.filter((r) => r > 0).length, x.clutter.size, x.fences.size, x.sources.length];
      expect(count(b)).toEqual(count(w));
      for (let y = 1; y < w.h; y++) for (let x = 1; x < w.w; x++) expect(b.vertexHeight(x + 3, y + 2)).toBe(w.vertexHeight(x, y));
      w.structures.forEach((s, t) => { if (s) expect(b.structures[b.tile((t % w.w) + 3, Math.floor(t / w.w) + 2)]?.type).toBe(s.type); });
      // Okraj, který býval mořem, je teď země.
      expect(b.vertexHeight(3, 10)).toBe(w.vertexHeight(1, 8));
    }
  });
  it('město se rozvrhne na suché zemi, má hradby s branou a jde zase zbourat', () => {
    const w = new World(landMap(landscapeOf('pahorkatina', 3), 44, 44, rules, 'Kopce'), rules);
    const m = mestoNaMape(w, VYCHOZI_DOMY, { zastavba: 'mestska', material: 'smes', opevneni: 'kamen', ulice: 'kocici' }, 3)!;
    expect(validateMap(m)).toEqual([]);
    const t = new World(m, rules);
    const of = (type: string): number => t.structures.filter((s) => s?.type === type).length;
    expect(of('house')).toBeGreaterThan(20);
    expect(of('wall')).toBeGreaterThan(40);
    expect(of('gate')).toBeGreaterThan(0);
    expect(of('tower')).toBeGreaterThan(3);
    expect(t.roads.filter((r) => r > 0).length).toBeGreaterThan(30);
    t.structures.forEach((s, i) => { if (s) expect(t.trees[i]).toEqual([]); });
    const empty = new World(bezStaveb(t), rules);
    expect(empty.structures.filter(Boolean).length + empty.roads.filter((r) => r > 0).length).toBe(0);
  });
  it('osázení vymění rostliny a stavby nechá být', () => {
    const w = world('domy');
    const s = standingOf(w);
    const l = landscapeOf('ostrov', 2);
    const plants = growPlants(l.plants, 2, s.height, s.ground, s.levels, s.wet, rules.trees, s.free);
    for (const p of plants) expect(w.structures[tileOfGround(w.w, p.cell)]).toBeNull();
  });
});
