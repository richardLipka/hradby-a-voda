import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { MeshBuilder } from '../src/render/meshBuilder';
import { type Command, FROZEN, World } from '../src/sim/world';
import { PREDVOLBY, vytvor } from '../src/sit/generator';
import { type Obec, Osada, prazdna, zapis } from '../src/sit/osada';
import { smazBunku, vyrizni } from '../src/sit/pokladani';
import { BUILDING } from '../src/sim/fire';
import { shor } from '../src/sit/pozar';
import { polozSablonu } from '../src/sit/sablony';
import { policka, prikaz } from '../src/sit/vrstvy';
import { doorsOf, unitTiles } from '../src/sim/houses';
import { craftOf } from '../src/sim/crafts';
import { ruinOf } from '../src/sim/ruins';
import { readLibrary, readTemplate, spotsOf, templateOf, type HouseTemplate } from '../src/sim/templates';
import { housePlan } from '../src/sim/housePlan';
import { custom, rules, world } from './helpers';

const N = 24;
function town(mats: string[], style: string, size: [number, number] = [2, 2], at: [number, number] = [6, 6]): { w: World; t: number; tiles: number[] } {
  const w = custom(N, () => 4);
  const tiles: number[] = [];
  for (let y = 0; y < size[1]; y++) for (let x = 0; x < size[0]; x++) tiles.push(w.tile(at[0] + x, at[1] + y));
  for (const material of mats) w.apply({ type: 'build', structure: 'house', tiles, free: true, spec: { style, material, big: true } });
  return { w, t: tiles[0]!, tiles };
}
const model = (w: World, t: number): MeshBuilder => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, t % w.w, Math.floor(t / w.w))); return m; };
/** Zaokrouhlení, kterému nevadí hodnoty přesně na půli. */
const near = (v: number): string => (Math.round((v + 0.0013) * 50) / 50 + 0).toFixed(2);
/** Model posunutý do počátku, aby šly porovnat dvě kopie. */
const shape = (w: World, t: number): string => {
  const tiles = unitTiles(w, t % w.w, Math.floor(t / w.w));
  const [x, y] = [Math.min(...tiles.map((e) => e[0])), Math.min(...tiles.map((e) => e[1]))];
  const p = model(w, t).part().position;
  const out: string[] = [];
  for (let i = 0; i < p.length; i += 3) out.push(`${near(p[i]! - x)},${near(p[i + 1]!)},${near(p[i + 2]! - y)}`);
  return out.sort().join(' ');
};
/** První rozdíl dvou tvarů, ať je z testu vidět. */
const differ = (a: string, b: string): string => { const [p, q] = [a.split(' '), b.split(' ')]; const [s, t] = [new Set(p), new Set(q)]; const [m, n] = [p.filter((e) => !t.has(e)), q.filter((e) => !s.has(e))]; return a === b ? '' : `${p.length}/${q.length}; ${m.length}: ${m.slice(0, 6).join(' ')} | ${n.length}: ${n.slice(0, 6).join(' ')}`; };
const high = (w: World, t: number): number => { const p = model(w, t).part().position; let m = -9; for (let i = 1; i < p.length; i += 3) m = Math.max(m, p[i]!); return m; };
const styles = Object.keys(rules.houses.styles);

it('ruina má tři stupně a s každým je nižší; přízemní dům mezistupeň nemá', () => {
  for (const style of styles) {
    const mat = 'kamen';
    const { w, t } = town([mat, mat, mat], style);
    const tall = high(w, t);
    const tops = ([1, 2, 3] as const).map((level) => { w.apply({ type: 'ruin', tile: t, level, free: true }); expect(ruinOf(w.structures[t]!.house!)).toBe(level); return high(w, t); });
    expect(tall, style).toBeGreaterThan(tops[0]!);
    expect(tops[0]!, style).toBeGreaterThan(tops[1]!);
    expect(tops[1]!, style).toBeGreaterThan(tops[2]!);
    const low = town([mat], style);
    low.w.apply({ type: 'ruin', tile: low.t, level: 2, free: true });
    expect(ruinOf(low.w.structures[low.t]!.house!)).toBe(low.w.structures[low.t]!.house!.floors.length > 1 ? 2 : 3);
  }
});

it('obnova vrátí dům přesně do původního stavu, i zmrazený, a stojí suroviny', () => {
  const { w, t, tiles } = town(['kamen', 'hrazdeni'], 'mestska', [2, 3]);
  const [data, look] = [JSON.stringify(tiles.map((x) => w.structures[x]!.house)), shape(w, t)];
  for (const level of [1, 2, 3] as const) {
    w.apply({ type: 'ruin', tile: t, level, free: true });
    expect(shape(w, t)).not.toBe(look);
    w.stock = Object.fromEntries(Object.keys(w.stock).map((k) => [k, 0]));
    w.apply({ type: 'ruin', tile: t, level: 0, free: false });
    expect(w.structures[t]!.ruined).toBe(true);
    w.apply({ type: 'ruin', tile: t, level: 0, free: true });
    expect(JSON.stringify(tiles.map((x) => w.structures[x]!.house))).toBe(data);
    expect(differ(shape(w, t), look)).toBe('');
  }
  w.apply({ type: 'freeze', tile: t, on: true });
  expect(differ(shape(w, t), look)).toBe('');
  w.apply({ type: 'ruin', tile: t, level: 1, free: true });
  w.apply({ type: 'ruin', tile: t, level: 0, free: true });
  expect(w.structures[t]!.house!.frozen).toBe(true);
  expect(differ(shape(w, t), look)).toBe('');
});

it('zmrazený dům nejde upravit ani ubrat po podlaží, po uvolnění zase ano', () => {
  const { w, t, tiles } = town(['cihla', 'cihla'], 'mestska');
  w.apply({ type: 'freeze', tile: t, on: true });
  const was = JSON.stringify(w.structures);
  const spec = { style: 'mestska', material: 'cihla', big: true };
  w.apply({ type: 'build', structure: 'house', tiles, free: true, spec });
  w.apply({ type: 'plaster', tiles, plaster: 'bila' });
  w.apply({ type: 'dress', tiles, quoins: true, tall: null, craft: null, roofing: null, details: null } as never);
  w.apply({ type: 'houseDoor', tile: t, side: 3, floor: 0, kind: 'vrata' } as never);
  w.apply({ type: 'erase', tiles });
  expect(JSON.stringify(w.structures)).toBe(was);
  expect(w.events.length).toBeGreaterThan(0);
  // Soused se k němu nepřidá.
  w.apply({ type: 'build', structure: 'house', tiles: [t - 1], free: true, spec });
  expect(w.structures[t - 1]!.house!.unit).not.toBe(w.structures[t]!.house!.unit);
  w.apply({ type: 'freeze', tile: t, on: false });
  w.apply({ type: 'erase', tiles: [t] });
  expect(w.structures[t]!.house!.floors.length).toBe(1);
});

it('budova z knihovny vypadá stejně jako předloha, i jinde a po uložení do JSON', () => {
  const cases: [string[], string, [number, number]][] = [[['kamen', 'hrazdeni'], 'mestska', [2, 3]], [['drevo'], 'vesnicka', [2, 2]], [['kamen', 'kamen', 'kamen'], 'mestska', [3, 2]], [['kamen', 'kamen'], 'hradni', [3, 3]], [['kamen', 'kamen'], 'gotika', [2, 4]], [['hlina', 'hlina', 'hlina'], 'poustni', [2, 3]], [['kamen', 'kamen', 'kamen', 'kamen'], 'islam', [3, 3]], [['cihla', 'drevo'], 'vesnicka', [2, 1]]];
  const wrong: string[] = [];
  for (const [mats, style, size] of cases) {
    const { w, t } = town(mats, style, size);
    w.apply({ type: 'road', tiles: Array.from({ length: 8 }, (_, i) => w.tile(4 + i, 5)), road: 'dlazba' in rules.roads ? 'dlazba' : Object.keys(rules.roads)[0]! });
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(4, 9)], free: true, spec: { style, material: 'kamen' } });
    const look = shape(w, t);
    const marks = model(w, t).marks;
    const made = templateOf(w, t % N, Math.floor(t / N), 'Zkouška') as HouseTemplate;
    expect(typeof made).toBe('object');
    expect(w.structures[t]!.house!.proto).toBeUndefined();
    const copy = readLibrary(JSON.parse(JSON.stringify({ format: 'hradby-knihovna', buildings: [made] })), rules)[0]!;
    expect(copy).toEqual(made);
    w.apply({ type: 'place', spots: spotsOf(copy, 0, 16, 15), freeze: true, free: true });
    const at = w.structures.findIndex((s, i) => s?.type === 'house' && i > t + 6 * N);
    expect(w.structures[at]!.house!.frozen).toBe(true);
    const d = differ(shape(w, at), look); if (d) wrong.push(JSON.stringify([...model(w, at).marks].filter(([k, n]) => marks.get(k) !== n)) + JSON.stringify([...marks].filter(([k, n]) => model(w, at).marks.get(k) !== n))); if (d) wrong.push(`${style} ${mats} ${size}: ${d}`);
    // Uložení hry všechno zachová.
    const again = new World(JSON.parse(JSON.stringify(w.toMap('x', 'x', ''))), rules);
    expect(differ(shape(again, at), shape(w, at))).toBe('');
  }
  expect(wrong).toEqual([]);
});

it('otočená budova drží tvar: čtyři čtvrtiny jsou zase původní a dveře se otočí s ní', () => {
  const { w, t } = town(['kamen', 'kamen'], 'mestska', [2, 3]);
  const made = templateOf(w, t % N, Math.floor(t / N), 'Dům') as HouseTemplate;
  expect(spotsOf(made, 4, 9, 9)).toEqual(spotsOf(made, 0, 9, 9));
  const count = doorsOf(w, unitTiles(w, 6, 6)).map((e) => e.d).sort();
  for (const turn of [1, 2, 3]) {
    const { w: v } = town([], 'mestska');
    v.apply({ type: 'place', spots: spotsOf(made, turn, 12, 12), freeze: true, free: true });
    const at = v.structures.findIndex((s) => s);
    const tiles = unitTiles(v, at % N, Math.floor(at / N));
    expect(tiles.length).toBe(6);
    expect(doorsOf(v, tiles).map((e) => (e.d - turn + 4) % 4).sort()).toEqual(count);
    expect(craftOf(v, ...tiles[0]!)).toBe(craftOf(w, 6, 6));
  }
});

it('cizí data knihovna odmítne a na obsazené místo nestaví', () => {
  for (const bad of [null, 3, {}, { format: 'hradby-budova', tiles: [] }, { format: 'hradby-budova', tiles: [{ x: 0, y: 0, house: { style: 'nic', floors: ['kamen'] } }] }, { format: 'hradby-budova', tiles: [{ x: 0, y: 0, house: { style: 'mestska', floors: ['kamen'] } }, { x: 5, y: 0, house: { style: 'mestska', floors: ['kamen'] } }] }]) expect(() => readTemplate(bad, rules)).toThrow();
  const { w } = town(['kamen'], 'mestska');
  const made = templateOf(w, 6, 6, '') as HouseTemplate;
  const was = JSON.stringify(w.structures);
  w.apply({ type: 'place', spots: spotsOf(made, 0, 6, 6), freeze: true, free: true });
  expect(JSON.stringify(w.structures)).toBe(was);
});

it('každý dům z ukázkové mapy má v knihovně stejné střechy, věže, řemeslo i dveře, jako když stál mezi sousedy', () => {
  const w = world('domy');
  const seen = new Set<number>();
  const plan = (v: World, x: number, y: number, x0: number, y0: number): string => {
    const p = housePlan(v, unitTiles(v, x, y));
    const parts = p.parts.map((q) => `${q.tiles.map(([i, j]) => `${i - x0},${j - y0}`).sort().join(' ')}|${q.n}|${q.shape}|${q.tower}|${q.free}|${q.nave}|${q.annex}`).sort();
    return JSON.stringify([parts, p.craft, p.door && [p.door.x - x0, p.door.y - y0, p.door.d]]);
  };
  const bad: string[] = [];
  let count = 0;
  w.structures.forEach((s, i) => {
    if (s?.type !== 'house' || seen.has(s.house!.unit)) return;
    seen.add(s.house!.unit);
    const [x, y] = [i % w.w, Math.floor(i / w.w)];
    const tiles = unitTiles(w, x, y);
    const t = templateOf(w, x, y, 'Dům');
    if (typeof t === 'string') return;
    count++;
    const v = custom(30, () => 1);
    const spots = spotsOf(t, 0, 15, 15);
    v.apply({ type: 'place', spots, freeze: true, free: true });
    const low = (a: number[][]): [number, number] => [Math.min(...a.map((e) => e[0]!)), Math.min(...a.map((e) => e[1]!))];
    const b = plan(v, spots[0]!.x, spots[0]!.y, ...low(spots.map((e) => [e.x, e.y])));
    const a = plan(w, x, y, ...low(tiles));
    if (a !== b) bad.push(`${s.house!.style} ${x},${y}\n${a}\n${b}`);
  });
  expect(count).toBeGreaterThan(30);
  expect(bad).toEqual([]);
});

describe('totéž na křivé síti', () => {
  const sit = (): { os: Osada; o: Obec; dum: number[] } => {
    const g = vytvor({ ...PREDVOLBY.Townscraper, velikost: 6 });
    const os = new Osada(g, rules);
    for (let b = 0; b < g.quads.length; b++) {
      const o = prazdna();
      const cells = [b, ...g.sousedi[b]!.filter((j) => j >= 0).slice(0, 2)];
      for (let k = 0; k < 2; k++) for (const c of cells) os.postav(o, c, { style: 'mestska', material: 'kamen', big: true });
      const dum = os.dum(o, b);
      if (dum.length === 3 && os.mapka(dum, 5)) return { os, o, dum };
    }
    throw new Error('nikde se nevešel');
  };
  const stav = (o: Obec, dum: number[]): string => JSON.stringify(dum.map((b) => [o.domy.get(b), o.trosky.has(b)]));

  it('ruina, obnova a zmrazení drží data domu a přežijí uložení', () => {
    const { os, o, dum } = sit();
    const puvodni = stav(o, dum);
    const cmd = (c: (t: number) => Command): string | null => prikaz(os, o, dum, (_, m) => c(policka(m, dum[0]!)), 2, 5);
    expect(cmd((tile) => ({ type: 'ruin', tile, level: 2, free: true }))).toBeNull();
    expect(dum.every((b) => o.trosky.has(b) && o.domy.get(b)!.ruin === 2)).toBe(true);
    const znovu = os.nacti(JSON.parse(JSON.stringify(zapis(o))));
    expect(JSON.parse(stav(znovu, dum))).toEqual(JSON.parse(stav(o, dum)));
    expect(cmd((tile) => ({ type: 'ruin', tile, level: 0, free: true }))).toBeNull();
    expect(stav(o, dum)).toBe(puvodni);
    expect(cmd((tile) => ({ type: 'freeze', tile, on: true }))).toBeNull();
    const ledove = stav(o, dum);
    expect(os.postav(o, dum[0]!, { style: 'mestska', material: 'kamen' })).toBe(FROZEN);
    expect(smazBunku(os, o, dum[0]!, false, false)).toBe(FROZEN);
    expect(vyrizni(os, o, dum[0]!, 0, null, null).proc).toBe(FROZEN);
    expect(stav(o, dum)).toBe(ledove);
    // Zbourat celou jde.
    expect(smazBunku(os, o, dum[0]!, true, false)).toBeNull();
    expect(dum.some((b) => o.domy.has(b))).toBe(false);
  });

  it('budova z knihovny se vejde, kde se síť neláme, a má stejné domy jako předloha', () => {
    const { w } = town(['kamen', 'hrazdeni'], 'mestska', [2, 3]);
    const made = templateOf(w, 6, 6, 'Dům') as HouseTemplate;
    const os = new Osada(vytvor({ ...PREDVOLBY.Townscraper, velikost: 6 }), rules);
    let [sedi, mimo] = [0, 0];
    for (let b = 0; b < os.g.quads.length; b += 7) for (const turn of [0, 1]) {
      const o = prazdna();
      const proc = polozSablonu(os, o, made, b, turn, true);
      if (proc !== null) { mimo++; expect(o.domy.size).toBe(0); continue; }
      sedi++;
      expect(os.dum(o, b).length).toBe(6);
      const m = os.mapka(os.dum(o, b), 1)!;
      const v = os.nahraj(m, o);
      expect(unitTiles(v, m.pole[0]! % v.w, Math.floor(m.pole[0]! / v.w)).length).toBe(6);
      const house = [...o.domy.values()];
      expect(house.every((h) => h.frozen && h.floors.length === 2 && h.proto!.unit === made.tiles[0]!.house.proto!.unit)).toBe(true);
      expect(polozSablonu(os, o, made, b, turn, true)).toBe('Tady už něco stojí.');
    }
    expect(sedi).toBeGreaterThan(5);
    expect(mimo).toBeGreaterThan(0);
  });

  it('požár a obléhání určí stupeň ruiny podle toho, z čeho dům je', () => {
    for (const [mats, level] of [[['kamen', 'kamen'], 1], [['kamen', 'hrazdeni'], 2], [['drevo', 'drevo'], 3]] as const) {
      const os = new Osada(vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 5, uvolnit: 0 }), rules);
      const o = prazdna();
      for (const material of mats) os.postav(o, 7, { style: 'vesnicka', material });
      shor(os, o, [{ cell: 7, layer: BUILDING }]);
      expect(o.trosky.has(7)).toBe(true);
      expect(o.domy.get(7)!.ruin).toBe(level);
    }
  });
});
