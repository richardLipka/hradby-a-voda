import { riverBoat } from '../../render/ships';
import type { UnitModel } from '../../render/unitParts';
import type { ShipRule } from '../../sim/rules';
import { C, circle, line, p } from '../../ui/icons';
import rules from './rules.json';

const rule = rules.ship as unknown as ShipRule;
export default {
  icon: p('M4 17H28Q26 25 20 25H12Q6 25 4 17Z', C.WOOD) + line('M4 17H28', C.DEEP, 2) + line('M12 13 7 28M20 13 25 28', C.CREAM, 2) + circle(16, 11, 3, C.GOLD) + line('M2 28H30', C.WATER, 2.4),
  shape: (side) => riverBoat(rule, side, false),
} satisfies UnitModel;
