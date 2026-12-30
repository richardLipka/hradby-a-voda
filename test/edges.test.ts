import { describe, expect, it } from 'vitest';
import { ghostGeometry } from '../src/render/clutterView';
import { quayModel } from '../src/render/quayModel';
import { WaterSurface } from '../src/render/waterSurface';
import { clutterProblem, SLOTS } from '../src/sim/clutter';
import { baseOf, edgeOf, footOf, overWater, pierAt } from '../src/sim/edges';
import { bevelDrop, isQuay } from '../src/sim/quays';
import { type SaveFile, World } from '../src/sim/world';
import { custom, rules, run } from './helpers';

/** Jezero se šikmým břehem: za čarou x + y = 22 je dno o dvě úrovně níž. */
function slant(size = 24): World {
  const w = custom(size, (x, y) => (x + y > 22 && x < size - 2 && y < size - 2 ? 1 : 3));
  for (let c = 0; c < w.water.n; c++) if (!w.water.sea[c]) w.water.depth[c] = Math.max(0, 1 - w.water.bed[c]!);
  w.water.wakeAll();
  run(w, 1);
  return w;
}
/** Čtverce, které se dotýkají jen rohem, jak je položí šikmo tažená cesta. */
const chain = (w: World, from = 6, to = 15): number[] => Array.from({ length: to - from + 1 }, (_, i) => w.tile(from + i, 21 - from - i));
const total = (w: World): number => w.water.depth.reduce((a, b) => a + b, 0);
const put = (w: World, x: number, y: number, slot: number, kind: string): string | null => {
  w.events.length = 0;
  w.apply({ type: 'clutter', tile: w.tile(x, y), slot, kind });
  return w.events[0]?.text ?? null;
};

describe('šikmé nábřeží', () => {
  it('čtverce dotýkající se rohem spojí trojúhelníky a hrana je rovná', () => {
    const w = slant();
    const before = total(w);
    w.apply({ type: 'road', tiles: chain(w), road: 'kamenna' });
    expect(chain(w).every((t) => w.quays[t] !== -128)).toBe(true);
    expect([w.bevels[w.tile(10, 12)], w.bevels[w.tile(11, 11)]]).toEqual([1, 1]);
    expect(w.ground(10.2, 12.2)).toBe(1.5);
    expect(w.ground(10.8, 12.8)).toBeLessThan(1);
    // Kolmo k hraně je pod každým jejím místem stejný schod.
    expect(new Set([9, 10, 11, 12].map((x) => bevelDrop(w, x, 22 - x).toFixed(3))).size).toBe(1);
    expect(total(w)).toBeCloseTo(before, 6);
    run(w, 6);
    expect(w.depthAt(10.3, 12.3)).toBeLessThan(0.02);
    expect(w.depthAt(10.9, 12.9)).toBeGreaterThan(0.2);
  });
  it('hladina podél šikmé hrany je vodorovná a zeď se nakreslí', () => {
    const w = slant();
    w.apply({ type: 'road', tiles: chain(w), road: 'kamenna' });
    run(w, 6);
    const s = new WaterSurface(w);
    s.update();
    const near: number[] = [];
    for (let i = 0; i < s.quads * 4; i++) { const [x, z] = [s.pos[i * 3]!, s.pos[i * 3 + 2]!]; if (x > 9 && x < 13 && x + z > 22.9 && x + z < 24 && s.data[i * 4]! > 0.1) near.push(s.pos[i * 3 + 1]!); }
    expect(near.length).toBeGreaterThan(10);
    expect(Math.max(...near) - Math.min(...near)).toBeLessThan(0.05);
    expect(quayModel(w).part().position.length).toBeGreaterThan(500);
  });
  it('po šikmé dlážděné cestě se dá dojít a do vody se z ní neskočí', () => {
    const w = custom(24, (x, y) => (x + y > 22 && x < 22 && y < 22 ? 1 : 5), { units: [{ kind: 'worker', x: 7, y: 14 }] });
    for (let c = 0; c < w.water.n; c++) if (!w.water.sea[c]) w.water.depth[c] = Math.max(0, 2 - w.water.bed[c]!);
    w.apply({ type: 'road', tiles: chain(w), road: 'kamenna' });
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 13, y: 8 });
    expect(w.units[0]!.path.length).toBeGreaterThan(0);
    w.events.length = 0;
    w.apply({ type: 'move', unit: w.units[0]!.id, x: 16, y: 16 });
    expect(w.events.map((e) => e.text)).toContain('Tam se nedá dojít.');
  });
  it('roh pravoúhlého přístavu zůstane pravoúhlý', () => {
    const w = custom(24, () => 3);
    w.apply({ type: 'level', x0: 8, y0: 8, x1: 16, y1: 16, level: 1 });
    const ring: number[] = [];
    for (let y = 7; y <= 16; y++) for (let x = 7; x <= 16; x++) if (x === 7 || y === 7 || x === 16 || y === 16) ring.push(w.tile(x, y));
    w.apply({ type: 'road', tiles: ring, road: 'rovny', quay: 'on' });
    expect(isQuay(w, 7, 7)).toBe(true);
    expect(w.bevels.some((b) => b > 0)).toBe(false);
  });
  it('zmizí s dlažbou a po načtení je stejné', () => {
    const w = slant();
    w.apply({ type: 'road', tiles: chain(w), road: 'kamenna' });
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(back.bevels).toEqual(w.bevels);
    expect(back.water.bed).toEqual(w.water.bed);
    w.apply({ type: 'road', tiles: chain(w), road: null });
    expect(w.bevels.some((b) => b > 0)).toBe(false);
    expect(w.ground(10.2, 12.2)).toBeLessThan(1.5);
  });
});

describe('schody, žebříky a pacholata', () => {
  /** Rovné nábřeží na jihu jezera a molo do vody. */
  const port = (kind = 'molo_prkna'): World => {
    const w = slant();
    w.apply({ type: 'road', tiles: chain(w), road: 'kamenna' });
    for (let y = 14; y < 19; y++) w.apply({ type: 'clutter', tile: w.tile(14, y), slot: 4, kind });
    run(w, 1);
    return w;
  };
  it('patří na hranu nad vodou, na šikmou i na molo', () => {
    const w = port();
    expect(put(w, 5, 5, 0, 'schody_voda')).toMatch(/hranu/);
    expect(put(w, 5, 5, 0, 'zebrik')).toMatch(/hranu/);
    for (const [i, kind] of ['schody_voda', 'schody_dvoje', 'zebrik_zed', 'pachole_velke', 'pachole_dvojite'].entries()) expect(put(w, 8 + i, 14 - i, 0, kind)).toBeNull();
    for (const [i, kind] of ['schody_drevo', 'schody_drevo_dvoje', 'zebrik', 'uvaziste_kuly', 'sudy_rada'].entries()) expect(put(w, 14, 14 + i, 0, kind)).toBeNull();
    // U spojené strany mola se nestaví a jeřáb na ně nepatří.
    expect(put(w, 14, 15, 1, 'uvaziste_kuly')).toMatch(/kraji/);
    expect(put(w, 14, 15, 2, 'sud')).toMatch(/molo/);
  });
  it('vedou pod hladinu a kreslí se ve výšce hrany', () => {
    for (const mole of ['molo_prkna', 'molo_kamen']) {
      const w = port(mole);
      for (const [x, y] of [[10, 12], [14, 16]] as const) for (const kind of ['schody_voda', 'schody_dvoje', 'zebrik_zed', 'schody_drevo', 'schody_drevo_dvoje', 'zebrik']) {
        const e = edgeOf(w, x, y, 0)!;
        const level = w.water.surface(w.cellAt(e.px + e.out[0] * 0.25, e.pz + e.out[1] * 0.25));
        expect(footOf(w, e)).toBeLessThan(level);
        expect(e.deck).toBeGreaterThan(level);
        const g = ghostGeometry(w, [[w.tile(x, y) * SLOTS, kind]], []);
        g.computeBoundingBox();
        const { min, max } = g.boundingBox!;
        expect(max.y).toBeGreaterThan(e.deck - 0.12);
        expect(max.y).toBeLessThan(e.deck + 0.4);
        expect(min.y).toBeLessThan(level);
        // Leží u středu hrany, ne za rohem.
        expect(Math.hypot((min.x + max.x) / 2 - e.px, (min.z + max.z) / 2 - e.pz)).toBeLessThan(0.6);
      }
    }
  });
  it('schody a člun na jedno místo nejdou', () => {
    const w = port();
    expect(put(w, 15, 15, 2, 'clunek')).toBeNull();
    expect(put(w, 14, 15, 0, 'schody_drevo')).toMatch(/loď/);
    expect(put(w, 14, 16, 0, 'schody_drevo')).toBeNull();
    expect(put(w, 15, 16, 2, 'clunek')).toMatch(/schody/);
    expect(put(w, 10, 12, 2, 'clunek')).toBeNull();
    expect(put(w, 10, 12, 4, 'veslice')).toMatch(/šikmé/);
  });
  it('zmizí s molem i s hranou', () => {
    const w = port();
    put(w, 14, 16, 0, 'uvaziste_kuly');
    put(w, 14, 15, 0, 'schody_drevo');
    put(w, 10, 12, 0, 'zebrik');
    w.apply({ type: 'clutter', tile: w.tile(14, 16), slot: 4, kind: null });
    expect(w.clutter.has(w.tile(14, 16) * SLOTS)).toBe(false);
    expect(w.clutter.get(w.tile(14, 15) * SLOTS)).toBe('schody_drevo');
    w.apply({ type: 'clutter', tile: w.tile(15, 15), slot: 4, kind: 'molo_prkna' });
    expect(w.clutter.has(w.tile(14, 15) * SLOTS)).toBe(false);
    w.apply({ type: 'road', tiles: chain(w), road: null });
    expect([...w.clutter.values()].filter((k) => k !== 'molo_prkna')).toEqual([]);
  });
  it('náhodné vybavení nechá mezi věcmi mezery, na nábřeží i na molech', () => {
    const kinds = new Set<string>();
    let onPier = 0;
    for (let round = 0; round < 6; round++) {
      const w = port(round % 2 ? 'molo_kamen' : 'molo_prkna');
      for (let i = 0; i < round * 7; i++) w.rng.int(5);
      w.apply({ type: 'furnish', x0: 1, y0: 1, x1: 22, y1: 22, groups: ['nabrezi'], density: 1, land: null });
      const spots: { kind: string; x: number; z: number }[] = [];
      let edges = 0;
      for (let y = 1; y < 23; y++) for (let x = 1; x < 23; x++) for (let d = 0; d < 4; d++) {
        const e = edgeOf(w, x, y, d);
        if (!e || !overWater(w, e)) continue;
        edges++;
        const kind = w.clutter.get(w.tile(x, y) * SLOTS + d);
        if (!kind) continue;
        kinds.add(kind);
        if (baseOf(w, x, y) === 'wood') expect(rules.clutter.items[kind]!.stone, kind).toBeUndefined();
        if (pierAt(w, x, y)) onPier++;
        spots.push({ kind, x: e.px, z: e.pz });
      }
      expect(spots.length).toBeGreaterThan(2);
      expect(spots.length).toBeLessThan(edges * 0.6);
      spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
        const far = Math.hypot(a.x - b.x, a.z - b.z);
        expect(far).toBeGreaterThanOrEqual(1.8);
        if (a.kind === b.kind) expect(far).toBeGreaterThanOrEqual(rules.clutter.items[a.kind]!.gap ?? 4);
      }));
    }
    expect(onPier).toBeGreaterThan(3);
    for (const k of ['schody', 'zebrik', 'pachole']) expect([...kinds].some((n) => n.startsWith(k))).toBe(true);
  });
});

describe('dřevěné nábřeží a materiály', () => {
  const shore = (road: string): World => { const w = slant(); w.apply({ type: 'road', tiles: chain(w), road }); run(w, 1); return w; };
  it('z prken vznikne dřevěné nábřeží, i šikmé, a má jinou zeď než kamenné', () => {
    const sizes = ['prkna', 'drevena', 'rovny'].map((road) => {
      const w = shore(road);
      expect(chain(w).every((t) => w.quays[t] !== -128)).toBe(true);
      expect(w.bevels[w.tile(10, 12)]).toBe(1);
      expect(baseOf(w, 10, 12)).toBe(road === 'rovny' ? 'stone' : 'wood');
      return quayModel(w).part().position.length;
    });
    expect(sizes[0]).toBe(sizes[1]);
    expect(sizes[0]).not.toBe(sizes[2]);
  });
  it('kamenné věci jen na kámen nebo zem, dřevěné na cokoli', () => {
    const [wood, stone] = [shore('prkna'), shore('rovny')];
    for (const [kind, r] of Object.entries(rules.clutter.items)) {
      if (r.cut || r.place === 'edge' || r.water || r.rampart || (r.place === 'center' && r.joins)) continue;
      const at: [number, number, number] = r.edge !== undefined || r.pier ? [10, 12, 0] : [10, 11, r.place === 'center' ? 4 : 0];
      expect(put(stone, ...at, kind), kind).toBeNull();
      if (r.stone) expect(put(wood, ...at, kind), kind).toMatch(/prkna/); else expect(put(wood, ...at, kind), kind).toBeNull();
    }
    expect(put(wood, 4, 4, 4, 'kasna')).toBeNull();
  });
  it('po předělání na prkna se kamenné věci vymění za dřevěné, nebo zmizí', () => {
    const w = shore('rovny');
    put(w, 9, 13, 0, 'schody_voda');
    put(w, 12, 10, 0, 'pachole_velke');
    put(w, 10, 11, 4, 'socha_lev');
    put(w, 11, 10, 4, 'spalek');
    w.events.length = 0;
    w.apply({ type: 'road', tiles: chain(w), road: 'prkna' });
    expect([...w.clutter.values()].sort()).toEqual(['schody_drevo', 'spalek', 'uvaziste_kuly']);
    expect(w.events.map((e) => e.text).join()).toMatch(/Kamenné věci/);
  });
  it('starší uložená hra s kamenem na dřevěném mole se při načtení opraví', () => {
    const w = shore('rovny');
    w.apply({ type: 'clutter', tile: w.tile(14, 14), slot: 4, kind: 'molo_prkna' });
    w.clutter.set(w.tile(14, 14) * SLOTS, 'pachole_velke');
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect(back.clutter.get(back.tile(14, 14) * SLOTS)).toBe('uvaziste_kuly');
  });
});

describe('schodiště vyříznutá do nábřeží', () => {
  /** Rovný břeh: do řádku 11 nábřeží, od řádku 12 voda; v řádku 11 zůstávají mezery. */
  const bank = (road: string, holes: number[]): World => {
    const w = custom(24, (x, y) => (y <= 11 || y > 21 || x < 3 || x > 21 ? 3 : 0));
    for (let c = 0; c < w.water.n; c++) if (!w.water.sea[c]) w.water.depth[c] = Math.max(0, 1 - w.water.bed[c]!);
    w.water.wakeAll();
    w.apply({ type: 'road', tiles: Array.from({ length: 16 }, (_, i) => 4 + i).filter((x) => !holes.includes(x)).map((x) => w.tile(x, 11)), road, quay: 'on' });
    run(w, 1);
    w.events.length = 0;
    return w;
  };
  it('podél hrany i kolmo dovnitř: schody klesají, voda do nich zateče a nic se neztratí', () => {
    for (const [road, kinds] of [['rovny', ['schody_podel', 'schody_zarez']], ['prkna', ['schody_podel_drevo', 'schody_zarez_drevo']]] as const) for (const kind of kinds) {
      const w = bank(road, []);
      const before = total(w);
      expect(put(w, 10, 11, 1, kind), kind).toBeNull();
      const s = w.stairs.get(w.tile(10, 11))!;
      expect(s.top).toBe(1.5);
      expect(s.foot).toBeLessThan(1);
      run(w, 5);
      expect(w.ground(10.5, 11.95)).toBeLessThan(1.5);
      const [lx, lz] = s.cut === 'along' ? [s.flip ? 10.9 : 10.1, 11.9] : [10.5, 11.9];
      expect(w.depthAt(lx, lz), kind).toBeGreaterThan(0.05);
      expect(total(w)).toBeCloseTo(before, 1);
      expect(clutterProblem(w, 'sudy_rada', 10, 11, 0)).toMatch(/schodiště/);
      // Po smazání je dlažba zase celá a suchá.
      w.apply({ type: 'clutter', tile: w.tile(10, 11), slot: 1, kind: null });
      expect(w.stairs.size).toBe(0);
      expect(w.ground(10.5, 11.95)).toBe(1.5);
      expect(w.depthAt(lx, lz)).toBe(0);
      expect(total(w)).toBeCloseTo(before, 1);
    }
  });
  it('v mezeře se kterékoli schody změní na schodiště přes celou mezeru', () => {
    for (const holes of [[10], [10, 11], [10, 11, 12]]) {
      const w = bank('rovny', holes);
      w.apply({ type: 'clutter', tile: w.tile(10, 11), slot: 1, kind: 'schody_voda' });
      expect(w.events).toEqual([]);
      expect([...w.clutter.values()]).toEqual(holes.map(() => 'schody_mezera'));
      expect([...w.stairs.values()].every((s) => s.cut === 'gap' && s.top > 1.4 && s.foot < 1)).toBe(true);
      w.apply({ type: 'clutter', tile: w.tile(holes[0]!, 11), slot: 1, kind: null });
      expect(w.clutter.size).toBe(0);
    }
    const side = bank('prkna', [10]);
    side.apply({ type: 'clutter', tile: side.tile(9, 11), slot: 0, kind: 'schody_drevo' });
    expect([...side.clutter.values()]).toEqual(['schody_mezera_drevo']);
    const ahead = bank('rovny', [10, 11]);
    ahead.apply({ type: 'clutter', tile: ahead.tile(11, 12), slot: 3, kind: 'schody_dvoje' });
    expect([...ahead.clutter.values()]).toEqual(['schody_mezera', 'schody_mezera']);
    const wide = bank('rovny', [10, 11, 12, 13]);
    expect(put(wide, 11, 11, 1, 'schody_mezera')).toMatch(/mezery/);
  });
  it('náhodné vybavení dá do mezery schodiště a na dřevo nic kamenného', () => {
    for (const road of ['rovny', 'prkna']) {
      const w = bank(road, [10]);
      w.apply({ type: 'furnish', x0: 3, y0: 10, x1: 20, y1: 13, groups: ['nabrezi'], density: 1, land: null });
      expect(w.clutter.get(w.tile(10, 11) * SLOTS + 1)).toBe(road === 'prkna' ? 'schody_mezera_drevo' : 'schody_mezera');
      if (road === 'prkna') for (const k of w.clutter.values()) expect(rules.clutter.items[k]!.stone, k).toBeUndefined();
    }
  });
  it('uložená hra i mapa vrátí schodiště přesně, i když hladina klesla', () => {
    const w = bank('rovny', [10]);
    put(w, 6, 11, 1, 'schody_podel');
    put(w, 10, 11, 1, 'schody_mezera');
    for (let c = 0; c < w.water.depth.length; c++) w.water.depth[c]! *= 0.6;
    run(w, 1);
    const back = World.load(JSON.parse(JSON.stringify(w.save())) as SaveFile, rules);
    expect([...back.stairs]).toEqual([...w.stairs]);
    expect([...back.water.depth]).toEqual([...w.water.depth]);
    expect([...new World(w.toMap('a', 'A', ''), rules).stairs.values()]).toEqual([...w.stairs.values()]);
  });
  it('bez nábřeží schodiště zmizí a hra to řekne', () => {
    const w = bank('rovny', []);
    put(w, 10, 11, 1, 'schody_zarez');
    w.events.length = 0;
    w.apply({ type: 'road', tiles: [w.tile(10, 11)], road: null });
    expect([w.stairs.size, w.clutter.size]).toEqual([0, 0]);
  });
});
