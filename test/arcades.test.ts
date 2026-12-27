import { describe, expect, it } from 'vitest';
import { structuresGeometry } from '../src/render/structureModels';
import { waterfront } from '../src/render/waterfront';
import { unitBase, unitTiles } from '../src/sim/houses';
import type { World } from '../src/sim/world';
import { custom, run } from './helpers';
import { at, flat, type S, styles, tops } from './houseHelpers';

/** Půdorys: # dům, písmena A–C jiné domy, tečka volno. */
const plan = (rows: string[], style: string, f: string[] | ((c: string) => string[])): S[] => rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === '.' ? [] : [((o: S): S => ({ ...o, house: { ...o.house!, unit: 700 + c.charCodeAt(0), big: true } }))(at(x + 2, y + 2, style, typeof f === 'function' ? f(c) : f))])));
/** Dvůr s výkusem nahoře, výstupkem dole a zubem vpravo. */
const BITES = ['##########', '###..#####', '##......##', '##......##', '##.....###', '##......##', '####....##', '##########'];
const [K, H] = ['kamen', 'hrazdeni'];

/** Projde celou lávku kolem dvora: všude podlaha, nikde překážka, na kraji všude zábradlí. */
function check(w: World, inset: number, floor: number, of: (x: number, y: number) => boolean = () => true): { walk: number; holes: string[]; blocked: string[]; bare: string[] } {
  const house = (x: number, z: number): boolean => w.structureAt(Math.floor(x), Math.floor(z))?.type === 'house';
  const solid = (x: number, z: number): boolean => [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, b]) => house(x + a! * inset, z + b! * inset));
  const within = (x: number, z: number, r: number): boolean => [-1, -0.5, 0, 0.5, 1].some((a) => [-1, -0.5, 0, 0.5, 1].some((b) => solid(x + a * r, z + b * r)));
  const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < p.length; i += 9) {
    const [x0, x1] = [Math.min(p[i]!, p[i + 3]!, p[i + 6]!), Math.max(p[i]!, p[i + 3]!, p[i + 6]!)];
    const [z0, z1] = [Math.min(p[i + 2]!, p[i + 5]!, p[i + 8]!), Math.max(p[i + 2]!, p[i + 5]!, p[i + 8]!)];
    for (let z = Math.floor(z0 - 0.02); z <= z1 + 0.02; z++) for (let x = Math.floor(x0 - 0.02); x <= x1 + 0.02; x++) { const k = `${x},${z}`; let l = cells.get(k); if (!l) cells.set(k, l = []); for (let j = 0; j < 9; j++) l.push(p[i + j]!); }
  }
  const out = { walk: 0, holes: [] as string[], blocked: [] as string[], bare: [] as string[] };
  for (let z = 3.0123; z < 12; z += 0.0317) for (let x = 3.0123; x < 14; x += 0.0317) {
    // Jen strana ke dvoru, ne ven.
    if (solid(x, z) || !of(x, z) || !within(x, z, 0.205)) continue;
    const name = `${x.toFixed(2)},${z.toFixed(2)}`;
    const ys = tops(w, x, z, new Float32Array(cells.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []));
    if (within(x, z, 0.14) && !within(x, z, 0.06)) {
      out.walk++;
      if (!ys.some((y) => Math.abs(y - floor) < 0.012)) out.holes.push(name);
      if (ys.some((y) => y > floor + 0.03 && y < floor + 0.3)) out.blocked.push(name);
    } else if (within(x, z, 0.2) && !within(x, z, 0.19) && !ys.some((y) => y > floor + 0.1 && y < floor + 0.4)) out.bare.push(name);
  }
  return out;
}
const inYard = (x: number, y: number): boolean => x > 3.7 && x < 10.3 && y > 2.8 && y < 9.2;

describe('arkády v rozích', () => {
  it('obejdou dvůr s výkusem, výstupkem a zubem bez mezer a překážek', () => {
    for (const style of ['hradni', 'poustni_hrad']) {
      const { inset, floorHeight } = styles[style]!;
      const got = check(flat(plan(BITES, style, [K, K, K])), inset, 0.5 + floorHeight, inYard);
      expect(got.walk, style).toBeGreaterThan(400);
      expect([got.holes, got.blocked, got.bare].map((l) => l.slice(0, 6)), style).toEqual([[], [], []]);
    }
  });
  it('navážou i mezi různými domy kolem dvora', () => {
    const rows = ['AAAABBBB', 'AA....BB', 'AA....BB', 'CC....BB', 'CC..CCCC', 'CCCCCCCC'];
    for (const f of [[K, K], [K, H]]) {
      const w = flat(plan(rows, 'mestska', f));
      const inset = styles.mestska!.inset - (f[1] === H ? 0.045 : 0);
      const got = check(w, inset, 0.5 + styles.mestska!.floorHeight, (x, y) => x > 3.5 && x < 8.3 && y > 2.5 && y < 7.3 && !(y > 6.9 && x < 4));
      expect(got.walk).toBeGreaterThan(200);
      expect([got.holes, got.blocked, got.bare].map((l) => l.slice(0, 6)), f.join()).toEqual([[], [], []]);
    }
  });
  it('kde arkáda končí ve vzduchu, má zábradlí i z boku', () => {
    // Pravá část je jen přízemní: chodba v patře končí nad její střechou.
    const rows = ['#######', '#.....#', '#.....#', '#######'];
    const w = flat(plan(rows, 'hradni', [K, K, K]).map((s) => (s.x >= 6 ? { ...s, house: { ...s.house!, floors: [K, K] } } : s)));
    const { inset, floorHeight } = styles.hradni!;
    const floor = 0.5 + 2 * floorHeight;
    const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
    // Uprostřed šířky chodby u jejího konce je bok zábradlí, kus před ním volno.
    const rail = (x: number): boolean => tops(w, x, 3 - inset + 0.1, p).some((y) => y > floor + 0.1 && y < floor + 0.2);
    expect([rail(6 - inset - 0.015), rail(5.8)]).toEqual([true, false]);
  });
  it('nad vodou obejde arkáda nároží i výkus v rohu domu', () => {
    let seen = 0;
    for (let unit = 1; unit <= 20; unit++) {
      const s: S[] = [];
      for (let y = 6; y <= 9; y++) for (let x = 6; x <= 9; x++) if (x < 8 || y < 8) { const o = at(x, y, 'mestska', [K, H]); s.push({ ...o, house: { ...o.house!, unit, big: true } }); }
      const w = custom(18, (x, y) => (x >= 6 && x <= 9 && y >= 6 && y <= 9 ? 4 : 2), { structures: s, water: [{ x: 2, y: 2, w: 13, h: 13, level: 3.2 }] });
      run(w, 1.5);
      const tiles = unitTiles(w, 6, 6);
      const on = [...waterfront(w, tiles)].filter(([, f]) => f.arcade > 0).map(([k]) => k);
      const { inset } = styles.mestska!;
      const base = unitBase(w, 6, 6);
      const p = structuresGeometry(w).getAttribute('position').array as Float32Array;
      const floor = (x: number, z: number): boolean => tops(w, x, z, p).some((y) => Math.abs(y - base) < 0.012);
      // Vypuklý roh mezi severní a západní zdí, pak vnitřní roh výkusu.
      if (on.includes('6,6,2') && on.includes('6,6,3')) { seen++; expect(floor(6 + inset - 0.12, 6 + inset - 0.09)).toBe(true); }
      if (on.includes('7,8,0') && on.includes('8,7,1')) { seen++; expect(floor(8 - inset + 0.1, 8 - inset + 0.13)).toBe(true); expect(tops(w, 8 - inset + 0.1, 8 - inset + 0.3, p).some((y) => y > base + 0.05 && y < base + 0.3)).toBe(false); }
    }
    expect(seen).toBeGreaterThan(3);
  });
});
