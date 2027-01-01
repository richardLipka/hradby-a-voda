import { MeshBuilder } from '../../render/meshBuilder';
import { all, hex, legs, SKIN, TIMBER, type Pose, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Dělník: halena v barvě strany, slamák a kladivo. */
function shape(side: string): UnitShape {
  const b = new MeshBuilder();
  legs(b, '#4b4034', 0.05);
  b.prism(0, 0, 8, 0.1, 0.075, 0.12, 0.32, all(side));
  b.blob(0, 0.38, 0, 0.065, 0.07, 0.065, 0, 1, SKIN);
  b.prism(0, 0, 8, 0.11, 0.1, 0.41, 0.425, all('#c9a14a'));
  b.prism(0, 0, 8, 0.065, 0.045, 0.425, 0.49, all('#c9a14a'));
  const t = new MeshBuilder();
  t.branch([0, 0, 0], [0.02, 0.26, 0], 0.012, 0.012, TIMBER);
  t.box(0.05, 0, 0.09, 0.02, 0.2, 0.27, hex('#c7ccd1'));
  const hand: Pose = [0.07, 0.17, 0.1, 0];
  return { body: b.build(), tool: t.build(), rest: hand, load: hand, aim: hand };
}

export default {
  icon: p('M9 9Q16 2 23 9Z', '#c9a14a') + circle(16, 11, 4, '#efc49a') + p('M8 29Q8 16 16 16T24 29Z', '#3566a8') + line('M26 28V14', '#7a4f2a', 2.4) + p('M22 14H30V18H22Z', C.STONE),
  shape,
} satisfies UnitModel;
