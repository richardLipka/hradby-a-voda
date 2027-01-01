import { describe, expect, it } from 'vitest';
import { modelOf, poolsOf } from '../src/render/clutterView';
import { CAMPS, type Camp, isGear, tentAt, tentsOf } from '../src/sim/camp';
import { CENTER, SLOTS } from '../src/sim/clutter';
import { itemBurns } from '../src/sim/fuel';
import { World } from '../src/sim/world';
import { smiStany, stanNa, tabor } from '../src/sit/pokladani';
import { vytvor } from '../src/sit/generator';
import { Krajina, rovina } from '../src/sit/krajina';
import { nejblizsiBunka } from '../src/sit/tvarovani';
import { type Obec, Osada, prazdna, zapis } from '../src/sit/osada';
import { custom, rules } from './helpers';

const field = (): World => custom(26, () => 2);
const rect = (w: World, x0: number, y0: number, x1: number, y1: number): number[] => { const out: number[] = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push(w.tile(x, y)); return out; };
const pitch = (w: World, tiles: number[], kind: string, o: { turn?: number | null; gear?: boolean } = {}): void => { w.apply({ type: 'camp', do: 'pitch', tiles, kind, turn: o.turn ?? null, gear: o.gear ?? false }); };
const gear = (w: World): string[] => [...w.clutter.values()].filter((k) => isGear(w, k));
const why = (w: World): string | undefined => w.events.at(-1)?.text;

describe('tábor', () => {
  it('každý tábor má svoje stany a všechny mají model i hoří', () => {
    for (const camp of Object.keys(CAMPS) as Camp[]) {
      const list = tentsOf(rules, camp).map(([id]) => id);
      expect(list).toContain(CAMPS[camp].first);
      expect(list).toContain('plachta');
      expect(list.length).toBeGreaterThanOrEqual(4);
    }
    for (const [id, r] of Object.entries(rules.clutter.items)) if (r.tent || r.camp) { expect(modelOf(id, { seed: 3, season: 'summer' }).part().position.length, id).toBeGreaterThan(60); if (r.tent) expect(itemBurns(rules, id), id).toBe(true); }
  });
  it('dlouhý stan se prodlouží podél řady, přístřešek do stran', () => {
    for (const [kind, tiles] of [['stan_acko', [5, 5, 5, 8]], ['stan_acko', [5, 5, 8, 5]], ['stan_jidelna', [5, 5, 5, 8]], ['plachta', [5, 5, 8, 5]], ['stan_maly_arab', [5, 5, 5, 8]]] as const) {
      const w = field();
      pitch(w, rect(w, tiles[0], tiles[1], tiles[2], tiles[3]), kind);
      const runs = [...poolsOf(w, w.clutter).values()].map((p) => Number(p.run!.ahead) + Number(p.run!.behind));
      expect(runs.sort(), `${kind} ${tiles.join()}`).toEqual([1, 1, 2, 2]);
    }
    // Dvě řady vedle sebe zůstanou dva stany.
    const w = field();
    pitch(w, rect(w, 5, 5, 6, 8), 'stan_acko');
    expect([...poolsOf(w, w.clutter).values()].every((p) => Number(p.run!.ahead) + Number(p.run!.behind) >= 1)).toBe(true);
    expect(new Set([...w.clutter.keys()].map((k) => k % SLOTS)).size).toBe(1);
  });
  it('čtverec šlechtických stanů dá kulatý stan a pavilon', () => {
    const w = field();
    pitch(w, rect(w, 3, 3, 4, 4), 'stan_gotika');
    pitch(w, rect(w, 8, 8, 10, 10), 'stan_arab');
    const pools = [...poolsOf(w, w.clutter)];
    expect(pools.filter(([, p]) => p.round)).toHaveLength(4);
    expect(pools.filter(([, p]) => p.pavilion)).toHaveLength(9);
  });
  it('vybavení přibude samo, jen u stanů a ne před vchod', () => {
    const w = field();
    for (const [x, y] of [[6, 6], [10, 6], [6, 10], [10, 10]] as const) pitch(w, [w.tile(x, y)], 'stan_zvon', { gear: true });
    expect(gear(w).length).toBeGreaterThan(4);
    for (const [k, kind] of w.clutter) {
      if (!isGear(w, kind)) continue;
      const t = Math.floor(k / SLOTS);
      expect(rect(w, (t % w.w) - 2, Math.floor(t / w.w) - 2, (t % w.w) + 2, Math.floor(t / w.w) + 2).some((o) => tentAt(w, o))).toBe(true);
      expect(rules.clutter.items[kind]!.lands).toContain('evropa');
    }
    expect([...w.clutter].filter(([k, kind]) => k >= w.tile(6, 7) * SLOTS + CENTER && k < (w.tile(6, 7) + 1) * SLOTS && isGear(w, kind))).toHaveLength(0);
  });
  it('bez vybavení nic nepřibude; přidat a uklidit jde i zvlášť, stany zůstanou', () => {
    const w = field();
    pitch(w, [w.tile(8, 8), w.tile(12, 8)], 'stan_arab');
    expect(gear(w)).toHaveLength(0);
    w.apply({ type: 'camp', do: 'equip', tiles: rect(w, 5, 5, 15, 11), land: 'poust' });
    expect(gear(w).length).toBeGreaterThan(0);
    w.apply({ type: 'camp', do: 'tidy', tiles: rect(w, 5, 5, 15, 11) });
    expect(gear(w)).toHaveLength(0);
    expect(w.clutter.size).toBe(2);
    w.events.length = 0;
    w.apply({ type: 'camp', do: 'equip', tiles: [w.tile(20, 20)], land: null });
    expect(why(w)).toContain('kolem stanů');
  });
  it('zbouraný stan vezme vybavení s sebou, cizí věci a vybavení druhého stanu nechá', () => {
    const w = field();
    pitch(w, [w.tile(6, 6)], 'stan_gotika', { gear: true });
    pitch(w, [w.tile(18, 18)], 'stan_gotika', { gear: true });
    w.apply({ type: 'clutter', tile: w.tile(7, 7), slot: CENTER, kind: 'lavicka' });
    const bench = [...w.clutter.values()].includes('lavicka');
    const far = [...w.clutter].filter(([k]) => Math.floor(k / SLOTS) >= w.tile(0, 14));
    w.apply({ type: 'camp', do: 'strike', tiles: [w.tile(6, 6)] });
    expect([...w.clutter].filter(([k, kind]) => Math.floor(k / SLOTS) < w.tile(0, 14) && kind !== 'lavicka')).toHaveLength(0);
    expect([...w.clutter.values()].includes('lavicka')).toBe(bench);
    expect([...w.clutter].filter(([k]) => Math.floor(k / SLOTS) >= w.tile(0, 14))).toEqual(far);
  });
  it('klik otočí, zpět vrátí, uloží se a načte', () => {
    const w = field();
    pitch(w, [w.tile(6, 6)], 'stan_acko', { gear: true });
    const before = new Map(w.clutter);
    const mark = w.mark();
    w.apply({ type: 'camp', do: 'turn', tiles: [w.tile(6, 6)] });
    expect(tentAt(w, w.tile(6, 6))!.slot).toBe(CENTER + 1);
    expect(World.load(JSON.parse(JSON.stringify(w.save())), rules).clutter).toEqual(w.clutter);
    w.restore(mark);
    expect(w.clutter).toEqual(before);
  });
  it('do vody ani na dům se stan nepostaví', () => {
    const w = field();
    w.apply({ type: 'build', structure: 'house', tiles: [w.tile(8, 8)], ruined: false, free: true });
    pitch(w, [w.tile(8, 8)], 'stan_gotika');
    expect(w.clutter.size).toBe(0);
    expect(why(w)).toBeTruthy();
  });
});

describe('tábor na křivé síti', () => {
  const g = vytvor({ velikost: 7 });
  const kraj = (): { os: Osada; o: Obec } => {
    const t = { ...rovina(g), okoli: 'drzi' as const };
    const os = new Osada(g, rules);
    os.vysky = t.urovne;
    const k = new Krajina(g, rules, t);
    k.obnovVodu();
    os.voda = k;
    return { os, o: prazdna() };
  };
  const b = (x: number, z: number): number => nejblizsiBunka(g, x, z);
  const veci = (o: Obec): string[] => [...o.veci.values()].filter((k) => rules.clutter.items[k]!.camp);

  it('postaví stany i s vybavením, otočí, uklidí a zbourá', () => {
    const { os, o } = kraj();
    const list = [b(0, 0), b(2.5, 0), b(0, 2.5), b(-2.5, -1)];
    for (const i of list) expect(tabor(os, o, [i], { do: 'pitch', kind: 'stan_acko', turn: null, gear: true })).toBeNull();
    for (const i of list) expect(stanNa(os, o, i)).toBe('stan_acko');
    expect(veci(o).length).toBeGreaterThan(3);
    expect(os.nacti(JSON.parse(JSON.stringify(zapis(o)))).veci).toEqual(o.veci);
    const pred = [...o.veci].find(([, k]) => k === 'stan_acko')![0];
    expect(tabor(os, o, [Math.floor(pred / SLOTS)], { do: 'turn' })).toBeNull();
    expect(o.veci.has(pred)).toBe(false);
    expect(tabor(os, o, g.quads.map((_, i) => i), { do: 'tidy' })).toBeNull();
    expect(veci(o)).toHaveLength(0);
    expect(tabor(os, o, g.quads.map((_, i) => i), { do: 'equip', land: 'evropa' })).toBeNull();
    expect(veci(o).length).toBeGreaterThan(0);
    for (const i of list) expect(tabor(os, o, [i], { do: 'strike' })).toBeNull();
    expect([...o.veci]).toEqual([]);
  });
  it('obdélník stanů se postaví celý a náhled slibuje totéž', () => {
    const { os, o } = kraj();
    const list = os.obdelnik(b(-2, -1), b(2, 1));
    const slib = smiStany(os, o, list, 'stan_jidelna', null);
    expect(tabor(os, o, list, { do: 'pitch', kind: 'stan_jidelna', turn: null, gear: false })).toBeNull();
    expect(list.filter((i) => stanNa(os, o, i))).toEqual(list);
    if (slib) expect([...slib.smi].sort((x, y) => x - y)).toEqual([...list].sort((x, y) => x - y));
    expect(tabor(os, o, [b(5, 5)], { do: 'strike' })).toContain('žádný stan');
  });
});
