import { MeshBuilder } from '../../render/meshBuilder';
import { all, arm, astride, captain, GOLD, head, hex, HIDE, horse, IRON, MAIL, shield, spear, STEEL, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, line, p } from '../../ui/icons';

/** Těžký jezdec: dlouhé kopí, kroužková a pak plátová zbroj, kůň v čabrace strany, nakonec i on v plátech. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  astride(b, rank >= 4 ? '#9aa3ab' : '#7f8890', rank >= 4 ? '#8b949c' : '#4a3423');
  b.prism(0, 0, 10, 0.108, 0.082, 0.1, 0.325, (i) => (i % 2 ? MAIL : IRON));
  if (rank < TOP) b.prism(0, 0, 8, 0.11, 0.088, 0.12, 0.31, all(side));
  else { b.prism(0, 0, 10, 0.1, 0.104, 0.16, 0.27, all(STEEL)); b.prism(0, 0, 10, 0.104, 0.07, 0.27, 0.33, all(STEEL)); b.box(0.1, 0, 0.012, 0.012, 0.18, 0.3, GOLD); captain(b, side); }
  b.prism(0, 0, 8, 0.114, 0.11, 0.165, 0.185, all(HIDE));
  if (rank >= 4) for (const z of [-0.092, 0.092]) b.blob(0, 0.305, z, 0.046, 0.038, 0.042, 0, 1, STEEL, 0);
  head(b);
  if (rank < 3) {
    b.prism(-0.008, 0, 8, 0.088, 0.068, 0.31, 0.385, all(MAIL));
    b.prism(0, 0, 10, 0.07, rank === 1 ? 0.05 : 0.066, 0.402, 0.44, all(rank === 1 ? MAIL : IRON)); b.prism(0, 0, 10, rank === 1 ? 0.05 : 0.066, 0.012, 0.44, rank === 1 ? 0.462 : 0.495, all(rank === 1 ? MAIL : IRON));
  } else {
    // Hrncová přilba s průzorem a křížem, od čtvrté úrovně s klenotem v barvě strany.
    b.prism(0, 0, 10, 0.076, 0.082, 0.315, 0.44, all(STEEL)); b.prism(0, 0, 10, 0.082, 0.055, 0.44, 0.475, all(STEEL));
    b.box(0.075, 0, 0.018, 0.092, 0.392, 0.404, hex('#241f1b')); b.box(0.08, 0, 0.012, 0.012, 0.325, 0.44, rank >= 4 ? GOLD : IRON);
    if (rank === 4) { b.branch([0, 0.47, 0], [-0.02, 0.56, 0], 0.03, 0.02, hex(side), 6, true); b.blob(-0.02, 0.565, 0, 0.024, 0.024, 0.024, 0, 1, GOLD, 0); }
  }
  const sleeve = rank >= 4 ? STEEL : MAIL;
  arm(b, 1, [0.075, 0.21, 0.112], sleeve, sleeve);
  arm(b, -1, [0.085, 0.215, -0.085], sleeve, sleeve);
  if (rank >= 3) shield(b, side, { size: 0.105, rim: rank === TOP ? GOLD : IRON, at: [0.095, 0.215, -0.1] });
  const h = horse(['#7a4e2e', '#5f3b24', '#8a8f94', '#3a3330', '#e4e0d6'][rank - 1]!, {
    mane: ['#2f2219', '#2a1c12', '#5d6266', '#1d1917', '#b9b2a4'][rank - 1]!, ...(rank >= 2 ? { cloth: side, drape: [0, 0.07, 0.12, 0.15, 0.13][rank - 1]! } : {}),
    ...(rank === TOP ? { armor: STEEL } : {}), ...(rank >= 4 ? { plume: side } : {}), trim: rank >= 4 ? GOLD : HIDE,
  });
  return {
    body: b.build(), ...h, tool: spear([0.44, 0.46, 0.5, 0.52, 0.54][rank - 1]!, 0.16, { ...(rank >= 2 ? { side } : {}), ...(rank >= 4 ? { stripes: side } : {}), grip: rank >= 3, thick: 0.0105 }),
    rest: [0.08, 0.2, 0.118, 1.35], load: [0.08, 0.22, 0.118, 0.6], aim: [0.08, 0.22, 0.118, 0.6], couch: [0.11, 0.215, 0.1, -0.09],
    swing: [[0.03, 0.3, 0.115, -0.1], [0.17, 0.27, 0.1, -0.42]],
  };
}

export default {
  icon: p('M4 29V20Q5 15 11 16L20 15 24 9 29 13 28 16 24 16 23 21 23 29H20V22H9L7 29Z', '#7a4e2e') + p('M8 16H18V23H8Z', '#3566a8') + p('M9.5 16Q9 9 13.5 9T17.5 16Z', '#9aa3ab') + p('M10.5 3H16.5V9.5H10.5Z', C.STONE) + line('M12 6.3H16.4', C.DARK, 1.2) + line('M4 17 30 4', '#7a4f2a', 2.2),
  shape,
} satisfies UnitModel;
