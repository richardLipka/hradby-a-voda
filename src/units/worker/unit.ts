import { fight } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Dělník sám neútočí, jen se brání nářadím. */
export default { acts: [fight] } satisfies UnitBehavior;
