import { fight, shoot } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Kušičník střílí; koho má na dosah ruky, na toho vytáhne dýku. */
export default { acts: [fight, shoot] } satisfies UnitBehavior;
