import { MeshBuilder } from '../../render/meshBuilder';
import { chassis, hex, IRON, pennant, TIMBER, type UnitModel, type UnitShape, wheel } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

const [TOP, W] = [2.4, 0.3];
/** Obléhací věž: patra na kolech, z boku kryté kůžemi, a můstek, který se spustí na hradbu. Vepředu je otevřená, aby můstek sedl v každé výšce. */
function shape(side: string): UnitShape {
  const b = new MeshBuilder();
  chassis(b, 0.8, 0.5, 0.1);
  for (const x of [-W, W]) for (const z of [-0.24, 0.24]) b.branch([x * 1.08, 0.12, z * 1.06], [x * 0.94, TOP, z * 0.94], 0.026, 0.021, TIMBER, 5, true);
  const hides = ['#8a6243', '#75502f', '#96704c', '#7f5937'].map(hex);
  for (let i = 0; i < 6; i++) {
    const [y0, y1] = [0.2 + i * 0.36, 0.2 + (i + 1) * 0.36];
    for (const z of [-0.25, 0.25]) b.box(0, z, 0.6, 0.016, y0, y1 - 0.012, hides[(i + (z > 0 ? 0 : 2)) % 4]!);
    b.box(-W, 0, 0.016, 0.48, y0 + (i === 0 ? 0.3 : 0), y1 - 0.012, hides[(i + 1) % 4]!);
    b.box(0, 0, 0.6, 0.48, y1 - 0.02, y1, hex('#a87a4c'));
    // Žebřík uvnitř u zadní stěny.
    for (let k = 0; k < 4; k++) b.box(-0.2, 0.1, 0.014, 0.16, y0 + 0.05 + k * 0.085, y0 + 0.063 + k * 0.085, TIMBER);
  }
  for (const y of [0.56, 1.28, 2]) for (const z of [-0.262, 0.262]) b.box(0, z, 0.62, 0.012, y - 0.03, y + 0.02, IRON);
  // Zábradlí nahoře a pruh v barvě strany.
  for (const z of [-0.25, 0.25]) { b.box(0, z, 0.62, 0.03, TOP - 0.05, TOP + 0.1, hex(side)); for (const x of [-0.24, 0, 0.24]) b.box(x, z, 0.12, 0.032, TOP + 0.1, TOP + 0.19, TIMBER); }
  b.box(-W, 0, 0.03, 0.48, TOP - 0.05, TOP + 0.1, hex(side));
  pennant(b, [-0.27, TOP + 0.05, 0.22], 0.5, side);
  const bridge = new MeshBuilder();
  for (let i = 0; i < 5; i++) bridge.box(0.05 + i * 0.1, 0, 0.094, 0.34, -0.012, 0.014, hex(i % 2 ? '#a87a4c' : '#96693d'));
  for (const z of [-0.17, 0.17]) { bridge.box(0.25, z, 0.5, 0.024, -0.024, 0.03, TIMBER); bridge.box(0.52, z * 0.7, 0.07, 0.03, -0.05, 0.02, IRON); }
  return {
    body: b.build(), tool: bridge.build(), wheel: wheel(0.12), axles: [[0.26, 0.29], [0.26, -0.29], [-0.26, 0.29], [-0.26, -0.29]], rest: [W, 1.3, 0, 1.5], load: [W, 1.3, 0, 1.5], aim: [W, 1.3, 0, 1.5], wide: 0.5, tall: TOP + 0.45, grows: TOP,
    work: ({ docked, deck }) => (docked ? [W, deck, 0, 0] : [W, 1.3, 0, 1.5]),
  };
}
export default {
  icon: p('M8 5H24V27H8Z', C.WOOD) + line('M8 12H24M8 19H24M16 5V27', C.DEEP, 1.6) + p('M7 2H11V6H7ZM14 2H18V6H14ZM21 2H25V6H21Z', '#3566a8') + p('M24 9 31 6V8.5L24 12Z', C.GOLD) + circle(10, 28, 3.2, C.DEEP) + circle(22, 28, 3.2, C.DEEP),
  shape,
} satisfies UnitModel;
