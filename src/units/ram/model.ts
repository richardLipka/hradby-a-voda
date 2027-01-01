import { MeshBuilder, type V3 } from '../../render/meshBuilder';
import { chassis, hex, HIDE, IRON, pennant, STEEL, TIMBER, type UnitModel, type UnitShape, wheel } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Beranidlo: kláda s železnou hlavou na řetězech pod stříškou z kůží. */
function shape(side: string): UnitShape {
  const b = new MeshBuilder();
  chassis(b, 0.84, 0.36, 0.1);
  for (const x of [-0.34, 0, 0.34]) { for (const z of [-0.16, 0.16]) b.box(x, z, 0.035, 0.035, 0.13, 0.5, TIMBER); b.box(x, 0, 0.035, 0.36, 0.48, 0.515, TIMBER); }
  // Střecha z kůží, každý pruh trochu jiný, s okrajem v barvě strany.
  const hides = ['#8a6243', '#75502f', '#96704c', '#7f5937', '#6e4a2b'].map(hex);
  for (let i = 0; i < 5; i++) {
    const [x0, x1] = [-0.46 + i * 0.184, -0.46 + (i + 1) * 0.184];
    for (const s of [-1, 1]) {
      const [low, top]: [V3[], V3[]] = [[[x0, 0.43, s * 0.27], [x1, 0.43, s * 0.27]], [[x0, 0.72, 0], [x1, 0.72, 0]]];
      const [a, c, d, e] = s > 0 ? [low[0]!, low[1]!, top[1]!, top[0]!] : [low[1]!, low[0]!, top[0]!, top[1]!];
      b.quad(a, c, d, e, hides[(i + (s > 0 ? 0 : 2)) % 5]!);
      b.quad(e, d, c, a, hex('#4a3423'));
    }
    for (const z of [-0.272, 0.272]) b.box((x0 + x1) / 2, z, 0.184, 0.014, 0.41, 0.445, hex(i % 2 ? '#f3ead2' : side));
  }
  b.branch([-0.48, 0.725, 0], [0.48, 0.725, 0], 0.02, 0.02, TIMBER, 5, true);
  pennant(b, [-0.44, 0.72, 0], 0.3, side);
  const log = new MeshBuilder();
  log.branch([-0.36, 0, 0], [0.4, 0, 0], 0.052, 0.056, TIMBER, 9, true);
  for (const x of [-0.22, 0.04, 0.28]) log.branch([x - 0.012, 0, 0], [x + 0.012, 0, 0], 0.061, 0.061, IRON, 9, true);
  log.branch([0.38, 0, 0], [0.47, 0, 0], 0.07, 0.062, IRON, 8, true);
  log.branch([0.47, 0, 0], [0.54, 0, 0], 0.062, 0.02, STEEL, 8, true);
  for (const x of [-0.2, 0.2]) for (const z of [-0.05, 0.05]) log.branch([x, 0.02, z], [x, 0.2, z * 1.4], 0.008, 0.008, HIDE, 4);
  return {
    body: b.build(), tool: log.build(), wheel: wheel(0.1), axles: [[0.28, 0.21], [0.28, -0.21], [-0.28, 0.21], [-0.28, -0.21]], rest: [0, 0.29, 0, 0], load: [0, 0.29, 0, 0], aim: [0, 0.29, 0, 0], wide: 0.5, tall: 0.95,
    // Pomalu dozadu a rychle dopředu.
    work: ({ beat, loaded }) => [beat < 0.14 ? 0.16 * (1 - beat / 0.14) + 0.0 : beat > 5 ? 0 : -0.16 * loaded + (beat < 0.5 ? 0.16 * (0.5 - beat) : 0), 0.29, 0, 0],
  };
}
export default {
  icon: p('M2 14 16 5 30 14 27 17H5Z', '#8a6243') + line('M8 16V23M24 16V23', C.WOOD, 2) + p('M3 17H25V21H3Z', C.WOOD) + p('M24 16 30 17V21L24 22Z', C.STONE) + circle(9, 26, 3.6, C.DEEP) + circle(23, 26, 3.6, C.DEEP) + circle(9, 26, 1.2, C.GOLD) + circle(23, 26, 1.2, C.GOLD),
  shape,
} satisfies UnitModel;
