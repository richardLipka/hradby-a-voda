import { describe, expect, it } from 'vitest';
import { outerCorner } from '../src/render/gates';
import { segOf, windowAt } from '../src/render/houseParts';
import { outline } from '../src/render/houseModel';
import { structuresGeometry } from '../src/render/structureModels';
import { quayModel, raceSide, rotorModel, sailsModel, sitesOf, wheelFrame, wheelModel } from '../src/render/works';
import { boatOf } from '../src/render/boats';
import { poolsOf } from '../src/render/clutterView';
import { CENTER, clutterProblem, slotKey } from '../src/sim/clutter';
import { flumes } from '../src/render/works';
import { MeshBuilder } from '../src/render/meshBuilder';
import { bankAt, craftOf, craftsOf, craftText, isBuilt, matches, type Race, raceTo, raceWet, waterStyle } from '../src/sim/crafts';
import { readFileSync } from 'node:fs';
import { frontKey, waterfront } from '../src/sim/waterfront';
import { unitTiles } from '../src/sim/houses';
import { type MapFile, World } from '../src/sim/world';
import { custom, loadMap, rules, run } from './helpers';
import { at, flat, put, type S } from './houseHelpers';

const [K, C, H, D] = ['kamen', 'cihla', 'hrazdeni', 'drevo'];
/** Rovina ve výšce 4 s korytem x = 7 až 9; západní a východní zeď domu na svahu stojí rovnou ve vodě. */
const trough = (structures: S[], extra: Partial<MapFile> = {}): World => custom(18, (x, y) => (x >= 7 && x <= 9 && y >= 2 && y <= 16 ? 2 : 4), { structures, water: [{ x: 6, y: 1, w: 4, h: 16, level: 3.2 }], ...extra });
const block = (style: string, f: string[], x0: number, y0: number, x1: number, y1: number, more: object = {}): S[] => { const out: S[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = at(x, y, style, f); out.push({ ...o, house: { ...o.house!, ...more } }); } return out; };
const shores = (w: World): string[] => w.structures.flatMap((s, t) => (s?.house?.shore ?? []).map((e) => `${t % w.w},${Math.floor(t / w.w)}:${e.d}${e.kind}`));
const finite = (m: MeshBuilder): boolean => { const p = m.build().getAttribute('position').array; return p.length > 0 && [...p].every(Number.isFinite); };

describe('vodní mlýn', () => {
  it('vznikne z většího vesnického domu u proudu, u stojaté vody a z malého domu ne', () => {
    const still = trough(block('vesnicka', [K], 9, 6, 10, 7));
    run(still, 4);
    expect(shores(still)).toEqual([]);
    const flowing = { sources: [{ x: 7, y: 3, rate: 1.5 }, { x: 8, y: 3, rate: 1.5 }] };
    const w = custom(18, (x, y) => (x >= 7 && x <= 9 && y >= 2 ? 2 : 4), { structures: block('vesnicka', [K], 9, 6, 10, 7), water: [{ x: 6, y: 1, w: 4, h: 16, level: 2.8 }], ...flowing });
    run(w, 12);
    expect(shores(w).length).toBe(1);
    expect(shores(w)[0]).toMatch(/^9,[67]:2kolo$/);
    expect(craftOf(w, 10, 7)).toBe('vodni_mlyn');
    const small = custom(18, (x, y) => (x >= 7 && x <= 9 && y >= 2 ? 2 : 4), { structures: block('vesnicka', [K], 9, 6, 10, 6), water: [{ x: 6, y: 1, w: 4, h: 16, level: 2.8 }], ...flowing });
    run(small, 12);
    expect(shores(small)).toEqual([]);
  });
  it('vybraný mlýn stačí jakákoli voda, „žádné“ ho zruší a kolo přežije uložení i vyschnutí', () => {
    const w = trough(block('vesnicka', [K], 9, 6, 10, 6));
    w.apply({ type: 'dress', tiles: [w.tile(9, 6)], craft: 'vodni_mlyn' });
    run(w, 2);
    expect(shores(w)).toEqual(['9,6:2kolo']);
    for (const o of [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)]) { expect(o.structures).toEqual(w.structures); expect(craftOf(o, 9, 6)).toBe('vodni_mlyn'); }
    w.water.depth.fill(0);
    run(w, 2);
    expect(shores(w)).toEqual(['9,6:2kolo']);
    w.apply({ type: 'dress', tiles: [w.tile(9, 6)], craft: 'zadne' });
    run(w, 2);
    expect(shores(w)).toEqual([]);
  });
});

describe('větrný mlýn a řemesla', () => {
  const mill = (style: string, low: string, extra: S[] = []): World => flat([at(6, 6, style, [low, low === K ? D : 'hlina']), at(7, 6, style, [H]), at(7, 7, style, [H]), ...extra]);
  it('větrný mlýn potřebuje věž s kamenným přízemím a volno kolem', () => {
    expect(craftOf(mill('vesnicka', K), 7, 7)).toBe('vetrny_mlyn');
    expect(craftOf(mill('poustni_vesnice', C), 7, 7)).toBe('vetrny_mlyn');
    expect(craftOf(mill('vesnicka', C), 7, 7)).toBeNull();
    expect(craftOf(mill('vesnicka', K, [at(9, 6, 'vesnicka', [H])]), 7, 7)).toBeNull();
    expect(craftOf(mill('vesnicka', K, [at(11, 6, 'vesnicka', [H])]), 7, 7)).toBe('vetrny_mlyn');
  });
  it('kovárna, hrnčíř a stodola vzniknou podle materiálu, dvě kovárny vedle sebe ne', () => {
    const w = flat([...block('vesnicka', [K], 2, 5, 3, 5), ...block('vesnicka', [K], 6, 5, 7, 5), ...block('vesnicka', [C], 9, 5, 10, 5), ...block('vesnicka', [D], 12, 4, 13, 5)]);
    expect([2, 9].map((x) => craftOf(w, x, 5))).toEqual([null, null]);
    w.apply({ type: 'road', tiles: Array.from({ length: 13 }, (_, i) => w.tile(2 + i, 6)), road: 'pesina' });
    expect([2, 6, 9, 12].map((x) => craftOf(w, x, 5))).toEqual(['kovarna', null, 'hrncir', 'stodola']);
  });
  it('řemeslo platí jen ve své zástavbě a nový čtverec ho převezme', () => {
    const w = flat();
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(5, 5)], free: true, spec: { style: 'vesnicka', material: H, craft: 'kolar' } });
    put(w, 6, 5, 'vesnicka', H);
    expect(craftOf(w, 6, 5)).toBe('kolar');
    w.apply({ type: 'dress', tiles: [w.tile(5, 5)], craft: 'pekar' });
    expect(craftOf(w, 5, 5)).toBe('kolar');
    w.apply({ type: 'dress', tiles: [w.tile(5, 5)], craft: null });
    expect(craftOf(w, 5, 5)).toBeNull();
  });
  it('každé řemeslo změní vzhled domu a dá se nakreslit v obou krajích', () => {
    for (const [id, r] of Object.entries(rules.houses.crafts)) for (const style of r.rank === 'village' ? ['vesnicka', 'poustni_vesnice'] : ['mestska', 'poustni']) {
      const of = (craft: string): Float32Array => structuresGeometry(flat(block(style, [K], 5, 5, 7, 5, { craft }))).getAttribute('position').array as Float32Array;
      const p = of(id);
      expect(p.every(Number.isFinite), id).toBe(true);
      if (id !== 'vodni_mlyn') expect(p.length, `${id} ${style}`).not.toBe(of('zadne').length);
    }
  });
});

describe('každé řemeslo má jinou stavbu', () => {
  const crafts = Object.entries(rules.houses.crafts);
  it('stavba vyhoví nejvýš jednomu pravidlu se stejným okolím', () => {
    // Všechny kombinace materiálů, pater a velikostí, které jdou postavit.
    const mats = ['kamen', 'cihla', 'hlina', 'hrazdeni', 'drevo'];
    const seen = new Set<string>();
    for (const rank of ['village', 'town'] as const) for (const ground of mats) for (const upper of mats) for (let n = 1; n <= (rank === 'village' ? 2 : 4); n++) for (let size = 1; size <= 6; size++) {
      const tiles = Array.from({ length: size }, (_, i): [number, number] => [i, 0]);
      const w = { structureAt: () => ({ house: { floors: [ground, ...Array(n - 1).fill(upper)] } }) } as unknown as World;
      const hit = crafts.filter(([, c]) => c.rank === rank && c.when && matches(w, tiles, c.when));
      for (const near of ['cesta', 'voda', 'brana']) expect(hit.filter(([, c]) => c.when!.near === near).length, `${rank} ${near} ${ground}/${upper} ${n}p ${size}č: ${hit.map(([id]) => id)}`).toBeLessThan(2);
      for (const [id] of hit) seen.add(id);
    }
    expect([...seen].sort()).toEqual(crafts.map(([id]) => id).sort());
  });
  it('městská řemesla vzniknou podle stavby', () => {
    const road = Array.from({ length: 16 }, (_, i) => i);
    const of = (f: string[], tiles: number, extra: S[] = []): string | null => {
      // Štít si pověsí jen část domů, proto se zkouší víc čísel domu.
      for (let unit = 1; unit < 40; unit++) {
        const w = flat([...block('mestska', f, 3, 5, 2 + tiles, 5, { big: true, unit }), ...extra]);
        w.apply({ type: 'road', tiles: road.map((x) => w.tile(x + 1, 6)), road: 'pesina' });
        const id = craftOf(w, 3, 5);
        if (id) return id;
      }
      return null;
    };
    expect([of([K, C], 4), of([K, C, C], 2), of([C, H, H], 2), of([K, H], 3), of([K, C], 2), of([C, H], 2), of([H], 2), of([C], 2)]).toEqual(['hostinec', 'lekarnik', 'krejci', 'vinar', 'zamecnik', 'pekar', 'svec', 'lazebnik']);
    expect(of([K, C], 2, [{ type: 'gate', x: 7, y: 6 } as S])).toBe('podkovar');
  });
  it('koželuh, bednář, barvíř a kolář se poznají sami', () => {
    const w = trough(block('vesnicka', [K, D], 9, 6, 10, 6));
    run(w, 2);
    expect(shores(w)).toEqual(['9,6:2lavka']);
    expect(craftOf(w, 10, 6)).toBe('kozeluh');
    for (const o of [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)]) { expect(o.structures).toEqual(w.structures); expect(shores(o)).toEqual(['9,6:2lavka']); }
    const v = flat([...block('vesnicka', [K, D], 2, 5, 3, 5), ...block('vesnicka', [C, H], 6, 5, 7, 5), ...block('vesnicka', [D], 10, 5, 11, 5)]);
    v.apply({ type: 'road', tiles: Array.from({ length: 13 }, (_, i) => v.tile(2 + i, 6)), road: 'pesina' });
    expect([2, 6, 10].map((x) => craftOf(v, x, 5))).toEqual(['bednar', 'barvir', 'kolar']);
  });
  it('žádná dvě řemesla nedají stejně vypadající dům', () => {
    for (const [rank, style] of [['village', 'vesnicka'], ['village', 'poustni_vesnice'], ['town', 'mestska'], ['town', 'poustni']] as const) {
      const looks = crafts.filter(([id, c]) => c.rank === rank && id !== 'vodni_mlyn').map(([craft]) => structuresGeometry(flat(block(style, [K, D], 5, 5, 6, 5, { craft, unit: 7 }))).getAttribute('position').array.join());
      expect(new Set(looks).size, style).toBe(looks.length);
    }
  });
  it('pravidla v dokumentaci odpovídají datům', () => {
    const doc = readFileSync('docs/remesla.md', 'utf8');
    for (const [, c] of crafts) expect(doc).toContain(`| ${c.name} | ${craftText(rules, c)} | ${c.look} |`);
  });
});

describe('náhon', () => {
  /** Koryto s vodopádem: do y = 4 leží voda o dva stupně výš než u mlýna na y = 10. */
  const falls = (high = true): World => custom(18, (x, y) => (x >= 7 && x <= 9 ? (high && y <= 4 ? 5 : 2) : high && y <= 4 ? 7 : 4), { structures: block('vesnicka', [K], 9, 10, 10, 10, { craft: 'vodni_mlyn' }), water: [{ x: 6, y: 0, w: 4, h: 5, level: 5.8 }, { x: 6, y: 5, w: 4, h: 12, level: 3.2 }], sources: [{ x: 8, y: 1, rate: 0.6 }] });
  const races = (w: World): Race[] => w.structures.flatMap((s) => (s?.house?.shore ?? []).flatMap((e) => (isBuilt(e.race) ? [e.race] : [])));
  const dry = (w: World): void => { w.sources.length = 0; w.water.depth.fill(0); w.water.qx.fill(0); w.water.qy.fill(0); };
  it('vede proti proudu k první vodě, která je výš než kolo', () => {
    const w = falls();
    run(w, 30);
    const site = sitesOf(w).find((o) => o.kind === 'kolo')!;
    const [race] = races(w);
    expect(race!.path[0]![1]).toBeCloseTo(10.5);
    expect(race!.path.every(([x]) => Math.abs(x - race!.path[0]![0]) < 1e-6)).toBe(true);
    expect(race!.path.at(-1)![1]).toBeLessThan(6);
    expect(race!.path.at(-1)![2]).toBeGreaterThan(race!.path[0]![2]);
    expect(raceSide(site, race!)).not.toBe(0);
    const m = new MeshBuilder();
    wheelFrame(m, w, site, race!.gap, race!.level, 1, true);
    flumes(m, w, [{ race: race!, wet: true, spill: 2 }]);
    expect(finite(m)).toBe(true);
    expect(raceTo(w, site.x, site.y, site.d, 99)).toBeNull();
    // Stavba napříč korytem náhon přeruší.
    for (const x of [6, 7, 8, 9]) put(w, x, 7, 'vesnicka', H);
    run(w, 2);
    for (const r of races(w)) expect(r.path.every(([x, y]) => !w.structureAt(Math.floor(x), Math.floor(y)))).toBe(true);
  });
  it('hotový náhon zůstane i bez vody a přečká uložení', () => {
    const w = falls();
    run(w, 30);
    const before = JSON.stringify(races(w));
    expect(races(w).map((r) => raceWet(w, r))).toEqual([true]);
    dry(w);
    run(w, 5);
    expect(JSON.stringify(races(w))).toBe(before);
    expect(races(w).map((r) => raceWet(w, r))).toEqual([false]);
    for (const o of [World.load(JSON.parse(JSON.stringify(w.save())), rules), new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules)]) expect(JSON.stringify(races(o))).toBe(before);
  });
  it('druhý náhon se napojí na první a nekříží ho', () => {
    const w = falls();
    for (const y of [13, 14]) for (const x of [9, 10]) { put(w, x, y, 'vesnicka', K); w.structureAt(x, y)!.house!.craft = 'vodni_mlyn'; }
    run(w, 45);
    const list = races(w);
    expect(list).toHaveLength(2);
    const [a, b] = list.sort((p, q) => p.path.length - q.path.length) as [Race, Race];
    expect(b.path.at(-1)).toEqual(a.path.at(-1));
    // Od společného místa dál jde o tutéž trasu.
    const key = (p: number[]): string => `${Math.floor(p[0]!)},${Math.floor(p[1]!)}`;
    const shared = b.path.findIndex((p) => a.path.some((q) => key(p) === key(q)));
    expect(shared).toBeGreaterThan(0);
    const from = a.path.findIndex((q) => key(q) === key(b.path[shared]!));
    expect(b.path.slice(shared)).toEqual(a.path.slice(from));
    for (let i = 1; i < b.path.length; i++) expect(b.path[i]![2]).toBeGreaterThanOrEqual(b.path[i - 1]![2] - 0.006);
  });
  it('v rovině náhon není a noria ho nemá nikdy', () => {
    const w = falls(false);
    run(w, 30);
    expect(races(w)).toEqual([]);
  });
});

describe('sloh domů u vody', () => {
  it('kámen s hrázděním jsou Benátky, cihly sever', () => {
    const of = (style: string, f: string[]): string | null => { const w = trough(block(style, f, 9, 6, 10, 7, { big: true })); run(w, 2); expect(structuresGeometry(w).getAttribute('position').array.every(Number.isFinite)).toBe(true); return waterStyle(w, unitTiles(w, 9, 6)); };
    expect([[K, H, H], [K, H], [K, K]].map((f) => of('mestska', f))).toEqual(['benatky', 'benatky', 'benatky']);
    expect([[K, C, C], [C, C]].map((f) => of('mestska', f))).toEqual(['sever', 'sever']);
    expect(of('mestska', [C, H])).toBe('prosty');
    expect([of('poustni', [K, H]), of('poustni', [C, C])]).toEqual(['benatky', 'arab']);
    expect(waterStyle(flat(block('mestska', [C, C], 4, 5, 6, 6, { big: true })), [[4, 5]])).toBeNull();
  });
});

describe('rybník a věci na vodě', () => {
  const pond = (structures: S[]): World => custom(18, (x, y) => (x >= 8 && x <= 12 && y >= 7 && y <= 11 ? 2 : 4), { structures, water: [{ x: 7, y: 6, w: 6, h: 6, level: 3.4 }] });
  it('u vesnice dostane rybník jedno molo s pramicí a uloží se', () => {
    const w = pond([...block('vesnicka', [H], 4, 8, 5, 8), ...block('vesnicka', [H], 4, 12, 5, 12)]);
    run(w, 30);
    const piers = shores(w).filter((s) => s.includes('rybnik'));
    expect(piers).toHaveLength(1);
    expect(sitesOf(w).filter((o) => o.kind === 'rybnik')).toHaveLength(1);
    const o = World.load(JSON.parse(JSON.stringify(w.save())), rules);
    expect(o.structures).toEqual(w.structures);
    const lone = pond([]);
    run(lone, 12);
    expect(shores(lone)).toEqual([]);
  });
  it('loď jde jen na vodu a stan jen na souš', () => {
    const w = pond([]);
    expect(clutterProblem(w, 'gondola', 9, 9, CENTER)).toBeNull();
    expect(clutterProblem(w, 'gondola', 3, 3, CENTER)).not.toBeNull();
    expect(clutterProblem(w, 'stan_acko', 9, 9, CENTER)).not.toBeNull();
    expect(clutterProblem(w, 'stan_acko', 3, 3, CENTER)).toBeNull();
    w.apply({ type: 'clutter', tile: w.tile(9, 9), slot: CENTER, kind: 'gondola' });
    run(w, 1);
    expect(World.load(JSON.parse(JSON.stringify(w.save())), rules).clutter).toEqual(w.clutter);
  });
  it('čtyři arabské stany do čtverce jsou jurta, jiný tvar velký stan; molo má jednu lávku', () => {
    const w = pond([]);
    const put4 = (kind: string, list: [number, number][]): Map<number, string> => new Map(list.map(([x, y]) => [slotKey(w, x, y, CENTER), kind]));
    const yurt = [...poolsOf(w, put4('stan_arab', [[2, 2], [3, 2], [2, 3], [3, 3]])).values()];
    expect(yurt.every((p) => p.round)).toBe(true);
    expect(yurt.filter((p) => p.center)).toHaveLength(1);
    const row = [...poolsOf(w, put4('stan_arab', [[2, 2], [3, 2], [4, 2], [5, 2]])).values()];
    expect(row.some((p) => p.round)).toBe(false);
    expect(row.filter((p) => p.door !== undefined)).toHaveLength(1);
    expect([...poolsOf(w, put4('molo_prkna', [[7, 9], [8, 9]])).values()].filter((p) => p.bank !== undefined)).toHaveLength(1);
  });
});

describe('průčelí nad vodou', () => {
  const made = (unit: number, n: number, size = 3): World => { const w = trough(block('mestska', [K, ...Array(n - 1).fill(H)], 9, 6, 10, 5 + size, { big: true, unit })); run(w, 1.5); return w; };
  it('arkády, arkýře, balkony i jeřáby vznikají náhodně, arkády jen u větších domů', () => {
    const count = { arcade: 0, crane: 0, oriel: 0, balcony: 0, none: 0 };
    for (let unit = 1; unit <= 24; unit++) {
      const w = made(unit, 3);
      const fronts = [...waterfront(w, unitTiles(w, 9, 6)).values()];
      expect(fronts.length).toBeGreaterThan(2);
      for (const f of fronts) for (const k of [0, 1, 2]) { if (f.crane >= 0) expect(f.balcony(k) && f.oriel === k).toBe(false); }
      expect(fronts.filter((f) => f.crane >= 0).length).toBeLessThan(2);
      count.arcade += Number(fronts.some((f) => f.arcade > 0)); count.crane += Number(fronts.some((f) => f.crane >= 0)); count.oriel += Number(fronts.some((f) => f.oriel >= 0));
      count.balcony += Number(fronts.some((f) => f.balcony(2))); count.none += Number(fronts.every((f) => f.arcade === 0));
      const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
      expect(p.every(Number.isFinite)).toBe(true);
    }
    for (const [k, v] of Object.entries(count)) { expect(v, k).toBeGreaterThan(2); expect(v, k).toBeLessThan(24); }
    for (let unit = 1; unit <= 8; unit++) { const w = trough(block('mestska', [K, H, H], 9, 6, 9, 7, { unit })); run(w, 1.5); for (const f of waterfront(w, unitTiles(w, 9, 6)).values()) expect(f.arcade).toBe(0); }
  }, 30000);
  it('vesnický dům, dům bez vody a kůlna nic takového nemají', () => {
    expect(waterfront(flat(block('mestska', [K, C, C], 4, 5, 6, 6, { big: true })), [[4, 5]]).size).toBe(0);
    const w = trough(block('vesnicka', [K], 9, 6, 10, 7));
    run(w, 1.5);
    expect(waterfront(w, unitTiles(w, 9, 6)).size).toBe(0);
  });
  it('schody k vodě začínají až před arkádou', () => {
    for (let unit = 1; unit <= 24; unit++) {
      const w = made(unit, 3);
      for (const o of sitesOf(w)) expect(o.lead > 0).toBe((waterfront(w, unitTiles(w, o.x, o.y)).get(frontKey(o.x, o.y, o.d))?.arcade ?? 0) > 0);
    }
  }, 30000);
});

describe('domy na vodě', () => {
  it('městský dům na kraji vody dostane molo, vesnický ani dům se zákazem dveří ne', () => {
    for (const style of ['mestska', 'poustni']) {
      const w = trough(block(style, [K, C], 9, 6, 10, 7, { big: true }));
      run(w, 2);
      expect(shores(w)).toEqual(['9,6:2molo']);
      const m = new MeshBuilder();
      const [site] = sitesOf(w);
      const b = bankAt(w, 9, 6, 2)!;
      expect(b.gap).toBeLessThan(0.01);
      expect(quayModel(m, w, site!, b.gap, b.level) === null || finite(m)).toBe(true);
      expect(finite(m)).toBe(true);
      w.apply({ type: 'houseDoor', tile: w.tile(9, 6), side: 2, floor: 0, kind: 'zadne' });
      w.apply({ type: 'houseDoor', tile: w.tile(9, 7), side: 2, floor: 0, kind: 'zadne' });
      run(w, 2);
      expect(shores(w)).toEqual([]);
    }
  });
  it('když se před vchodem postaví dům, molo zmizí', () => {
    const w = trough(block('mestska', [K, C], 9, 6, 10, 6));
    run(w, 2);
    expect(shores(w).length).toBe(1);
    put(w, 8, 6, 'vesnicka', H);
    run(w, 2);
    expect(shores(w)).toEqual([]);
  });
  it('kola, lopatky, lodě a uložení kola mají konečnou geometrii', () => {
    for (const m of [wheelModel(true), wheelModel(false), sailsModel(), rotorModel(), ...(['benatky', 'sever', 'arab', 'prosty'] as const).map((s) => boatOf(s, 1))]) expect(finite(m)).toBe(true);
    const w = trough(block('vesnicka', [K], 9, 6, 10, 6, { craft: 'vodni_mlyn' }));
    run(w, 2);
    const [site] = sitesOf(w);
    for (const desert of [true, false]) for (const up of [-1, 1] as const) { const m = new MeshBuilder(); wheelFrame(m, w, { ...site!, desert }, 0, 1.6, up); expect(finite(m)).toBe(true); }
  });
  it('ukázková mapa má všechno, co slibuje', () => {
    const w = new World(loadMap('mlyny'), rules);
    run(w, 20);
    const crafts = new Set([...craftsOf(w).of.values()]);
    for (const id of ['vodni_mlyn', 'vetrny_mlyn', 'kovarna', 'hrncir', 'stodola', 'kolar', 'bednar', 'kozeluh', 'barvir']) expect(crafts, id).toContain(id);
    const sites = sitesOf(w);
    for (const kind of ['kolo', 'molo', 'vitr']) for (const desert of [true, false]) expect(sites.some((s) => s.kind === kind && s.desert === desert), `${kind} ${desert}`).toBe(true);
    expect(sites.filter((s) => s.kind === 'kolo').every((s) => Math.hypot(...bankAt(w, s.x, s.y, s.d)!.flow) > 0.05)).toBe(true);
  });
});

describe('okna u nároží', () => {
  /** Kolik je na jižní zdi ve výšce okna svislých pruhů skla: počítá se podle barev tabulek. */
  const panes = (tiles: number): number[] => {
    const w = flat(block('vesnicka', [H], 4, 5, 3 + tiles, 5, { craft: 'zadne', plaster: 'vapno' }));
    const g = structuresGeometry(w);
    const [p, c] = [g.getAttribute('position').array, g.getAttribute('color').array];
    const m = new MeshBuilder();
    windowAt(m, segOf(0, 0, 1, 0, 0, 1), 'shutters', 0, 0.5, 0, 0.2, null);
    const found = new Set<number>();
    for (let i = 0; i < p.length; i += 9) {
      const z = p[i + 2]!;
      const [r, , b] = [c[i]!, c[i + 1]!, c[i + 2]!];
      if (z < 5.82 || z > 5.95 || b >= 0.07 || b <= r || r > 0.05) continue;
      found.add(Math.round((Math.min(p[i]!, p[i + 3]!, p[i + 6]!) + Math.max(p[i]!, p[i + 3]!, p[i + 6]!)) * 5));
    }
    return [...found].map((v) => v / 10).sort((a, b) => a - b);
  };
  it('dlouhá zeď nemá na nárožních čtvercích okno, krátká ho má dál od rohu', () => {
    const long = panes(4);
    expect(long.length).toBeGreaterThan(0);
    expect(long.every((x) => x > 5 && x < 7)).toBe(true);
    const short = panes(2);
    // Vedle dveří zbude jen okno dál od rohu, druhý čtverec ho má uprostřed.
    expect(short).toEqual([4.7, 5.5]);
  });
  it('nároží se pozná jen na volných rozích', () => {
    const w = flat(block('vesnicka', [H], 4, 5, 6, 5));
    const segs = outline(w, [[4, 5], [5, 5], [6, 5]], 0, 0.17);
    expect(segs.filter((s) => s.d === 1).map((s) => [outerCorner(segs, s, true), outerCorner(segs, s, false)])).toEqual([[true, false], [false, false], [false, true]]);
  });
});

describe('řemeslo v podloubí a v přízemní lodžii', () => {
  const town = Object.entries(rules.houses.crafts).filter(([, c]) => c.rank === 'town').map(([id]) => id);
  const yard = ['kovarna', 'hrncir', 'kolar', 'bednar', 'kozeluh', 'barvir'];
  const house = (style: string, f: string[], craft: string | undefined, cuts: [number, number][], x1 = 7): World => {
    const w = custom(16, () => 1, { structures: block(style, f, 5, 5, x1, 6, { unit: 900, ...(craft ? { craft } : {}) }) });
    for (const [x, y] of cuts) w.apply({ type: 'cut', tile: w.tile(x, y), floor: 0, on: true, extras: [] });
    return w;
  };
  const points = (w: World): [number, number, number][] => { const p = structuresGeometry(w).getAttribute('position').array; expect([...p].every(Number.isFinite)).toBe(true); return Array.from({ length: p.length / 3 }, (_, i) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]); };
  const inBox = (w: World, x0: number, x1: number, z0: number, z1: number): number => points(w).filter(([x, y, z]) => x > x0 && x < x1 && z > z0 && z < z1 && y > w.ground(6.5, 6.5) + 0.07 && y < w.ground(6.5, 6.5) + 0.55).length;

  it.each([...town.map((c) => ['mestska', c]), ...town.map((c) => ['poustni', c]), ...yard.map((c) => ['vesnicka', c]), ...yard.map((c) => ['poustni_vesnice', c])])('%s, %s: pracuje se uvnitř lodžie a ne venku', (style, craft) => {
    const plain = house(style, [K, K], 'zadne', [[6, 6]]);
    const w = house(style, [K, K], craft, [[6, 6]]);
    expect(craftOf(w, 6, 6)).toBe(craft);
    expect(inBox(w, 6.1, 6.9, 6.06, 6.8)).toBeGreaterThan(inBox(plain, 6.1, 6.9, 6.06, 6.8) + 20);
    // Před domem ani vedle něj nic nepřibylo; štít visí výš, sušené kůže a látky v patře taky.
    for (const box of [[4, 8.9, 7.05, 8], [4, 8.9, 4, 4.95], [3.9, 4.95, 4, 8], [8.05, 9, 4, 8]] as const) if (craft !== 'barvir') expect(inBox(w, box[0], box[1], box[2], box[3])).toBeLessThanOrEqual(inBox(plain, box[0], box[1], box[2], box[3]));
  });
  it('dům celý na sloupech má v lodžii dílnu i dveře', () => {
    const w = house('mestska', [K, H], 'svec', [[5, 6], [6, 6], [7, 6], [5, 5], [7, 5]]);
    expect(points(w).length).toBeGreaterThan(0);
    expect(inBox(w, 5.1, 7.9, 5.1, 6.9)).toBeGreaterThan(inBox(house('mestska', [K, H], 'zadne', [[5, 6], [6, 6], [7, 6], [5, 5], [7, 5]]), 5.1, 7.9, 5.1, 6.9));
  });
  it.each(town)('%s: v podloubí je ve výklenku, průchod i náměstí před pilíři zůstanou volné', (craft) => {
    const make = (c: string): World => { const w = house('mestska', [K, H], c, []); w.apply({ type: 'road', tiles: Array.from({ length: 20 }, (_, i) => w.tile(4 + (i % 5), 7 + Math.floor(i / 5))), road: 'kocici' }); return w; };
    const [w, plain] = [make(craft), make('zadne')];
    expect(inBox(w, 5, 8, 6.28, 6.58)).toBeGreaterThan(inBox(plain, 5, 8, 6.28, 6.58) + 20);
    expect(inBox(w, 4, 9, 7.02, 8)).toBeLessThanOrEqual(inBox(plain, 4, 9, 7.02, 8));
    // Průchod: pás podél pilířů, kterým se chodí.
    expect(inBox(w, 5.1, 7.9, 6.72, 6.85)).toBeLessThanOrEqual(inBox(plain, 5.1, 7.9, 6.72, 6.85));
  });
});
