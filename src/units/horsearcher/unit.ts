import { evade, fight, hunt, shoot } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Jízdní lučištník střílí za jízdy a ujíždí před každým, kdo se k němu dostane; na pěší střelce naopak dojede a pobije je zblízka. */
export default { acts: [evade, fight, hunt('strelec'), shoot] } satisfies UnitBehavior;
