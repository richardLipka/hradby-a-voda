import { MeshBuilder } from '../../render/meshBuilder';
import { arrow, chassis, GOLD, hex, HIDE, IRON, pennant, STRING, TIMBER, type UnitModel, type UnitShape, wheel } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Balista: obří kuše na dvoukolovém podvozku. */
function shape(side: string): UnitShape {
  const b = new MeshBuilder();
  chassis(b, 0.5, 0.24, 0.13);
  for (const z of [-0.07, 0.07]) { b.branch([0.12, 0.15, z * 1.5], [0, 0.36, z], 0.02, 0.018, TIMBER, 5); b.branch([-0.16, 0.15, z * 1.5], [0, 0.36, z], 0.02, 0.018, TIMBER, 5); }
  b.branch([0, 0.36, -0.1], [0, 0.36, 0.1], 0.02, 0.02, IRON, 6, true);
  b.branch([-0.24, 0.14, 0], [-0.44, 0.03, 0], 0.018, 0.014, TIMBER, 5, true);
  pennant(b, [-0.2, 0.15, 0.1], 0.5, side);
  const t = new MeshBuilder();
  t.box(0.02, 0, 0.66, 0.06, -0.02, 0.025, TIMBER);
  for (const z of [-0.024, 0.024]) t.box(0.05, z, 0.6, 0.012, 0.025, 0.045, hex('#a87a4c'));
  // Rám se svazky šlach, ve kterých jsou zaražená ramena.
  t.box(0.22, 0, 0.05, 0.26, -0.065, -0.035, TIMBER); t.box(0.22, 0, 0.05, 0.26, 0.085, 0.115, TIMBER);
  for (const s of [-1, 1]) {
    t.branch([0.22, -0.04, s * 0.1], [0.22, 0.09, s * 0.1], 0.026, 0.026, STRING, 7);
    t.box(0.22, s * 0.1, 0.07, 0.06, 0.112, 0.128, GOLD);
    t.branch([0.23, 0.025, s * 0.1], [0.12, 0.025, s * 0.36], 0.018, 0.011, hex('#a87a4c'), 5, true);
    t.branch([0.12, 0.027, s * 0.355], [-0.17, 0.035, 0], 0.005, 0.005, STRING, 3);
    t.box(0.248, s * 0.1, 0.008, 0.05, -0.03, 0.082, hex(side));
  }
  t.branch([-0.28, 0, -0.085], [-0.28, 0, 0.085], 0.012, 0.012, HIDE, 5, true);
  return {
    body: b.build(), tool: t.build(), nock: arrow('sip', 0.5, true).scale(1, 2.2, 2.2), nockAt: [0.34, 0.05], wheel: wheel(0.13), axles: [[0.02, 0.17], [0.02, -0.17]], rest: [0, 0.38, 0, 0.05], load: [0, 0.38, 0, 0.05], aim: [0, 0.38, 0, 0.05], wide: 0.45, tall: 0.75,
    work: ({ beat }) => [beat < 0.25 ? -0.05 * (1 - beat / 0.25) : 0, 0.38, 0, 0.05],
  };
}
export default {
  icon: line('M5 26 29 6', C.WOOD, 3.4) + line('M12 5Q24 8 28 21', C.DEEP, 3) + line('M12 5 11 21 28 21', C.CREAM, 1.3) + p('M24 7 30 4 28 10Z', C.STONE) + circle(10, 25, 4.4, C.DEEP) + circle(10, 25, 1.4, C.GOLD) + line('M14 29H24L20 15', C.WOOD, 2),
  shape,
} satisfies UnitModel;
