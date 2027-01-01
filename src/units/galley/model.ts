import { galley } from '../../render/ships';
import type { UnitModel } from '../../render/unitParts';
import type { ShipRule } from '../../sim/rules';
import { C, line, p } from '../../ui/icons';
import rules from './rules.json';

const rule = rules.ship as unknown as ShipRule;
export default {
  icon: line('M16 3V18', C.DEEP, 2) + p('M9 5H23V14Q16 16 9 14Z', C.CREAM) + p('M14 5H18V15H14Z', C.RED) + p('M2 12Q3 18 7 18H24L31 21 25 25H9Q2 24 2 12Z', C.ROOF) + line('M9 20 7 28M13 20 11 28M17 20 15 28M21 20 19 28', C.CREAM, 1.7) + line('M2 28H30', C.WATER, 2.4),
  shape: (side) => galley(rule, side),
} satisfies UnitModel;
