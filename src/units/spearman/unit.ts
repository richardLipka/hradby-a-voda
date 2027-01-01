import { chase, fight, hold } from '../../sim/army/acts';
import type { Clash, Man, UnitBehavior } from '../../sim/army/unit';

/** Míří rána tam, kam kopí? Ježek nejvyšší úrovně kryje celý oddíl dokola. */
const covered = (c: Clash, m: Man, cos: number): boolean => c.can(m, 'jezek') || cos >= Math.cos((m.rule.brace!.angle * Math.PI) / 180);

/** Kopiník umí postavit řadu kopí: zepředu zraní víc a nájezd se o ni rozbije, z boku a zezadu je ale zranitelný. */
export default {
  acts: [hold, fight, chase],
  strike(c) {
    const hooks = c.foe.rule.mounted && c.can(c.by, 'haky') ? 1.25 : 1;
    return hooks * (!c.lined.by ? 1 : covered(c, c.by, c.ahead) ? c.by.rule.brace!.strike : 0.6);
  },
  suffer: (c) => (!c.lined.foe ? 1 : covered(c, c.foe, c.front) ? c.foe.rule.brace!.guard : c.foe.rule.brace!.open),
  // I bez řady nastaví kopí tomu, koho vidí proti sobě, jen s menším účinkem.
  met(c) {
    const full = c.foe.rule.brace!.impale * (c.can(c.foe, 'haky') ? 1.25 : 1);
    return c.lined.foe ? (covered(c, c.foe, c.front) ? full : 0) : c.front > 0.7 ? full * 0.4 : 0;
  },
  arm: (m, lined, can) => (lined ? m.rule.brace!.reach + (can('delsi_kopi') ? 0.12 : 0) : 0),
} satisfies UnitBehavior;
