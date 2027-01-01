import { charge, chase, fightPassing, rideOn } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Lehký jezdec se šavlí: rychlý, náraz má slabší, zato dobře stíhá. */
export default {
  acts: [charge((b, m, _, fell) => { if (fell && b.can(m, 'smrst')) rideOn(b, m, 2); }), fightPassing('sek_za_jizdy'), chase],
  strike: (c) => (c.can(c.by, 'stihani') && (!c.foe.still || c.foe.rule.shot !== undefined) ? 1.35 : 1),
  dodge: (m, can) => (!m.still && can('uhyb') ? 0.7 : 1),
} satisfies UnitBehavior;
