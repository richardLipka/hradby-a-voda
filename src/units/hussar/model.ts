import { MeshBuilder } from '../../render/meshBuilder';
import { all, arm, astride, blade, captain, GOLD, head, hex, HIDE, horse, IRON, MAIL, STEEL, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { circle, line, p } from '../../ui/icons';

const FUR = hex('#5b3d26');

/** Lehký jezdec: kabátec v barvě strany se šňůrami, kožešinová čapka a šavle; na rychlém ryzákovi bez zbroje. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  astride(b, ['#6a5638', '#6a5638', '#8b2f26', '#8b2f26', '#3c3a55'][rank - 1]!, '#33261b');
  b.prism(0, 0, 8, 0.116, 0.07, 0.1, 0.325, all(side));
  if (rank === 4) b.prism(0, 0, 10, 0.1, 0.086, 0.18, 0.325, (i) => (i % 2 ? MAIL : IRON));
  if (rank === TOP) { b.prism(0, 0, 10, 0.099, 0.09, 0.18, 0.31, all(GOLD)); b.prism(0, 0, 10, 0.09, 0.066, 0.31, 0.334, all(STEEL)); captain(b, side); }
  // Šňůry na prsou.
  if (rank === 2 || rank === 3) for (const y of [0.2, 0.23, 0.26, 0.29]) b.box(0.1 - (y - 0.19) * 0.22, 0, 0.012, 0.075 - (y - 0.2) * 0.2, y, y + 0.009, rank === 3 ? GOLD : hex('#f3ead2'));
  b.prism(0, 0, 8, 0.108, 0.105, 0.165, 0.185, all(hex(rank >= 3 ? '#c9a14a' : '#7a5230')));
  // Vlčí kůže přes rameno.
  if (rank === 3 || rank === 4) { b.blob(-0.05, 0.285, -0.055, 0.062, 0.06, 0.06, 0.25, 7, hex('#8d8578')); b.branch([-0.08, 0.27, -0.06], [-0.13, 0.12, -0.075], 0.052, 0.02, hex('#8d8578'), 6, true); }
  head(b);
  b.box(0.066, 0, 0.012, 0.05, 0.36, 0.368, FUR);
  if (rank === 1) b.prism(0, 0, 8, 0.07, 0.05, 0.41, 0.46, all(HIDE));
  else if (rank < 4) { b.prism(0, 0, 9, 0.078, 0.082, 0.405, 0.455, all(FUR)); b.prism(-0.01, 0, 8, 0.062, 0.03, 0.455, 0.505, all(side)); if (rank === 3) b.branch([0.03, 0.45, 0.05], [0.01, 0.57, 0.065], 0.013, 0.003, hex('#f4f0e4'), 4, true); }
  else { const h = rank === TOP ? GOLD : STEEL; b.prism(0, 0, 10, 0.074, 0.07, 0.4, 0.425, all(h)); b.prism(0, 0, 10, 0.07, 0.006, 0.425, 0.53, all(STEEL)); b.prism(-0.012, 0, 8, 0.082, 0.07, 0.315, 0.395, all(MAIL)); }
  arm(b, 1, [0.085, 0.235, 0.11], hex(side), rank >= 4 ? STEEL : undefined);
  arm(b, -1, [0.1, 0.19, -0.03], hex(side));
  // Pochva u pasu.
  b.branch([0.02, 0.15, -0.115], [-0.13, 0.06, -0.125], 0.012, 0.008, HIDE, 5, true);
  const h = horse(['#a8683a', '#b5763f', '#c98f4e', '#8c4a28', '#d9c8a4'][rank - 1]!, { mane: ['#3d2616', '#e0cda0', '#3d2616', '#241811', '#f2ead6'][rank - 1]!, trim: rank >= 4 ? GOLD : HIDE, ...(rank >= 2 ? { cloth: side, drape: 0.035 } : {}), ...(rank >= 3 ? { hide: rank === TOP ? '#d99a3c' : '#8d8578' } : {}), ...(rank === TOP ? { plume: side } : {}) });
  return {
    body: b.build(), ...h, tool: blade([0.19, 0.2, 0.215, 0.225, 0.235][rank - 1]!, { curve: 0.065, gold: rank >= 3 }),
    rest: [0.085, 0.23, 0.115, 0.25], load: [0.07, 0.31, 0.115, 0.15], aim: [0.07, 0.31, 0.115, 0.15], couch: [0.09, 0.33, 0.115, -0.75],
    swing: [[0.03, 0.34, 0.12, 0.6], [0.14, 0.2, 0.12, -1.9]],
  };
}

export default {
  icon: p('M3 28 7 20Q8 16 13 17L20 16 25 10 30 14 28.5 17 25 17 23 21 27 28H24L20 22H10L6 28Z', '#b5763f') + p('M9 17Q9 10 14 10T18 17Z', '#3566a8') + circle(14, 7, 3.2, '#efc49a') + p('M10.2 5.5H17.8V2.5H10.2Z', '#5b3d26') + line('M19 13Q27 9 26 1', '#d9e0e6', 2.4) + line('M16.5 14 20 12.5', '#c9a14a', 2.6),
  shape,
} satisfies UnitModel;
