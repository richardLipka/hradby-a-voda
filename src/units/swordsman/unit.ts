import { chase, fight } from '../../sim/army/acts';
import type { UnitBehavior } from '../../sim/army/unit';

/** Šermíř běží na soupeře a bije se zblízka; štít ho kryje zepředu. */
export default {
  acts: [fight, chase],
  // Výpad: první chvíli po doběhnutí jsou rány dvojnásobné.
  strike: (c) => (!c.indoors && c.can(c.by, 'vypad') && c.by.s.still < 0.8 ? 2 : 1),
  suffer: (c) => (c.can(c.foe, 'odrazeni') && c.front > 0.3 ? 0.75 : 1),
  shield: (can) => (can('stit_vys') ? 0.12 : 0),
  rush: (_, can) => (can('ztec') ? 1.3 : 1),
} satisfies UnitBehavior;
