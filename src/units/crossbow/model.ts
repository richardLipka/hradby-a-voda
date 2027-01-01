import { MeshBuilder, type V3 } from '../../render/meshBuilder';
import { all, arrow, captain, dagger, GOLD, hex, HIDE, IRON, legs, MAIL, pavise, SKIN, STEEL, STRING, TIMBER, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Kušičník: železný klobouk, kroužková košile a kuše; od třetí úrovně pavéza. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  legs(b, rank >= 4 ? '#7d868e' : '#4b4034', 0.048);
  // Kroužková košile a přes ni varkoč v barvě strany; hejtman má místo něj plátovou hruď.
  b.prism(0, 0, 10, 0.112, 0.082, 0.09, 0.325, (i) => (i % 2 ? MAIL : IRON));
  if (rank < TOP) b.prism(0, 0, 8, 0.108, 0.088, 0.125, 0.31, all(side));
  else { b.prism(0, 0, 10, 0.118, 0.105, 0.1, 0.18, all(side)); b.prism(0, 0, 10, 0.098, 0.102, 0.18, 0.27, all(STEEL)); b.prism(0, 0, 10, 0.102, 0.07, 0.27, 0.33, all(STEEL)); b.box(0.099, 0, 0.012, 0.012, 0.19, 0.3, GOLD); captain(b, side); }
  b.prism(0, 0, 8, 0.115, 0.112, 0.165, 0.185, all(HIDE));
  if (rank >= 4) for (const z of [-0.09, 0.09]) b.blob(0, 0.3, z, 0.04, 0.034, 0.036, 0, 1, STEEL, 0);
  b.blob(0.01, 0.38, 0, 0.06, 0.066, 0.06, 0, 1, SKIN);
  if (rank >= 2) b.prism(-0.008, 0, 8, 0.085, 0.066, 0.315, 0.375, all(MAIL));
  // Klobouk: nováček má plstěný, ostatní železný s hřebenem.
  const hat = [hex('#7b5b3a'), IRON, IRON, STEEL, STEEL][rank - 1]!;
  b.prism(0, 0, 10, 0.112, 0.094, 0.405, 0.424, all(hat));
  b.prism(0, 0, 10, 0.074, 0.05, 0.424, 0.475, all(hat));
  b.prism(0, 0, 10, 0.05, 0.012, 0.475, 0.497, all(hat));
  if (rank >= 3) b.box(0, 0, 0.12, 0.012, 0.455, 0.506, rank === TOP ? GOLD : hat);
  // Toulec na šipky u pasu.
  b.branch([-0.03, 0.09, -0.115], [-0.045, 0.2, -0.12], 0.024, 0.03, HIDE, 6, true);
  for (const x of [-0.058, -0.042, -0.03]) b.box(x, -0.12, 0.009, 0.01, 0.2, 0.228, hex('#ece6d6'));
  const sleeve = rank === TOP ? STEEL : MAIL;
  b.branch([0.01, 0.285, 0.08], [0.12, 0.235, 0.055], 0.024, 0.018, sleeve, 5, true);
  b.branch([0.01, 0.28, -0.08], [0.075, 0.225, 0.02], 0.024, 0.018, sleeve, 5, true);
  b.blob(0.125, 0.235, 0.05, 0.019, 0.019, 0.019, 0, 1, SKIN, 0);

  // Kuše míří ve směru +x; pažba, lučiště, tětiva a od druhé úrovně třmen, od třetí hever.
  const t = new MeshBuilder();
  const prod = rank >= 4 ? STEEL : [HIDE, hex('#a9703c'), hex('#8c4a2a')][rank - 1]!;
  const span = [0.105, 0.12, 0.13, 0.13, 0.14][rank - 1]!;
  t.branch([-0.11, -0.008, 0], [0.12, 0.006, 0], 0.014, 0.013, rank === TOP ? hex('#6b2f22') : TIMBER, 5, true);
  for (const s of [-1, 1]) { const a: V3 = [0.108, 0.01, 0]; const m: V3 = [0.095, 0.01, s * span * 0.6]; const e: V3 = [0.055, 0.01, s * span]; t.branch(a, m, 0.013, 0.01, prod, 5, true); t.branch(m, e, 0.01, 0.006, prod, 5, true); t.branch(e, [0.02, 0.014, 0], 0.0025, 0.0025, STRING, 3); }
  if (rank >= 2) { t.branch([0.12, 0.004, -0.02], [0.155, 0.004, -0.014], 0.005, 0.005, IRON, 4); t.branch([0.12, 0.004, 0.02], [0.155, 0.004, 0.014], 0.005, 0.005, IRON, 4); t.branch([0.155, 0.004, -0.016], [0.155, 0.004, 0.016], 0.005, 0.005, IRON, 4); }
  if (rank >= 3) { t.box(-0.045, 0, 0.05, 0.034, 0.004, 0.03, IRON); t.branch([-0.045, 0.02, 0.018], [-0.075, 0.045, 0.045], 0.005, 0.005, IRON, 4); }
  if (rank === TOP) t.box(-0.09, 0, 0.03, 0.034, -0.016, 0.014, GOLD);
  return { body: b.build(), tool: t.build(), rest: [0.115, 0.25, 0.05, -0.35], load: [0.12, 0.15, 0.03, -1.25], aim: [0.13, 0.325, 0.045, 0], nockAt: [0.1, 0.022], nock: arrow('sipka', 0.09, rank >= 4), dagger: dagger(), ...(rank >= 3 ? { shield: pavise(side) } : {}) };
}

export default {
  icon: p('M6 10H26L22 7Q21 3 16 3T10 7Z', C.STONE) + circle(16, 12, 3.6, '#efc49a') + p('M8 29Q8 16 16 16T24 29Z', '#8b949c') + p('M11 18H21V28H11Z', '#3566a8') + line('M10 23H29', '#7a4f2a', 2.4) + line('M23 15Q30 19 23 30', '#a9703c', 2.4),
  shape,
} satisfies UnitModel;
