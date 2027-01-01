import { MeshBuilder, type V3 } from '../../render/meshBuilder';
import { all, arrow, arm, astride, captain, dagger, GOLD, head, hex, HIDE, horse, IRON, MAIL, STEEL, STRING, TIMBER, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { circle, line, p } from '../../ui/icons';

/** Jízdní lučištník: dlouhý kabátec, dvakrát prohnutý luk a toulec u sedla; na malém stepním koni. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  astride(b, '#7a6a48', '#5a3a26');
  const coat = hex(['#b8a070', '#b8a070', '#efe3c4', '#efe3c4', '#efe3c4'][rank - 1]!);
  b.prism(0, 0, 8, 0.125, 0.07, 0.085, 0.325, all(coat));
  // Barva strany: lemy, pás a široký přehoz přes prsa.
  b.prism(0, 0, 8, 0.127, 0.121, 0.083, 0.115, all(side));
  b.prism(0, 0, 8, 0.109, 0.102, 0.165, 0.198, all(side));
  if (rank < 4) b.branch([0.055, 0.315, 0.05], [0.09, 0.19, -0.06], 0.03, 0.03, hex(side), 4, true);
  else for (const [y, r] of [[0.2, 0.104], [0.235, 0.098], [0.27, 0.09], [0.3, 0.082]] as const) b.prism(0, 0, 14, r, r - 0.012, y, y + 0.04, (i) => (rank === TOP ? (i % 2 ? GOLD : STEEL) : i % 2 ? IRON : MAIL));
  if (rank === TOP) captain(b, side);
  head(b);
  if (rank === 1) { b.prism(0, 0, 8, 0.076, 0.072, 0.405, 0.43, all('#8d8578')); b.prism(0, 0, 8, 0.066, 0.02, 0.43, 0.5, all('#d8ccb0')); }
  else if (rank < 4) { b.prism(0, 0, 9, 0.084, 0.086, 0.402, 0.44, all('#5b3d26')); b.prism(0, 0, 8, 0.064, 0.008, 0.44, 0.53, all(side)); }
  else { b.prism(-0.01, 0, 8, 0.086, 0.072, 0.315, 0.395, all(MAIL)); b.prism(0, 0, 10, 0.074, 0.068, 0.4, 0.43, all(rank === TOP ? GOLD : IRON)); b.prism(0, 0, 10, 0.068, 0.008, 0.43, 0.53, all(STEEL)); b.branch([0, 0.525, 0], [-0.05, 0.56, 0], 0.012, 0.02, hex(side), 5, true); }
  const sleeve = rank >= 4 ? MAIL : coat;
  arm(b, 1, [0.1, 0.24, 0.1], sleeve);
  arm(b, -1, [0.07, 0.21, -0.075], sleeve);
  // Toulce visí po stranách sedla; od třetí úrovně dva.
  for (const s of rank >= 3 ? [-1, 1] : [-1]) {
    b.branch([-0.07, 0.03, s * 0.125], [-0.1, 0.19, s * 0.115], 0.026, 0.034, rank >= 4 ? hex(side) : HIDE, 6, true);
    for (const [dx, dz] of [[0, 0], [0.018, 0.01], [-0.016, 0.012]] as const) { b.branch([-0.1 + dx, 0.18, s * 0.115 + dz], [-0.112 + dx, 0.25, s * 0.113 + dz], 0.004, 0.004, TIMBER, 3); b.box(-0.112 + dx, s * 0.113 + dz, 0.016, 0.006, 0.232, 0.262, hex('#ece6d6')); }
  }
  // Krátký luk se zahnutými konci.
  const t = new MeshBuilder();
  const half = [0.115, 0.125, 0.135, 0.14, 0.145][rank - 1]!;
  const stave = [HIDE, hex('#a9703c'), hex('#8c4a2a'), hex('#6b2f22'), hex('#8b2f26')][rank - 1]!;
  const bow = Array.from({ length: 11 }, (_, i): V3 => { const f = (i / 10 - 0.5) * 2; const a = Math.abs(f); return [0.03 + 0.03 * Math.sin(a * 3) - 0.085 * a ** 2 + 0.07 * a ** 5, half * f, 0]; });
  for (let i = 0; i < 10; i++) { const r = (k: number): number => 0.0125 - 0.007 * Math.abs(k - 5) / 5; t.branch(bow[i]!, bow[i + 1]!, r(i), r(i + 1), stave, 5, true); }
  t.branch(bow[0]!, bow[10]!, 0.0025, 0.0025, STRING, 3);
  if (rank >= 4) for (const i of [0, 5, 10]) { const [x, y] = bow[i]!; t.blob(x, y, 0, 0.012, i === 5 ? 0.02 : 0.012, 0.012, 0, 1, GOLD, 0); }
  const h = horse(['#c7a36c', '#9a7a50', '#e2d6bb', '#6e5a44', '#cfcabd'][rank - 1]!, { mane: ['#4a3520', '#33261a', '#8a7350', '#231b14', '#3a3633'][rank - 1]!, trim: rank >= 4 ? GOLD : hex('#8b2f26'), cloth: side, drape: rank >= 4 ? 0.075 : 0.03, ...(rank === TOP ? { plume: side } : {}) });
  return { body: b.build(), ...h, tool: t.build(), rest: [0.1, 0.23, 0.1, -0.25], load: [0.1, 0.21, 0.1, -0.7], aim: [0.115, 0.3, 0.075, 0], nockAt: [0.05, 0], nock: arrow('sip', 0.15, rank >= 4), dagger: dagger() };
}

export default {
  icon: p('M3 28 7 20Q8 16 13 17L19 16 23 11 28 15 26.5 18 23 17.5 21.5 21 25 28H22L18.5 22H10L6 28Z', '#c7a36c') + p('M8 17Q8 9.5 13 9.5T17.5 17Z', '#3566a8') + circle(13, 7, 3.2, '#efc49a') + p('M9 6H17L13 0.8Z', '#8d8578') + line('M22 2Q29 4 26 8.5T22 15', '#a9703c', 2.4) + line('M22 2V15', '#3b2f25', 0.9) + line('M14 9H28', '#7a4f2a', 1.3),
  shape,
} satisfies UnitModel;
