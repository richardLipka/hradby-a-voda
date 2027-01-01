import { describe, expect, it } from 'vitest';
import { houseModel } from '../src/render/houseModel';
import { MeshBuilder, SHELTERED } from '../src/render/meshBuilder';
import { plantVineyard } from '../src/render/vineyard';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { dressFields, fieldItem } from '../src/sim/fieldItems';
import { homeAt, roofSteps } from '../src/sim/homes';
import { unitTiles, vineProblem } from '../src/sim/houses';
import { roofClimbProblem, roofClimbSpot } from '../src/sim/roofClimbs';
import type { Season } from '../src/sim/rules';
import { type Command, World } from '../src/sim/world';
import { at, flat } from './houseHelpers';
import { custom, rules } from './helpers';

const hill = (crop: string): World => { const w = custom(16, (_x, y) => Math.max(1, 9 - Math.floor(y / 2))); w.apply({ type: 'field', tiles: Array.from({ length: 64 }, (_, i) => w.tile(2 + (i % 8), 2 + Math.floor(i / 8))), crop } as Command); return w; };
const plant = (w: World, crop: string, season: Season, x = 4): MeshBuilder => { const m = new MeshBuilder(); plantVineyard(m, w, x, 5, rules.clutter.crops[crop]!, season, 3, () => true); return m; };
const house = (w: World, x: number, y: number): MeshBuilder => { const m = new MeshBuilder(); houseModel(m, w, unitTiles(w, x, y)); return m; };

describe('citrusové zahrady', () => {
  it('v zimě mají sklo a sníh jen na prknech, v létě nic z toho', () => {
    for (const crop of ['citrony', 'pomerance']) {
      const w = hill(crop);
      const [summer, winter] = [plant(w, crop, 'summer'), plant(w, crop, 'winter')];
      expect(summer.glass).toHaveLength(0);
      expect(winter.glass.length).toBeGreaterThan(0);
      expect([...summer.part().surface].some((s) => s >= SHELTERED)).toBe(false);
      const p = winter.part();
      // Otevřené plochy, které míří vzhůru, jsou jen střecha; pod ní už žádná není.
      const up = (i: number): boolean => p.normal[i * 3 + 1]! > 0.6;
      const open = [...p.surface].flatMap((s, i) => (s < SHELTERED && up(i) ? [p.position[i * 3 + 1]!] : []));
      const dry = [...p.surface].flatMap((s, i) => (s >= SHELTERED && up(i) ? [p.position[i * 3 + 1]!] : []));
      expect(dry.length).toBeGreaterThan(100);
      const roof = open.filter((h) => h > Math.min(...dry) + 0.5);
      expect(roof.length).toBeGreaterThan(20);
      expect(rules.clutter.crops[crop]!.seasons.winter.state).toBe('grown');
    }
  });
});

describe('věci v polích', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => i);
  it('po sklizni přibudou stohy, na podzim ne strašáci, a stejné pole dostane vždy totéž', () => {
    const grain = Object.entries(rules.clutter.crops).find(([, c]) => c.look === 'grain')!;
    const [id, crop] = grain;
    for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
      const a = ids.map((i) => fieldItem(rules, crop, season, i));
      expect(ids.map((i) => fieldItem(rules, crop, season, i))).toEqual(a);
      const some = a.filter((k) => k !== null).length / ids.length;
      expect(some).toBeGreaterThan(0.01); expect(some).toBeLessThan(0.35);
      const stubble = crop.seasons[season].state === 'stubble';
      for (const k of new Set(a)) if (k) expect(rules.clutter.items[k]!.harvest === true, `${season} ${k}`).toBe(stubble);
    }
    const things = new Map<number, string>();
    dressFields(rules, 'summer', ids.map((i) => [i, id] as const), things);
    expect(things.size).toBeGreaterThan(20);
    expect([...things.keys()].every((k) => k % SLOTS >= CENTER)).toBe(true);
    expect(fieldItem(rules, rules.clutter.crops.vinice!, 'summer', 5)).toBeNull();
  });
  it('smazat jdou po jednom a se zrušením pole zmizí', () => {
    const w = custom(32, () => 3);
    const tiles = Array.from({ length: 30 * 30 }, (_, i) => w.tile(1 + (i % 30), 1 + Math.floor(i / 30)));
    w.apply({ type: 'field', tiles, crop: 'psenice', dress: true });
    const n = w.clutter.size;
    expect(n).toBeGreaterThan(5);
    const [key] = [...w.clutter.keys()];
    w.apply({ type: 'clutter', tile: Math.floor(key! / SLOTS), slot: key! % SLOTS, kind: null });
    expect(w.clutter.size).toBe(n - 1);
    expect(w.fields[Math.floor(key! / SLOTS)]).toBeTruthy();
    w.apply({ type: 'field', tiles, crop: null });
    expect(w.clutter.size).toBe(0);
  });
});

describe('popínavky', () => {
  const build = (): World => flat([at(6, 6, 'mestska', ['kamen', 'kamen', 'kamen']), at(7, 6, 'mestska', ['kamen', 'kamen', 'kamen'])]);
  const climb = (w: World, kind: 'brectan' | 'ruze' | null, side = 1): void => w.apply({ type: 'vine', tile: w.tile(6, 6), side, kind });
  it('zasadí se, nakreslí, uloží, vrátí zpět a odstraní', () => {
    for (const kind of ['brectan', 'ruze'] as const) {
      const w = build();
      const side = [0, 1, 2, 3].find((d) => vineProblem(w, 6, 6, d) === null)!;
      const bare = house(w, 6, 6).part().position.length;
      climb(w, kind, side);
      const m = house(w, 6, 6);
      expect(m.marks.get(kind)).toBe(1);
      expect(m.part().position.length).toBeGreaterThan(bare + 900);
      const again = World.load(structuredClone(w.save()), rules);
      expect(again.structureAt(6, 6)!.house!.vines).toEqual([{ d: side, kind }]);
      climb(w, null, side);
      expect(w.structureAt(6, 6)!.house!.vines ?? []).toEqual([]);
      expect(house(w, 6, 6).part().position.length).toBe(bare);
    }
  });
  it('mezi domy a do vnitřní zdi se nesází', () => {
    expect(vineProblem(build(), 6, 6, 0)).not.toBeNull();
  });
  it('roste od země nahoru a zůstane v šířce svého čtverce', () => {
    const w = build();
    const side = 1;
    const n = house(w, 6, 6).part().position.length;
    climb(w, 'brectan', side);
    const p = house(w, 6, 6).part().position.slice(n);
    const [xs, ys] = [p.filter((_, i) => i % 3 === 0), p.filter((_, i) => i % 3 === 1)];
    expect(Math.min(...xs)).toBeGreaterThan(5.9); expect(Math.max(...xs)).toBeLessThan(7.1);
    expect(Math.min(...ys)).toBeLessThan(w.ground(6.5, 7.05) + 0.1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1);
  });
});

describe('schodiště mezi střechami', () => {
  const F = (n: number): string[] => Array<string>(n).fill('kamen');
  const castle = (): World => flat([at(6, 6, 'hradni', F(2)), at(7, 6, 'hradni', F(3)), at(8, 6, 'hradni', F(5))]);
  it('spojí střechy o patro, po schodech se projde a kreslí se', () => {
    const w = castle();
    const home = homeAt(w, 6, 6)!;
    expect(home.roof.size, 'hradní dům má ploché střechy').toBe(3);
    expect(roofClimbProblem(w, 6, 6, 0)).toBeNull();
    expect(roofClimbProblem(w, 7, 6, 2)).not.toBeNull();
    expect(roofClimbProblem(w, 7, 6, 0)).toMatch(/víc než jedno/);
    const [a, b] = [w.tile(6, 6), w.tile(7, 6)];
    const reach = (): boolean => { let hit = false; roofSteps(w, 6, 6, (x, y) => { hit ||= w.tile(x, y) === b; }); return hit; };
    expect(reach()).toBe(false);
    for (const kind of ['schody_strecha_drevo', 'schody_strecha_kamen']) {
      w.apply({ type: 'clutter', tile: a, slot: 0, kind });
      expect(w.clutter.get(a * SLOTS)).toBe(kind);
      expect(house(w, 6, 6).marks.get('schody_strecha')).toBe(1);
    }
    expect(reach()).toBe(true);
    let last = -Infinity;
    for (let t = 0.02; t < 1; t += 0.02) { const s = roofClimbSpot(w, 6.5 + t, 6.5)!; expect(s.h).toBeGreaterThanOrEqual(last - 1e-9); last = s.h; }
    expect(last).toBeCloseTo(home.roof.get(b)!, 3);
    w.apply({ type: 'clutter', tile: a, slot: 0, kind: null });
    expect(house(w, 6, 6).marks.has('schody_strecha')).toBe(false);
  });
});
