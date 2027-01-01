import * as THREE from 'three';
import { MeshBuilder } from '../../render/meshBuilder';
import { chassis, hex, IRON, pennant, STEEL, STRING, TIMBER, type UnitModel, type UnitShape, wheel } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Kde se rameno otáčí, jak je dlouhé a jak stojí napnuté a po hodu. */
const [AXIS, LONG, DOWN, UP] = [0.82, 0.86, 0.95, -1.25];

/** Trebuchet: rameno s protizávažím na dvou kozách. */
function shape(side: string): UnitShape {
  const b = new MeshBuilder();
  chassis(b, 0.9, 0.36, 0.08);
  for (const z of [-0.15, 0.15]) {
    for (const x of [-0.28, 0.28]) b.branch([x, 0.1, z * 1.05], [0, AXIS + 0.03, z], 0.026, 0.021, TIMBER, 5, true);
    b.branch([-0.17, 0.4, z], [0.17, 0.4, z], 0.015, 0.015, TIMBER, 4, true);
    b.box(0, z, 0.06, 0.04, AXIS - 0.03, AXIS + 0.045, IRON);
  }
  b.branch([0, AXIS, -0.18], [0, AXIS, 0.18], 0.017, 0.017, STEEL, 6, true);
  b.branch([-0.3, 0.14, -0.17], [-0.3, 0.14, 0.17], 0.03, 0.03, hex('#a87a4c'), 7, true);
  pennant(b, [0.4, 0.1, 0.15], 0.62, side);
  const arm = new MeshBuilder();
  arm.branch([0.24, 0, 0], [-LONG * 0.55, 0, 0], 0.034, 0.026, TIMBER, 6, true);
  arm.branch([-LONG * 0.55, 0, 0], [-LONG, 0, 0], 0.026, 0.013, TIMBER, 6, true);
  for (const x of [-0.18, -0.36, -0.54]) arm.branch([x - 0.014, 0, 0], [x + 0.014, 0, 0], 0.035, 0.035, STRING, 6, true);
  // Bedna s kamením v barvě strany.
  arm.box(0.27, 0, 0.17, 0.2, -0.14, 0.07, hex('#7a5230'));
  arm.box(0.27, 0, 0.175, 0.205, -0.06, -0.01, hex(side));
  for (const [x, z] of [[0.23, 0.04], [0.31, -0.03], [0.26, -0.06]] as const) arm.blob(x, 0.075, z, 0.045, 0.035, 0.045, 0.2, x * 90, hex('#8d8b86'), 0);
  const [nx, ny] = [-Math.cos(DOWN) * LONG, -Math.sin(DOWN) * LONG];
  return {
    body: b.build(), tool: arm.build(), nock: new THREE.IcosahedronGeometry(0.075, 0).setAttribute('color', new THREE.BufferAttribute(new Float32Array(60 * 3).fill(0.3), 3)), nockAt: [nx, ny], wheel: wheel(0.09), axles: [[0.32, 0.21], [0.32, -0.21], [-0.32, 0.21], [-0.32, -0.21]],
    rest: [0, AXIS, 0, DOWN], load: [0, AXIS, 0, DOWN], aim: [0, AXIS, 0, DOWN], wide: 0.55, tall: 1.5,
    // Švihne za čtvrt sekundy, dokývá se a pak ho obsluha zase stáhne dolů.
    work: ({ beat, loaded }) => [0, AXIS, 0, beat > 90 || loaded >= 1 ? DOWN : beat < 0.25 ? DOWN + (UP - DOWN) * (beat / 0.25) ** 2 : beat < 1.6 ? UP + Math.sin((beat - 0.25) * 7) * 0.22 * (1 - (beat - 0.25) / 1.35) : UP + (DOWN - UP) * Math.max(0, (loaded - 0.18) / 0.82)],
  };
}
export default {
  icon: line('M6 28 16 12 26 28M9 23H23', C.WOOD, 2.8) + line('M4 20 24 7', C.DEEP, 3) + p('M21 6H29V14H21Z', C.STONE) + p('M21 9H29V11.5H21Z', '#3566a8') + circle(5, 23, 3, C.SHADE) + p('M3 27H29V30H3Z', C.DEEP),
  shape,
} satisfies UnitModel;
