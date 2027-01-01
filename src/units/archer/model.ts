import { MeshBuilder, type V3 } from '../../render/meshBuilder';
import { all, arrow, captain, dagger, GOLD, hex, HIDE, legs, MAIL, quilted, SKIN, STEEL, STRING, studs, TIMBER, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Lučištník: kápě, luk a toulec; na každé úrovni delší luk a lepší zbroj. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  legs(b, rank >= 4 ? '#6b6f73' : '#5a4a38');
  if (rank < 3) b.prism(0, 0, 8, 0.095, 0.068, 0.11, 0.32, all('#5f9444'));
  else b.prism(0, 0, 12, 0.107, 0.082, 0.09, 0.325, quilted(rank === TOP ? side : '#e6d9b8'));
  // Suknice v barvě strany; přes prošívanici jen jako široký pás na prsou a zádech.
  if (rank < 3) b.prism(0, 0, 8, 0.112, 0.078, 0.095, 0.302, all(side));
  else if (rank < TOP) for (const x of [-0.086, 0.086]) b.box(x, 0, 0.03, 0.105, 0.1, 0.305, hex(side));
  else studs(b, 0.103);
  b.prism(0, 0, 8, 0.111, 0.107, 0.165, 0.187, all(HIDE));
  b.blob(0.012, 0.38, 0, 0.06, 0.066, 0.058, 0, 1, SKIN);
  // Kápě: límec na ramenou, plášť kolem hlavy otevřený dopředu a cíp dozadu; mistr ji má kroužkovou.
  const hood = rank >= 4 ? MAIL : hex('#4f7d3a');
  b.prism(0, 0, 8, rank >= 4 ? 0.108 : 0.092, 0.06, 0.29, 0.345, all(hood));
  b.blob(-0.018, 0.395, 0, 0.066, 0.068, 0.068, 0, 2, hood);
  if (rank < 4) b.branch([-0.05, 0.43, 0], [-0.125, 0.4, 0], 0.03, 0.006, hood, 5, true);
  if (rank === TOP) { b.prism(0, 0, 8, 0.078, 0.07, 0.425, 0.445, all(side)); b.prism(-0.004, 0, 8, 0.066, 0.03, 0.445, 0.48, all(side)); captain(b, side); }
  // Toulec se šípy.
  b.branch([-0.085, 0.16, 0.03], [-0.1, 0.35, -0.04], 0.026, 0.03, HIDE, 6, true);
  for (const [x, z] of [[-0.1, -0.05], [-0.112, -0.035], [-0.092, -0.03]] as const) { b.branch([x, 0.33, z], [x - 0.006, 0.41, z - 0.014], 0.004, 0.004, TIMBER, 3); b.box(x - 0.006, z - 0.014, 0.016, 0.006, 0.39, 0.42, hex('#ece6d6')); }
  // Ruka natažená k luku, od druhé úrovně s chráničem.
  const sleeve = rank === TOP ? hex(side) : hex(rank >= 3 ? '#e6d9b8' : '#5f9444');
  b.branch([0.01, 0.285, 0.075], [0.1, 0.24, 0.1], 0.024, 0.018, sleeve, 5, true);
  if (rank >= 2) b.branch([0.052, 0.264, 0.087], [0.094, 0.243, 0.099], 0.0265, 0.024, rank >= 4 ? STEEL : hex('#8a3b22'), 6, true);
  b.blob(0.108, 0.24, 0.1, 0.019, 0.019, 0.019, 0, 1, SKIN, 0);

  const t = new MeshBuilder();
  const half = [0.14, 0.17, 0.2, 0.215, 0.22][rank - 1]!;
  const stave = [HIDE, hex('#b0562e'), hex('#c98a45'), hex('#8c4a2a'), hex('#6b2f22')][rank - 1]!;
  const bow = Array.from({ length: 9 }, (_, i): V3 => { const f = (i / 8 - 0.5) * 2; return [0.045 - 0.085 * f * f + 0.02 * f ** 4, half * f, 0]; });
  for (let i = 0; i < 8; i++) { const r = (k: number): number => 0.011 - 0.006 * Math.abs(k - 4) / 4; t.branch(bow[i]!, bow[i + 1]!, r(i), r(i + 1), stave, 5, true); }
  t.branch(bow[0]!, bow[8]!, 0.0025, 0.0025, STRING, 3);
  if (rank >= 4) for (const i of [0, 4, 8]) { const [x, y] = bow[i]!; t.blob(x, y, 0, 0.012, i === 4 ? 0.022 : 0.012, 0.012, 0, 1, GOLD, 0); }
  return { body: b.build(), tool: t.build(), rest: [0.1, 0.24, 0.1, 0], load: [0.1, 0.2, 0.1, -0.7], aim: [0.115, 0.3, 0.075, 0], nockAt: [0.055, 0], nock: arrow('sip', 0.17, rank >= 4), dagger: dagger() };
}

export default {
  icon: p('M10 14Q9 4 16 4T22 14Z', '#4f7d3a') + circle(16.6, 11, 3.6, '#efc49a') + p('M8 29Q8 16 16 16T24 29Z', '#5f9444') + line('M25 6Q32 17 25 28', '#7a5230', 2.4) + line('M25 6V28', C.DARK, 0.9),
  shape,
} satisfies UnitModel;
