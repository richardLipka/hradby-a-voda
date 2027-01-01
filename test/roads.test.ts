import { describe, expect, it } from 'vitest';
import { roadGeometry } from '../src/render/roadModel';
import { structuresGeometry } from '../src/render/structureModels';
import { Walker } from '../src/render/walker';
import { housePlan, planKey } from '../src/sim/housePlan';
import { unitTiles } from '../src/sim/houses';
import { roadAt, roadLinks, SQUARE, STREET, townGround } from '../src/sim/roads';
import { validateRules } from '../src/sim/rules';
import { validateMap, World } from '../src/sim/world';
import { at, flat, put, type S, shaped, sides, tops } from './houseHelpers';
import { mapIds, loadMap, rules, world } from './helpers';

const lay = (w: World, road: string | null, ...list: [number, number][]): void => w.apply({ type: 'road', tiles: list.map(([x, y]) => w.tile(x, y)), road });
const area = (x0: number, y0: number, x1: number, y1: number): [number, number][] => Array.from({ length: (x1 - x0 + 1) * (y1 - y0 + 1) }, (_, i) => [x0 + (i % (x1 - x0 + 1)), y0 + Math.floor(i / (x1 - x0 + 1))]);
const on = (w: World, x: number, y: number): number[] => roadLinks(w, x, y).flatMap((v, d) => (v ? [d] : []));
const again = (w: World): World => World.load(JSON.parse(JSON.stringify(w.save())), rules);

describe('cesty', () => {
  it('navazují jako hradby: rovně, do rohu i šikmo, ale ne zbytečně přes roh', () => {
    const w = flat();
    lay(w, 'pesina', [3, 3], [4, 3], [5, 4], [5, 5], [6, 5]);
    expect(on(w, 3, 3)).toEqual([0]);
    expect(on(w, 4, 3)).toEqual([1, 4]); // šikmo dolů, zpátky na západ
    expect(on(w, 5, 5)).toEqual([0, 6]);
    lay(w, 'kamenna', [5, 3]);
    expect(on(w, 4, 3)).toEqual([0, 4]); // roh se vyplnil, šikmý kus zmizel
  });

  it('dlažba vyplní čtverec a cesta k ní dojde', () => {
    const w = flat();
    lay(w, 'kocici', [6, 6]);
    lay(w, 'vozova', [5, 6], [7, 7]);
    expect(on(w, 6, 6)).toEqual([]);
    expect(on(w, 5, 6)).toEqual([0]);
    expect(on(w, 7, 7)).toEqual([]);
  });

  it('stavba dlažbu zakryje, brána ne; mazání ji sundá až z prázdného čtverce', () => {
    const w = flat();
    lay(w, 'cihlova', [6, 5], [6, 6], [6, 7]);
    w.apply({ type: 'build', structure: 'wall', tiles: [4, 5, 6, 7, 8].map((x) => w.tile(x, 6)), free: true });
    expect(roadAt(w, 6, 6)).toBeNull();
    expect(on(w, 6, 5)).toEqual([]);
    w.apply({ type: 'build', structure: 'gate', tiles: [w.tile(6, 6)], free: true });
    expect(roadAt(w, 6, 6)?.look).toBe('bricks');
    expect(on(w, 6, 6)).toEqual([2, 6]);
    w.apply({ type: 'erase', tiles: [w.tile(6, 6)] });
    expect(roadAt(w, 6, 6)?.look).toBe('bricks');
    w.apply({ type: 'erase', tiles: [w.tile(6, 6)] });
    expect(roadAt(w, 6, 6)).toBeNull();
    lay(w, null, [6, 5]);
    expect(roadAt(w, 6, 5)).toBeNull();
  });

  it('padací most jde postavit nad cestou i dlažbou a cesta pod ním vede dál', () => {
    for (const road of ['vozova', 'cihlova', 'kocici']) for (const size of [0, 1]) {
      const w = flat();
      const way = area(6, 3, 6, 9);
      lay(w, road, ...way);
      if (size === 1) { w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(5, 6)], free: true, spec: { size: 1 } }); w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(7, 6)], free: true }); }
      w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(6, 6)], free: true, spec: { size, dir: 0 } });
      expect(w.structureAt(6, 6)).toMatchObject({ type: 'bridge', size });
      for (const open of [true, false]) {
        w.apply({ type: 'gate', tile: w.tile(6, 6), open });
        for (const [x, y] of way) expect(roadAt(w, x, y), `${road} ${size} ${y}`).toBe(rules.roads[road]);
        if (rules.roads[road]!.half !== null) expect(on(w, 6, 6)).toEqual([2, 6]);
      }
      // Dlažbu jde vyměnit i pod stojícím mostem a po jeho zbourání zůstane.
      lay(w, 'kamenna', [6, 6]);
      w.apply({ type: 'erase', tiles: [w.tile(6, 6)] });
      expect(w.structureAt(6, 6)).toBeNull();
      expect(roadAt(w, 6, 6)).toBe(rules.roads.kamenna);
    }
    const w = flat();
    lay(w, 'kocici', ...area(4, 4, 8, 8));
    w.apply({ type: 'build', structure: 'bridge', tiles: [w.tile(6, 6)], free: true, spec: { size: 0 } });
    expect(townGround(w)[w.tile(6, 6)]).toBe(SQUARE);
  });

  it('uloží se do hry i do mapy a neznámou cestu nebo moře ignorují', () => {
    const w = flat();
    lay(w, 'drevena', [4, 4]); lay(w, 'rovny', [5, 4]); lay(w, 'nesmysl', [6, 4]); lay(w, 'rovny', [0, 0]);
    expect(w.roads.filter((k) => k > 0).length).toBe(2);
    const m = w.toMap('x', 'x', '');
    expect(validateMap(m)).toEqual([]);
    for (const b of [again(w), new World(m, rules)]) expect([...b.roads]).toEqual([...w.roads]);
    expect(validateMap({ ...m, roads: ['..'] })[0]).toContain('roads');
    const { roads: _, ...old } = w.save();
    expect(World.load(old, rules).roads.some((k) => k > 0)).toBe(false);
  });

  it('náměstí je volná dlažba aspoň 3 × 3, užší je ulice, cesta není nic', () => {
    const w = flat();
    lay(w, 'blato', ...area(3, 3, 5, 5)); lay(w, 'rovny', ...area(6, 4, 9, 5)); lay(w, 'kamenna', [10, 4]);
    const kind = (x: number, y: number): number => townGround(w)[w.tile(x, y)]!;
    expect([kind(3, 3), kind(5, 5), kind(6, 4), kind(8, 5), kind(10, 4)]).toEqual([SQUARE, SQUARE, STREET, STREET, 0]);
    expect(kind(9, 4)).toBe(STREET);
    put(w, 4, 4, 'mestska', 'kamen');
    expect(kind(3, 3)).toBe(STREET);
  });

  it('kreslí se těsně nad terénem na všech mapách a šikmý kus i přes rohy vedlejších čtverců', () => {
    const w = flat();
    lay(w, 'pesina', [5, 5], [6, 6]);
    expect(roadGeometry(w).getAttribute('position').count).toBe(4 * 6);
    const p = roadGeometry(world('namesti')).getAttribute('position');
    const n = world('namesti');
    expect(p.count).toBeGreaterThan(600);
    for (let i = 0; i < p.count; i += 7) expect(p.getY(i) - n.ground(p.getX(i) - 1e-7, p.getZ(i) - 1e-7)).toBeLessThan(0.02);
    for (const id of mapIds) if (!loadMap(id).roads) expect(roadGeometry(world(id)).getAttribute('position').count).toBe(0);
  });

  it('dlažba dojde až ke zdi domu, tráva pod domem zůstane na ostatních stranách', () => {
    const w = flat([at(6, 6, 'mestska', ['kamen'])]);
    lay(w, 'rovny', [6, 7]);
    const p = roadGeometry(w).getAttribute('position');
    const inHouse = Array.from({ length: p.count }, (_, i) => p.getZ(i)).filter((z) => z < 7 - 1e-6);
    expect(inHouse.length).toBeGreaterThan(0);
    expect(Math.min(...inHouse)).toBeCloseTo(6.6, 5);
    expect(townGround(w)[w.tile(6, 6)]).toBe(0);
  });

  it('chybu v roads.json popíše', () => {
    const bad = structuredClone(rules);
    bad.roads.pesina!.half = 3; bad.roads.vozova!.code = 'p';
    expect(validateRules(rules)).toEqual([]);
    expect(validateRules(bad).filter((e) => e.startsWith('roads.json')).length).toBe(2);
  });
});

describe('podloubí', () => {
  const K = 'kamen', H = 'hrazdeni', C = 'cihla';
  const block = (x0: number, y0: number, x1: number, y1: number, f: string[], unit = 900): S[] => area(x0, y0, x1, y1).map(([x, y]) => { const s = at(x, y, 'mestska', f); return { ...s, house: { ...s.house, unit } }; });
  const paved = (list: S[], ...squares: [number, number, number, number][]): World => { const w = shaped(flat(list), 'gable'); for (const r of squares) lay(w, 'kocici', ...area(...r)); return w; };
  const porch = (w: World, x: number, y: number): { d: number; n: number } | null => { const p = housePlan(w, unitTiles(w, x, y)).porch; return p && { d: p.d, n: p.tiles.size }; };
  const SOUTH: [number, number, number, number] = [4, 7, 8, 10];

  it('má velký kamenný dům k náměstí, a jen na jednu stranu', () => {
    expect(porch(paved(block(5, 5, 7, 6, [K, H]), SOUTH), 5, 5)).toEqual({ d: 1, n: 3 });
    // Náměstí ze dvou stran: vyhraje delší.
    expect(porch(paved(block(5, 5, 7, 6, [K, H]), SOUTH, [8, 4, 10, 7]), 5, 5)).toEqual({ d: 1, n: 3 });
    expect(porch(paved(block(5, 5, 6, 7, [K, C]), [7, 4, 10, 8]), 5, 5)).toEqual({ d: 0, n: 3 });
  });

  it('nemá ho menší, přízemní, cihlový ani hradní dům a dům u ulice, cesty či trávy', () => {
    for (const [list, r] of [
      [block(5, 6, 7, 6, [K, H]), SOUTH], [block(5, 5, 6, 6, [K, H]), SOUTH], [block(5, 5, 7, 6, [K]), SOUTH], [block(5, 5, 7, 6, [C, H]), SOUTH],
      [block(5, 5, 7, 6, [K, H]), [4, 7, 8, 8]], [block(5, 5, 7, 6, [K, H]), [4, 9, 8, 12]],
      [block(5, 5, 7, 6, [K, K]).map((s) => ({ ...s, house: { ...s.house, style: 'hradni' } })), SOUTH],
    ] as [S[], [number, number, number, number]][]) expect(porch(paved(list, r), 5, 6)).toBeNull();
    const w = paved(block(5, 5, 7, 6, [K, H]));
    lay(w, 'kamenna', ...area(...SOUTH));
    expect(porch(w, 5, 5)).toBeNull();
  });

  it('dá se jím projít: podlaha, volno, strop a nad ním patro', () => {
    const w = paved(block(5, 5, 7, 6, [K, H]), SOUTH);
    const ground = w.ground(6.5, 6.6);
    const over = tops(w, 6.53, 6.62).reverse(); // zdola
    expect(over[0]! - ground).toBeLessThan(0.03);
    // Dlažba má vršek i spodek, první věc nad ní je až strop.
    expect(over.find((h) => h - ground > 0.03)! - ground).toBeGreaterThan(0.5);
    // Paprsek podél podloubí v ose průchodu nenarazí mezi nárožími na nic, u dveří uvnitř domu na zeď.
    expect(sides(w, ground + 0.25, 6.62).filter((x) => x > 5 && x < 8)).toEqual([]);
    const before = paved(block(5, 5, 7, 6, [K, H]));
    expect(sides(before, ground + 0.25, 6.62).filter((x) => x > 5 && x < 8).length).toBeGreaterThan(0);
  });

  it('hráč projde pěšky celé podloubí z jednoho nároží na druhé', () => {
    const w = paved(block(5, 5, 7, 6, [K, H]), SOUTH);
    const p = new Walker(w, () => structuresGeometry(w).getAttribute('position').array);
    p.place(4.4, 6.61, -Math.PI / 2);
    for (let i = 0; i < 240; i++) p.update(1 / 60, { ahead: 1, aside: 0, rise: 0, jump: false, fast: false });
    expect(p.pos.x).toBeGreaterThan(8.2);
    expect(p.pos.z).toBeCloseTo(6.61, 1);
  });

  it('vedle jednopatrového křídla ho uzavře zeď a sousední podloubí na sebe navážou', () => {
    const wing = paved([...block(5, 5, 7, 6, [K, H]), ...block(8, 5, 8, 6, [K])], [4, 7, 9, 10]);
    expect(porch(wing, 5, 5)).toEqual({ d: 1, n: 3 });
    expect(sides(wing, wing.ground(6, 6) + 0.25, 6.62).some((x) => Math.abs(x - 8) < 0.02)).toBe(true);
    const pair = paved([...block(3, 5, 5, 6, [K, H]), ...block(6, 5, 8, 6, [K, C], 901)], [2, 7, 9, 10]);
    expect(sides(pair, pair.ground(6, 6) + 0.25, 6.62).filter((x) => x > 3.2 && x < 8.8)).toEqual([]);
  });

  it('dům se přestaví, když se náměstí vydláždí nebo zruší', () => {
    const w = paved(block(5, 5, 7, 6, [K, H]));
    const key = planKey(w, unitTiles(w, 5, 5));
    lay(w, 'kocici', ...area(...SOUTH));
    expect(planKey(w, unitTiles(w, 5, 5))).not.toBe(key);
    lay(w, null, ...area(...SOUTH));
    expect(planKey(w, unitTiles(w, 5, 5))).toBe(key);
  });

  it('velká budova se spojí do bloku, obyčejné domy zůstanou v řadě a zvlášť', () => {
    const w = flat();
    const build = (x: number, y: number, big: boolean): void => w.apply({ type: 'build', structure: 'house', tiles: [w.tile(x, y)], free: true, spec: { style: 'mestska', material: K, big } });
    for (const [x, y] of area(4, 4, 6, 5)) build(x, y, true);
    build(7, 4, false);
    expect(unitTiles(w, 4, 4).length).toBe(6);
    expect(unitTiles(w, 7, 4).length).toBe(1);
    for (const [x, y] of area(4, 4, 6, 5)) put(w, x, y, 'mestska', H);
    lay(w, 'rovny', ...area(4, 6, 6, 8));
    for (const b of [w, again(w), new World(w.toMap('x', 'x', ''), rules)]) expect(porch(b, 4, 4)).toEqual({ d: 1, n: 3 });
    build(3, 4, true);
    expect(unitTiles(w, 3, 4).length).toBe(7);
  });

  it('na mapě Náměstí ho má šest velkých domů, cihlový ne', () => {
    const w = world('namesti');
    const units = new Map<number, boolean>();
    w.structures.forEach((s, t) => { if (s?.house?.big) units.set(s.house.unit, porch(w, t % w.w, Math.floor(t / w.w)) !== null); });
    expect([...units].filter(([, has]) => has).length).toBe(6);
    expect(units.get(7007)).toBe(false);
  });
});
