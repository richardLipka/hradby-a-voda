import { MeshBuilder } from '../../render/meshBuilder';
import { all, arm, blade, captain, GOLD, head, hex, HIDE, IRON, legs, MAIL, quilted, shield, STEEL, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Šermíř: štít v barvě strany a meč; od prošívanice s koženou čapkou až po plátovou zbroj. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  legs(b, rank >= 4 ? '#7d868e' : rank >= 3 ? '#8d969e' : '#54453a', 0.048);
  if (rank < 3) b.prism(0, 0, 12, 0.108, 0.082, 0.09, 0.325, quilted('#d9c79e'));
  else if (rank < TOP) b.prism(0, 0, 10, 0.112, 0.082, 0.085, 0.325, (i) => (i % 2 ? MAIL : IRON));
  // Varkoč v barvě strany; hejtman má plátovou hruď a sukni.
  if (rank < TOP) b.prism(0, 0, 8, 0.113, 0.086, rank < 2 ? 0.15 : 0.115, 0.305, all(side));
  else { b.prism(0, 0, 10, 0.12, 0.106, 0.085, 0.175, all(side)); b.prism(0, 0, 10, 0.1, 0.104, 0.175, 0.27, all(STEEL)); b.prism(0, 0, 10, 0.104, 0.07, 0.27, 0.33, all(STEEL)); b.box(0.1, 0, 0.012, 0.05, 0.225, 0.237, GOLD); captain(b, side); }
  b.prism(0, 0, 8, 0.117, 0.113, 0.165, 0.187, all(HIDE));
  if (rank >= 4) for (const z of [-0.092, 0.092]) b.blob(0, 0.303, z, 0.045, 0.036, 0.04, 0, 1, STEEL, 0);
  head(b);
  // Pokrývka hlavy: kožená čapka, přilba s nánosníkem, kroužková kukla s přilbou, uzavřená přilba.
  if (rank >= 3 && rank < 4) b.prism(-0.008, 0, 8, 0.088, 0.07, 0.31, 0.39, all(MAIL));
  if (rank === 1) b.blob(-0.006, 0.4, 0, 0.068, 0.056, 0.067, 0, 1, HIDE);
  else if (rank < 4) { b.prism(0, 0, 10, 0.071, 0.066, 0.4, 0.43, all(IRON)); b.prism(0, 0, 10, 0.066, 0.01, 0.43, 0.492, all(rank === 2 ? IRON : STEEL)); b.box(0.068, 0, 0.012, 0.016, 0.362, 0.42, STEEL); }
  else { b.prism(0, 0, 10, 0.07, 0.076, 0.315, 0.43, all(STEEL)); b.prism(0, 0, 10, 0.076, 0.03, 0.43, 0.48, all(STEEL)); b.box(0.07, 0, 0.016, 0.088, 0.388, 0.4, hex('#241f1b')); b.box(0.075, 0, 0.012, 0.012, 0.33, 0.43, rank === TOP ? GOLD : IRON); }
  arm(b, 1, [0.095, 0.225, 0.105], rank === TOP ? STEEL : rank >= 3 ? MAIL : hex('#d9c79e'), rank >= 4 ? STEEL : undefined);
  arm(b, -1, [0.08, 0.215, -0.09], rank === TOP ? STEEL : rank >= 3 ? MAIL : hex('#d9c79e'));
  shield(b, side, { round: rank < 3, size: [0.095, 0.105, 0.115, 0.118, 0.12][rank - 1]!, rim: rank === 1 ? HIDE : rank === TOP ? GOLD : IRON, boss: rank === TOP });
  return {
    body: b.build(), tool: blade([0.16, 0.18, 0.215, 0.225, 0.24][rank - 1]!, { gold: rank === TOP, wide: rank >= 3 ? 0.015 : 0.013 }),
    rest: [0.095, 0.21, 0.108, -0.45], load: [0.1, 0.25, 0.105, -0.1], aim: [0.1, 0.25, 0.105, -0.1],
    swing: [[0.06, 0.32, 0.105, 0.55], [0.135, 0.22, 0.07, -1.75]],
  };
}

export default {
  icon: circle(14, 9, 4, '#efc49a') + p('M9.6 8Q10 2.5 14 2.5T18.4 8Z', C.STONE) + p('M6 29Q6 15 14 15T22 29Z', '#8b949c') + p('M3 15H15V21Q14 27 9 29 4 27 3 21Z', '#3566a8') + line('M9 16V28M4 20H14', '#f3ead2', 1.8) + line('M25 24V5', '#d9e0e6', 2.6) + line('M21.5 22H28.5', '#7a4f2a', 2.4) + line('M25 24V28', '#7a4f2a', 2),
  shape,
} satisfies UnitModel;
