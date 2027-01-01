import { fight, shoot } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Lučištník střílí; koho má na dosah ruky, na toho vytáhne dýku. */
export default { acts: [fight, shoot] } satisfies UnitBehavior;
