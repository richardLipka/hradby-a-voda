import { cog } from '../../render/ships';
import type { UnitModel } from '../../render/unitParts';
import type { ShipRule } from '../../sim/rules';
import { C, line, p } from '../../ui/icons';
import rules from './rules.json';

const rule = rules.ship as unknown as ShipRule;
export default {
  icon: line('M16 2V19', C.DEEP, 2.2) + p('M7 4H25V15Q16 18 7 15Z', C.CREAM) + p('M7 4H12V15.6L7 15ZM20 4H25V15L20 15.6Z', '#3566a8') + p('M2 14H9V18H23V15H30Q29 27 22 27H10Q3 27 2 14Z', C.WOOD) + line('M4 21H28M6 24H26', C.DEEP, 1.3) + line('M2 29H30', C.WATER, 2.4),
  shape: (side) => cog(rule, side),
} satisfies UnitModel;
