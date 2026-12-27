import { describe, expect, it } from 'vitest';
import { validateRules } from '../src/sim/rules';
import { validateMap } from '../src/sim/world';
import { custom, rules, run, world } from './helpers';

describe('stavby', () => {
  it('pravidla v JSON jsou v pořádku', () => expect(validateRules(rules)).toEqual([]));

  it('hradba navazuje rovně i šikmo, ale v rohu nedělá trojúhelník', () => {
    const w = custom(12, () => 0);
    const wall = (x: number, y: number): void => w.apply({ type: 'build', structure: 'wall', tiles: [w.tile(x, y)], free: true });
    wall(4, 4); wall(5, 4); wall(5, 5); wall(6, 6);
    expect(w.wallLinks(5, 5)).toEqual([false, true, false, false, false, false, true, false]);
    expect(w.wallLinks(4, 4)).toEqual([true, false, false, false, false, false, false, false]);
  });

  it('věž pohltí hradbu, hradba věž nepřepíše', () => {
    const w = custom(12, () => 0);
    const t = [w.tile(5, 5)];
    w.apply({ type: 'build', structure: 'wall', tiles: t, free: true });
    w.apply({ type: 'build', structure: 'tower', tiles: t, free: true });
    w.apply({ type: 'build', structure: 'wall', tiles: t, free: true });
    expect(w.structures[t[0]!]!.type).toBe('tower');
  });

  it('podezdívka sahá do výšky nejvyššího rohu', () => {
    const w = custom(12, (x) => (x > 5 ? 4 : 1));
    expect(w.baseHeight(5, 5)).toBe(2);
  });

  it('za suroviny se platí a bez nich se nestaví', () => {
    const w = custom(12, () => 0);
    w.apply({ type: 'build', structure: 'tower', tiles: [w.tile(3, 3), w.tile(5, 5)], free: false });
    expect(w.stock).toEqual({ wood: 40, stone: 16 }); // malá kamenná věž stojí 24 kamene
    expect(w.structures[w.tile(5, 5)]).toBeNull();
    expect(w.events).toHaveLength(1);
  });

  it('na čtverec se vejde nejvýš 5 stromů', () => {
    const w = custom(12, () => 0);
    for (let i = 0; i < 8; i++) w.apply({ type: 'tree', tile: w.tile(4, 4), species: 'dub', size: null, state: 'alive' });
    expect(w.trees[w.tile(4, 4)]).toHaveLength(5);
  });
});

describe('dělník', () => {
  it('dojde na místo a hradbu obejde', () => {
    const w = custom(14, () => 0, { units: [{ kind: 'worker', x: 3, y: 6 }], structures: [3, 4, 5, 6, 7, 8].map((y) => ({ type: 'wall' as const, x: 6, y })) });
    w.apply({ type: 'move', unit: 1, x: 10, y: 6 });
    run(w, 15);
    expect([w.units[0]!.x, w.units[0]!.y]).toEqual([10.5, 6.5]);
  });

  it('přejde převýšení 2, ale ne 3', () => {
    for (const [step, ok] of [[2, true], [3, false]] as const) {
      const w = custom(12, (x) => (x > 6 ? step : 0), { units: [{ kind: 'worker', x: 3, y: 5 }] });
      w.apply({ type: 'move', unit: 1, x: 9, y: 5 });
      expect(w.units[0]!.path.length > 0).toBe(ok);
    }
  });

  it('kácí stromy na pařezy a těží kámen', () => {
    const w = world('udoli');
    const tree = w.trees.findIndex((l, t) => l.length > 0 && w.walkable(t % w.w, Math.floor(t / w.w), 0.2));
    w.apply({ type: 'gather', unit: 1, tile: tree });
    run(w, 40);
    expect(w.stock.wood).toBeGreaterThan(40);
    expect(w.trees[tree]!.some((t) => t.state === 'stump')).toBe(true);
    w.apply({ type: 'gather', unit: 1, tile: w.tile(23, 16) });
    run(w, 30);
    expect(w.stock.stone).toBeGreaterThan(40);
  });
});

it('mapa uložená z editoru je platná', () => {
  const w = world('hraz');
  expect(validateMap(w.toMap('x', 'X', ''))).toEqual([]);
});
