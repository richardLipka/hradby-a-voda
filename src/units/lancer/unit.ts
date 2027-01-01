import { charge, chase, fight, rideOn } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Těžký jezdec najíždí s kopím a pak bojuje mečem; od čtvrté úrovně po nárazu odjede a najede znovu. */
export default {
  acts: [charge((b, m) => { if (b.can(m, 'novy_najezd')) rideOn(b, m, 3); }), fight, chase],
  runUp: (can) => (can('klin') ? 0.75 : 1),
} satisfies UnitBehavior;
