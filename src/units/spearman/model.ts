import { MeshBuilder } from '../../render/meshBuilder';
import { all, arm, captain, GOLD, head, hex, HIDE, IRON, legs, MAIL, quilted, spear, STEEL, TOP, type UnitModel, type UnitShape } from '../../render/unitParts';
import { C, circle, line, p } from '../../ui/icons';

/** Kopiník: dlouhé kopí na obě ruce, klobouk a šerpa v barvě strany; štít nemá. */
function shape(side: string, rank: number): UnitShape {
  const b = new MeshBuilder();
  legs(b, rank >= 4 ? '#77808a' : '#6a5a3c');
  const cloth = '#a9804a';
  if (rank < 3) b.prism(0, 0, 8, 0.108, 0.072, 0.1, 0.32, all(cloth));
  else if (rank === 3) b.prism(0, 0, 12, 0.11, 0.082, 0.09, 0.325, quilted('#e6d9b8'));
  else b.prism(0, 0, 10, 0.112, 0.082, 0.085, 0.325, (i) => (i % 2 ? MAIL : IRON));
  // Barva strany: sukně varkoče a široká šerpa přes prsa.
  b.prism(0, 0, 8, 0.12, 0.106, 0.085, 0.175, all(side));
  if (rank < TOP) b.branch([0.075, 0.3, -0.075], [0.085, 0.19, 0.075], 0.026, 0.026, hex(side), 4, true);
  else { b.prism(0, 0, 10, 0.1, 0.102, 0.18, 0.27, all(STEEL)); b.prism(0, 0, 10, 0.102, 0.07, 0.27, 0.33, all(STEEL)); b.box(0.099, 0, 0.012, 0.012, 0.19, 0.3, GOLD); captain(b, side); }
  b.prism(0, 0, 8, 0.114, 0.11, 0.17, 0.19, all(HIDE));
  if (rank >= 4) for (const z of [-0.09, 0.09]) b.blob(0, 0.302, z, 0.042, 0.034, 0.038, 0, 1, STEEL, 0);
  head(b);
  if (rank >= 3) b.prism(-0.008, 0, 8, 0.086, 0.066, 0.312, 0.378, all(rank >= 4 ? MAIL : hex('#e6d9b8')));
  // Prošívaná čapka, železný klobouk, od třetí úrovně vysoká přilba se zvednutým krajem.
  if (rank === 1) b.blob(-0.004, 0.405, 0, 0.07, 0.054, 0.07, 0, 1, hex('#cdb98a'));
  else if (rank === 2) { b.prism(0, 0, 10, 0.104, 0.09, 0.408, 0.424, all(IRON)); b.prism(0, 0, 10, 0.07, 0.02, 0.424, 0.476, all(IRON)); }
  else {
    const h = rank >= 4 ? STEEL : IRON;
    b.prism(0, 0, 10, 0.07, 0.062, 0.405, 0.44, all(h)); b.prism(0, 0, 10, 0.062, 0.012, 0.44, 0.49, all(h));
    for (const s of [-1, 1]) b.branch([0, 0.41, s * 0.055], [s * 0.115, 0.435, 0], 0.017, 0.006, h, 4, true);
    b.box(0, 0, 0.12, 0.012, 0.45, 0.515, rank === TOP ? GOLD : h);
  }
  const sleeve = rank === TOP ? STEEL : rank >= 4 ? MAIL : hex(rank === 3 ? '#e6d9b8' : cloth);
  arm(b, 1, [0.09, 0.22, 0.095], sleeve);
  arm(b, -1, [0.105, 0.235, 0.03], sleeve);
  const long = [0.36, 0.44, 0.46, 0.48, 0.5][rank - 1]!;
  return {
    body: b.build(), tool: spear(long, 0.2, { ...(rank >= 3 ? { side } : {}), hook: rank >= 4 }),
    // Kopí stojí svisle, ve střehu se sklání a v řadě míří dopředu a mírně vzhůru.
    rest: [0.095, 0.24, 0.1, 1.5], load: [0.1, 0.24, 0.095, 0.75], aim: [0.1, 0.24, 0.095, 0.75], line: [0.13, 0.215, 0.08, 0.17],
    swing: [[0.02, 0.25, 0.085, 0.06], [0.2, 0.24, 0.07, -0.02]],
  };
}

export default {
  icon: line('M27 30V8', '#7a4f2a', 2.4) + p('M27 1 30 8 27 11 24 8Z', '#d9e0e6') + circle(14, 11, 4, '#efc49a') + p('M6 9.5H22L18.5 7Q17.5 3.5 14 3.5T9.5 7Z', C.STONE) + p('M6 29Q6 16 14 16T22 29Z', '#a9804a') + p('M7 22H21L22 29H6Z', '#3566a8') + line('M19 20 27 18', '#efc49a', 3),
  shape,
} satisfies UnitModel;
