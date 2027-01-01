import { riverBoat } from '../../render/ships';
import type { UnitModel } from '../../render/unitParts';
import type { ShipRule } from '../../sim/rules';
import { C, circle, line, p } from '../../ui/icons';
import rules from './rules.json';

const rule = rules.ship as unknown as ShipRule;
export default {
  icon: p('M2 16Q5 17 7 17H25Q28 17 30 14 29 25 22 25H10Q3 25 2 16Z', C.WOOD) + line('M4 17H28', '#3566a8', 2.2) + line('M8 15 5 28M13 15 10 28M18 15 15 28M23 15 20 28', C.CREAM, 1.8) + circle(9, 12, 2.3, C.GOLD) + circle(15, 12, 2.3, C.GOLD) + circle(21, 12, 2.3, C.GOLD) + line('M2 28H30', C.WATER, 2.4),
  shape: (side) => riverBoat(rule, side, true),
} satisfies UnitModel;
