import type { Climb } from '../sim/climbs';
import { climbModel } from './climbModel';
import type { CropRule, Season } from '../sim/rules';
import { terraced } from '../sim/fieldItems';
import { BOATS } from './boats';
import { CAMP } from './camp';
import { CLOTH, DARK, FRAME, STONE, TILE, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, type V3 } from './meshBuilder';
import { c, WATER, WOOD, PALE, IRON, STRAW, CLAY, MUD, WICKER, LINEN, RUGS, LEAF, EVER, pick, alt, disc, basin, jet, spout, barrel, log, wheel, flowers, pot, hang, sack, crate, cushion, awning, posts, bench, ends, wicket, type Draw, type Look } from './clutterParts';
import { FLAME } from './snow';
import { ARBORS } from './arbor';
import { FIELD } from './fieldModels';
import { MONUMENTS } from './monuments';
import { POOLS } from './pools';
import { SPRINGS } from './springs';
import { vineyardSample } from './vineyard';
import { QUAYSIDE } from './quayside';

/**
 * Modely drobné zástavby. Předloha stojí v počátku: věc ke stěně má záda v z = 0 a kouká do +z, věc uprostřed má střed
 * v počátku, plot vede podél osy x od −0,5 do 0,5. Klíče odpovídají druhům v clutter.json; přidat druh = přidat klíč sem i tam.
 */
export type { Look };

const CHARCOAL = c('#231e1c');
/** Hromádka popela a ohořelých trámů. */
function burntHeap(m: MeshBuilder, seed: number, z: number, size: number): void {
  m.prism(0, z, 9, 0.34 * size, 0.2 * size, -0.03, 0.035, (i) => tint(c('#77716b'), 0.75 + 0.35 * hash(seed, i, 7)), 0, false);
  for (let i = 0; i < (size > 0.8 ? 6 : 4); i++) {
    // Trámy leží zhruba jedním směrem přes sebe, jen poslední trčí.
    const a = hash(seed, 9) * 6 + (hash(seed, i) - 0.5) * 1.5;
    const l = (0.2 + 0.16 * hash(seed, i, 1)) * size;
    const [x, y] = [(hash(seed, i, 2) - 0.5) * 0.42 * size, 0.035 + 0.022 * (i % 3)];
    m.branch([x - Math.cos(a) * l, 0.025, z - Math.sin(a) * l * (size < 0.8 ? 0.6 : 1)], [x + Math.cos(a) * l, y + (i === 0 ? 0.14 : 0.02 * hash(seed, i, 3)), z + Math.sin(a) * l * (size < 0.8 ? 0.6 : 1)], 0.028, 0.017, tint(CHARCOAL, 0.8 + 0.7 * hash(seed, i, 4)), 5);
  }
}

const SAMPLE_CLIMB: Climb = { d: 1, up: 1, along: [1, 0], face: 0, top: 1, foot: 0 };
/** Ukázka do katalogu: dvě střechy a schodiště mezi nimi. */
function roofSample(m: MeshBuilder, stone: boolean, seed: number): void {
  const wall = c('#e6d6b4');
  m.box(0, -0.28, 1, 0.56, -0.15, 0.62, wall);
  m.box(0, 0.28, 1, 0.56, -0.15, 0, tint(wall, 0.92));
  climbModel(m, 0, 0, [0, 1], { ...SAMPLE_CLIMB, face: 0, foot: 0, top: 0.62 }, stone, seed);
}

export const CLUTTER: Record<string, Draw> = {
  ...MONUMENTS, ...FIELD, ...ARBORS,
  // Obrázky do katalogu; ve hře se schodiště přizpůsobí výšce ochozu (climbModel.ts).
  schody_hradba_drevo(m, o) { climbModel(m, 0, 0, [0, 1], SAMPLE_CLIMB, false, o.seed); },
  schody_hradba_kamen(m, o) { climbModel(m, 0, 0, [0, 1], SAMPLE_CLIMB, true, o.seed); },
  schody_strecha_drevo(m, o) { roofSample(m, false, o.seed); },
  schody_strecha_kamen(m, o) { roofSample(m, true, o.seed); },
  ...POOLS, ...SPRINGS, ...BOATS, ...CAMP, ...QUAYSIDE,
  // ------------------------------------------------ voda
  kasna(m) {
    m.prism(0, 0, 8, 0.45, 0.45, -0.1, 0.03, (i) => alt(STONE, i, 0.04), Math.PI / 8);
    basin(m, 8, 0.38, 0.2, STONE, Math.PI / 8);
    m.prism(0, 0, 8, 0.075, 0.055, 0.05, 0.5, (i) => alt(STONE, i, 0.05));
    m.prism(0, 0, 8, 0.05, 0.1, 0.5, 0.55, () => tint(STONE, 1.1));
    m.prism(0, 0, 4, 0.085, 0.07, 0.55, 0.66, () => STONE, Math.PI / 4);
    m.prism(0, 0, 4, 0.1, 0, 0.66, 0.9, () => tint(STONE, 0.9), Math.PI / 4);
    for (let i = 0; i < 4; i++) { const f = (i / 4) * Math.PI * 2; const [x, z] = [Math.cos(f), Math.sin(f)]; m.branch([x * 0.05, 0.44, z * 0.05], [x * 0.13, 0.43, z * 0.13], 0.013, 0.01, IRON, 4); jet(m, [x * 0.13, 0.42, z * 0.13], [x * 0.24, 0.15, z * 0.24], 0.02); }
  },
  fontana(m) {
    basin(m, 12, 0.42, 0.15, STONE);
    m.prism(0, 0, 8, 0.07, 0.05, 0.05, 0.32, (i) => alt(STONE, i, 0.05));
    basin(m, 10, 0.2, 0.07, tint(STONE, 1.08), 0, 0, 0, 0.32);
    m.prism(0, 0, 6, 0.04, 0.03, 0.35, 0.52, () => STONE);
    m.blob(0, 0.56, 0, 0.055, 0.055, 0.055, 0, 1, tint(STONE, 1.15), 0);
    for (let i = 0; i < 6; i++) { const f = (i / 6) * Math.PI * 2; const [x, z] = [Math.cos(f), Math.sin(f)]; jet(m, [x * 0.03, 0.57, z * 0.03], [x * 0.13, 0.38, z * 0.13], 0.04); jet(m, [x * 0.19, 0.38, z * 0.19], [x * 0.29, 0.12, z * 0.29], 0.02); }
  },
  studna(m) {
    m.prism(0, 0, 9, 0.2, 0.19, -0.1, 0.2, (i) => tint(STONE, 0.85 + 0.25 * hash(i, 3)), 0, false);
    m.prism(0, 0, 9, 0.215, 0.215, 0.17, 0.21, () => tint(STONE, 1.12), 0, false);
    disc(m, 0, 0, 9, 0.2, 0.19, DARK);
    for (const x of [-0.21, 0.21]) m.box(x, 0, 0.035, 0.04, -0.1, 0.56, TIMBER);
    log(m, [-0.25, 0.42, 0], [0.27, 0.42, 0], 0.03, WOOD);
    m.branch([0.27, 0.42, 0], [0.27, 0.34, 0.05], 0.009, 0.009, IRON, 4);
    m.branch([0.02, 0.4, 0], [0.02, 0.3, 0], 0.006, 0.006, STRAW, 3);
    barrel(m, 0.02, 0, 0.22, 0.045, 0.08);
    for (const s of [-1, 1]) for (const [k, col] of [[1, c('#94603a')], [-1, c('#6b4629')]] as const) {
      const q: V3[] = [[-0.29, 0.52, s * 0.2], [0.29, 0.52, s * 0.2], [0.29, 0.68, 0], [-0.29, 0.68, 0]];
      if ((s > 0) === (k > 0)) m.quad(q[0]!, q[1]!, q[2]!, q[3]!, s > 0 ? c('#94603a') : tint(col, 1)); else m.quad(q[1]!, q[0]!, q[3]!, q[2]!, col);
    }
  },
  koryto(m) {
    for (const x of [-0.18, 0.18]) m.box(x, 0.11, 0.05, 0.16, -0.08, 0.06, tint(TIMBER, 0.9));
    m.box(0, 0.11, 0.56, 0.18, 0.05, 0.16, WOOD);
    m.box(0, 0.11, 0.5, 0.12, 0.158, 0.163, WATER);
  },
  kasna_hvezda(m) {
    const n = 16;
    const at = (i: number, r: number, y: number): V3 => { const f = (i / n) * Math.PI * 2; const q = r * (i % 2 ? 0.8 : 1); return [Math.cos(f) * q, y, Math.sin(f) * q]; };
    for (let i = 0; i < n; i++) {
      m.quad(at(i + 1, 0.46, -0.1), at(i, 0.46, -0.1), at(i, 0.46, 0.15), at(i + 1, 0.46, 0.15), i % 4 < 2 ? TILE : tint(TILE, 1.25));
      m.quad(at(i, 0.38, 0.15), at(i + 1, 0.38, 0.15), at(i + 1, 0.46, 0.15), at(i, 0.46, 0.15), FRAME);
      m.quad(at(i, 0.38, 0.08), at(i + 1, 0.38, 0.08), at(i + 1, 0.38, 0.15), at(i, 0.38, 0.15), tint(TILE, 0.8));
      m.tri([0, 0.11, 0], at(i + 1, 0.38, 0.11), at(i, 0.38, 0.11), WATER);
    }
    m.prism(0, 0, 8, 0.06, 0.045, 0.05, 0.3, (i) => (i % 2 ? TILE : FRAME));
    basin(m, 8, 0.15, 0.05, FRAME, 0, 0, 0, 0.29);
    for (let i = 0; i < 8; i++) { const f = ((i + 0.5) / 8) * Math.PI * 2; jet(m, [Math.cos(f) * 0.13, 0.34, Math.sin(f) * 0.13], [Math.cos(f) * 0.27, 0.11, Math.sin(f) * 0.27], 0.03); }
    spout(m, 0, 0, 0.32, 0.13, 0.014);
  },
  bazenek(m, o) {
    m.box(0, 0, 0.84, 0.46, -0.1, 0.05, TILE);
    m.box(0, 0, 0.8, 0.42, 0.05, 0.07, FRAME);
    m.box(0, 0, 0.7, 0.32, 0.07, 0.073, WATER);
    for (const x of [-0.24, 0.24]) jet(m, [x, 0.07, -0.13], [x * 0.7, 0.075, 0.1], 0.14);
    for (const [x, z] of [[-0.42, -0.24], [0.42, -0.24], [0.42, 0.24], [-0.42, 0.24]] as const) { m.stamp(((): MeshBuilder => { const p = new MeshBuilder(); pot(p, 0, 0, 0.05, 0.09); flowers(p, 0, 0, 0.08, 0.06, { ...o, season: 'summer' }, x * 3 + z); return p; })(), x, 0, z, 0); }
  },
  studna_vahadlo(m) {
    m.prism(0.14, 0, 8, 0.2, 0.17, -0.1, 0.12, (i) => alt(MUD, i, 0.05), 0, false);
    disc(m, 0.14, 0, 8, 0.17, 0.11, DARK);
    for (const z of [-0.07, 0.07]) m.branch([-0.22, -0.05, z * 1.8], [-0.2, 0.55, z * 0.4], 0.022, 0.018, TIMBER, 5);
    m.branch([-0.46, 0.34, 0], [0.16, 0.78, 0], 0.018, 0.011, WOOD, 5);
    m.blob(-0.44, 0.32, 0, 0.08, 0.075, 0.08, 0.15, 4, tint(MUD, 0.8), 0);
    m.branch([0.15, 0.77, 0], [0.14, 0.26, 0], 0.005, 0.005, STRAW, 3);
    m.prism(0.14, 0, 6, 0.035, 0.05, 0.17, 0.26, () => c('#7b5536'));
  },
  // ------------------------------------------------ posezení
  lavicka: (m, o) => bench(m, pick([WOOD, PALE, tint(WOOD, 0.8)], o.seed), false),
  lavicka_kamen: (m) => bench(m, STONE, true),
  stul(m, o) {
    m.box(0, 0, 0.56, 0.24, 0.2, 0.225, WOOD);
    for (const x of [-0.2, 0.2]) m.box(x, 0, 0.04, 0.16, -0.08, 0.2, TIMBER);
    for (const z of [-0.23, 0.23]) { m.box(0, z, 0.54, 0.09, 0.105, 0.125, PALE); for (const x of [-0.2, 0.2]) m.box(x, z, 0.04, 0.06, -0.08, 0.105, TIMBER); }
    m.prism(-0.1, 0.03, 6, 0.024, 0.02, 0.225, 0.275, () => CLAY);
    m.prism(0.12, -0.04, 6, 0.022, 0.022, 0.225, 0.265, () => c('#a4834f'));
    if (hash(o.seed, 2) < 0.6) m.blob(0.02, 0.24, -0.02, 0.05, 0.03, 0.035, 0.1, 2, c('#c08a4a'), 0);
  },
  mastaba(m, o) {
    m.box(0, 0.11, 0.7, 0.22, -0.1, 0.12, MUD);
    m.box(0, 0.11, 0.66, 0.2, 0.12, 0.135, pick(RUGS, o.seed, 1));
    for (const [i, x] of [-0.22, 0, 0.22].entries()) { const col = pick(RUGS, o.seed, i, 7); m.box(x, 0.035, 0.17, 0.05, 0.135, 0.26, col); m.box(x, 0.06, 0.1, 0.006, 0.17, 0.225, tint(col, 1.5)); }
  },
  koberec(m, o) {
    const col = pick(RUGS, o.seed, 3);
    m.box(0, 0, 0.8, 0.56, 0, 0.012, col);
    m.box(0, 0, 0.7, 0.46, 0.012, 0.015, c('#e4c98f'));
    m.box(0, 0, 0.64, 0.4, 0.015, 0.018, tint(col, 0.8));
    m.prism(0, 0, 8, 0.12, 0.13, 0.07, 0.095, (i) => alt(WOOD, i, 0.05));
    for (let i = 0; i < 4; i++) { const f = i * 1.57 + 0.78; m.box(Math.cos(f) * 0.07, Math.sin(f) * 0.07, 0.015, 0.015, 0.015, 0.07, TIMBER); }
    m.prism(0.02, 0.01, 6, 0.028, 0.014, 0.095, 0.15, () => c('#c9a54a'));
    for (const i of [0, 1, 2]) m.prism(Math.cos(i * 2) * 0.08, Math.sin(i * 2) * 0.08, 5, 0.012, 0.014, 0.095, 0.115, () => FRAME);
    for (const [i, p] of ([[-0.28, -0.02, 0.2], [0.28, 0.03, -0.2], [0.02, -0.2, 0.1], [-0.05, 0.2, 0]] as const).entries()) cushion(m, p[0], p[1], 0.018, 0.13, 0.13, pick(RUGS, o.seed, i, 8), p[2]);
  },
  // ------------------------------------------------ prádlo
  susak(m, o) {
    for (const x of [-0.44, 0.44]) { m.branch([x, -0.1, 0], [x, 0.62, 0], 0.018, 0.015, TIMBER, 5); m.branch([x, 0.55, -0.12], [x, 0.55, 0.12], 0.01, 0.01, TIMBER, 4); }
    for (const z of [-0.11, 0.11]) {
      const y = (x: number): number => 0.56 - 0.05 * (1 - (x / 0.44) ** 2);
      for (let i = 0; i < 6; i++) { const [a, b] = [-0.44 + (0.88 * i) / 6, -0.44 + (0.88 * (i + 1)) / 6]; m.branch([a, y(a), z], [b, y(b), z], 0.004, 0.004, c('#6b5a45'), 3); }
      let x = -0.38;
      for (let i = 0; x < 0.3; i++) { const wide = 0.09 + 0.12 * hash(o.seed, i, z * 9); hang(m, x, Math.min(0.42, x + wide), y(x + wide / 2), 0.16 + 0.2 * hash(o.seed, i, 2), z, pick(LINEN, o.seed, i, z * 7), 0.015); x += wide + 0.035; }
    }
  },
  vesak(m, o) {
    for (const x of [-0.24, 0.24]) { m.branch([x, -0.05, 0.03], [x, 0.42, 0.11], 0.012, 0.012, TIMBER, 4); m.branch([x, -0.05, 0.2], [x, 0.42, 0.11], 0.012, 0.012, TIMBER, 4); }
    for (const [y, z] of [[0.42, 0.11], [0.24, 0.17]] as const) log(m, [-0.27, y, z], [0.27, y, z], 0.01, WOOD, 4);
    for (let i = 0; i < 3; i++) hang(m, -0.22 + i * 0.15, -0.1 + i * 0.15, 0.425, 0.15 + 0.1 * hash(o.seed, i), 0.128, pick(LINEN, o.seed, i, 4), 0.01);
    hang(m, -0.08, 0.16, 0.25, 0.14, 0.185, pick(LINEN, o.seed, 9), 0.01);
  },
  necky(m, o) {
    for (const x of [-0.13, 0.13]) { m.branch([x, -0.06, 0.04], [x, 0.16, 0.2], 0.013, 0.013, TIMBER, 4); m.branch([x, -0.06, 0.22], [x, 0.16, 0.06], 0.013, 0.013, TIMBER, 4); }
    const [lo, hi]: [V3[], V3[]] = [[[-0.17, 0.13, 0.08], [0.17, 0.13, 0.08], [0.17, 0.13, 0.18], [-0.17, 0.13, 0.18]], [[-0.25, 0.25, 0.03], [0.25, 0.25, 0.03], [0.25, 0.25, 0.23], [-0.25, 0.25, 0.23]]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(lo[j]!, lo[i]!, hi[i]!, hi[j]!, alt(PALE, i, 0.06)); m.quad(lo[i]!, lo[j]!, hi[j]!, hi[i]!, tint(PALE, 0.7)); }
    m.quad([-0.23, 0.225, 0.05], [-0.23, 0.225, 0.21], [0.23, 0.225, 0.21], [0.23, 0.225, 0.05], c('#9cc4d4'));
    for (const [i, p] of ([[-0.1, 0.1], [0.05, 0.15], [0.14, 0.1]] as const).entries()) m.blob(p[0], 0.235, p[1], 0.055, 0.03, 0.045, 0.2, i, c('#f4f7f8'), 0);
    m.box(0.19, 0.14, 0.09, 0.015, 0.18, 0.36, tint(WOOD, 1.1), 0.1);
    hang(m, -0.2, -0.06, 0.255, 0.13, 0.24, pick(LINEN, o.seed, 1), 0.01);
  },
  kos_pradla(m, o) {
    m.prism(0, 0.13, 8, 0.1, 0.14, 0, 0.13, (i) => alt(WICKER, i, 0.12), 0, false);
    for (let i = 0; i < 4; i++) m.blob(Math.cos(i * 1.7) * 0.06, 0.14, 0.13 + Math.sin(i * 1.7) * 0.06, 0.065, 0.045, 0.055, 0.25, i + o.seed, pick(LINEN, o.seed, i), 0);
  },
  koberce(m, o) {
    for (const x of [-0.36, 0.36]) m.branch([x, -0.1, 0.09], [x, 0.5, 0.09], 0.016, 0.014, TIMBER, 5);
    log(m, [-0.4, 0.49, 0.09], [0.4, 0.49, 0.09], 0.012, WOOD, 4);
    for (let i = 0; i < 2; i++) {
      const [x, col] = [-0.32 + i * 0.34, pick(RUGS, o.seed, i, 2)];
      hang(m, x, x + 0.29, 0.5, 0.4, 0.107, col, 0);
      for (const y of [0.16, 0.3, 0.42]) m.quad([x + 0.02, y, 0.11], [x + 0.27, y, 0.11], [x + 0.27, y + 0.03, 0.11], [x + 0.02, y + 0.03, 0.11], c('#e4c98f'));
      for (const u of [0.08, 0.21]) m.tri([x + u - 0.035, 0.225, 0.111], [x + u + 0.035, 0.225, 0.111], [x + u, 0.285, 0.111], tint(col, 1.7));
    }
  },
  // ------------------------------------------------ dvorek
  sud: (m, o) => { barrel(m, 0, 0.13, 0, 0.11, 0.28); if (hash(o.seed, 4) < 0.5) barrel(m, 0.23, 0.12, 0, 0.085, 0.2, PALE); },
  sudy(m) {
    for (const [x, y] of [[-0.2, 0.09], [0, 0.09], [0.2, 0.09], [-0.1, 0.255], [0.1, 0.255]] as const) {
      log(m, [x, y, 0.02], [x, y, 0.3], 0.093, WOOD, 8);
      for (const z of [0.07, 0.24]) log(m, [x, y, z], [x, y, z + 0.018], 0.097, IRON, 8);
      for (let i = 0; i < 8; i++) { const at = (k: number): V3 => { const f = (k / 8) * Math.PI * 2; return [x + Math.cos(f) * 0.09, y + Math.sin(f) * 0.09, 0.3]; }; m.tri([x, y, 0.3], at(i), at(i + 1), tint(PALE, 0.95)); }
    }
    for (const x of [-0.31, 0.31]) m.box(x, 0.16, 0.03, 0.26, -0.05, 0.05, TIMBER);
  },
  bedny(m, o) {
    crate(m, -0.14, 0.13, 0, 0.2, 0.17, 0.08);
    if (hash(o.seed, 1) < 0.6) crate(m, -0.12, 0.12, 0.17, 0.15, 0.13, -0.15);
    sack(m, 0.09, 0.12, 0, 0.09, o.seed);
    sack(m, 0.24, 0.15, 0, 0.075, o.seed + 3);
  },
  // ------------------------------------------------ po požáru
  ohorele_tramy(m, o) { burntHeap(m, o.seed, 0, 1); },
  ohorele_u_zdi(m, o) { burntHeap(m, o.seed, 0.16, 0.55); },
  plot_ohorely(m, o) {
    for (let i = 0; i < 7; i++) {
      const [x, r] = [-0.46 + i * 0.15, hash(o.seed, i)];
      if (r < 0.25) { m.branch([x - 0.05, 0.012, 0.05], [x + 0.13, 0.016, -0.04], 0.013, 0.009, CHARCOAL, 4); continue; }
      m.branch([x, -0.1, 0], [x + 0.05 * (r - 0.5), 0.06 + 0.17 * r, 0.05 * (hash(o.seed, i, 1) - 0.5)], 0.02, 0.008, tint(CHARCOAL, 0.8 + 0.6 * r), 4);
    }
    m.branch([-0.42, 0.13, 0.01], [-0.1, 0.02, 0.03], 0.012, 0.01, CHARCOAL, 4);
  },
  drevnik(m, o) {
    for (const x of [-0.33, 0.33]) m.box(x, 0.12, 0.03, 0.2, -0.08, 0.36, TIMBER);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 7; i++) {
      const [x, y] = [-0.27 + i * 0.088 + (j % 2) * 0.03, 0.045 + j * 0.076];
      if (x > 0.3 || (j === 3 && hash(o.seed, i) < 0.35)) continue;
      const col = tint(c('#7d5b3c'), 0.85 + 0.3 * hash(i, j, 1));
      log(m, [x, y, 0.02], [x, y, 0.22], 0.041, col, 5);
      for (let k = 1; k < 4; k++) { const at = (q: number): V3 => { const f = (q / 5) * Math.PI * 2; return [x + Math.cos(f) * 0.04, y + Math.sin(f) * 0.04, 0.221]; }; m.tri(at(0), at(k), at(k + 1), tint(c('#d2ab74'), 0.9 + 0.2 * hash(i, j, 2))); }
    }
  },
  spalek(m, o) {
    m.prism(0, 0, 8, 0.12, 0.105, -0.05, 0.15, (i) => alt(c('#7d5b3c'), i), 0, false);
    disc(m, 0, 0, 8, 0.105, 0.15, c('#d2ab74'));
    m.branch([0.03, 0.15, 0], [0.18, 0.36, 0.05], 0.011, 0.011, PALE, 4);
    m.box(0.02, 0, 0.09, 0.025, 0.13, 0.2, IRON, 0.3);
    for (let i = 0; i < 6; i++) { const f = i * 1.05 + o.seed; const [x, z] = [Math.cos(f) * 0.27, Math.sin(f) * 0.25]; log(m, [x - 0.06, 0.025, z], [x + 0.06, 0.025, z + 0.05 * Math.sin(i * 3)], 0.027, i % 2 ? c('#d2ab74') : c('#8a6542'), 4); }
  },
  vuz(m, o) {
    for (const x of [-0.19, 0.19]) for (const z of [-0.2, 0.2]) wheel(m, x, 0.12, z, 0.12);
    for (const z of [-0.2, 0.2]) log(m, [-0.2, 0.12, z], [0.2, 0.12, z], 0.014, TIMBER, 4);
    m.box(0, 0, 0.3, 0.68, 0.15, 0.175, WOOD);
    for (const s of [-1, 1]) { m.quad(...((): [V3, V3, V3, V3] => { const q: [V3, V3, V3, V3] = [[s * 0.15, 0.17, -s * 0.34], [s * 0.15, 0.17, s * 0.34], [s * 0.21, 0.3, s * 0.34], [s * 0.21, 0.3, -s * 0.34]]; return s > 0 ? [q[1], q[0], q[3], q[2]] : [q[1], q[0], q[3], q[2]]; })(), tint(WOOD, 1.1)); m.branch([s * 0.21, 0.3, -0.35], [s * 0.21, 0.3, 0.35], 0.012, 0.012, TIMBER, 4); }
    m.branch([-0.06, 0.15, 0.34], [-0.03, 0.05, 0.49], 0.012, 0.01, TIMBER, 4);
    m.branch([0.06, 0.15, 0.34], [0.03, 0.05, 0.49], 0.012, 0.01, TIMBER, 4);
    const load = Math.floor(hash(o.seed, 3) * 3);
    if (load === 0) m.blob(0, 0.27, 0, 0.19, 0.13, 0.31, 0.16, o.seed, STRAW, 1);
    else if (load === 1) for (const [x, z] of [[-0.07, -0.2], [0.08, -0.03], [-0.06, 0.16]] as const) sack(m, x, z, 0.17, 0.09, o.seed + z * 9);
    else for (const z of [-0.2, 0.02, 0.23]) barrel(m, 0, z, 0.175, 0.09, 0.2);
  },
  seno(m, o) {
    m.prism(0, 0, 9, 0.3, 0.34, -0.05, 0.14, (i) => tint(STRAW, 0.85 + 0.2 * hash(i, o.seed)), 0, false);
    m.prism(0, 0, 9, 0.35, 0.17, 0.14, 0.42, (i) => tint(STRAW, 0.9 + 0.2 * hash(i, o.seed, 2)), 0.2, false);
    m.prism(0, 0, 9, 0.18, 0, 0.42, 0.58, (i) => alt(STRAW, i));
    m.branch([0, 0.5, 0], [0, 0.68, 0], 0.013, 0.011, TIMBER, 4);
    m.branch([0.3, 0, 0.16], [0.2, 0.42, 0.13], 0.01, 0.01, WOOD, 4);
  },
  ul(m) {
    m.box(0, 0.13, 0.6, 0.2, 0.09, 0.115, WOOD);
    for (const x of [-0.24, 0.24]) m.box(x, 0.13, 0.04, 0.14, -0.08, 0.09, TIMBER);
    for (const x of [-0.17, 0.12]) {
      for (const [i, r] of [0.095, 0.1, 0.09, 0.065].entries()) m.prism(x, 0.13, 8, r, [0.1, 0.09, 0.065, 0.02][i]!, 0.115 + i * 0.05, 0.165 + i * 0.05, (k) => alt(tint(STRAW, i % 2 ? 0.95 : 1.05), k, 0.05));
      m.box(x, 0.228, 0.03, 0.01, 0.125, 0.15, DARK);
    }
  },
  dzbany(m, o) {
    for (const [i, p] of ([[-0.19, 0.12, 1.1], [0.02, 0.13, 0.85], [0.18, 0.1, 1], [0.1, 0.27, 0.6]] as const).entries()) {
      const [x, z, k] = [p[0], p[1], p[2] * (0.85 + 0.25 * hash(o.seed, i))];
      const col = tint(pick([CLAY, c('#c48d5c'), c('#9f6238')], o.seed, i), 1);
      m.prism(x, z, 8, 0.045 * k, 0.09 * k, 0, 0.11 * k, (j) => alt(col, j, 0.04), 0, false);
      m.prism(x, z, 8, 0.09 * k, 0.038 * k, 0.11 * k, 0.2 * k, (j) => alt(col, j, 0.04), 0, false);
      m.prism(x, z, 8, 0.038 * k, 0.052 * k, 0.2 * k, 0.24 * k, () => tint(col, 1.12), 0, false);
      disc(m, x, z, 8, 0.045 * k, 0.225 * k, DARK);
    }
  },
  kose(m, o) {
    for (const [i, x] of [-0.21, 0, 0.21].entries()) {
      m.prism(x, 0.12, 8, 0.075, 0.1, 0, 0.1, (k) => alt(WICKER, k, 0.12), 0, false);
      const col = pick(['#d98a2b', '#a62f2f', '#6f4a2a', '#c9b03a', '#5c8a3a'].map(c), o.seed, i);
      m.blob(x, 0.1, 0.12, 0.085, 0.05, 0.085, 0.2, i + o.seed, (f) => tint(col, 0.85 + 0.35 * hash(f, i)), 1);
    }
  },
  pec(m) {
    m.box(0, 0, 0.5, 0.46, -0.1, 0.1, tint(MUD, 0.92));
    m.blob(0, 0.1, 0, 0.22, 0.26, 0.21, 0.03, 3, MUD, 1);
    m.prism(0, 0.2, 6, 0.075, 0.06, 0.1, 0.24, () => DARK);
    m.box(0, 0.23, 0.2, 0.02, 0.1, 0.115, c('#d8662c'));
    m.prism(0, -0.08, 6, 0.045, 0.04, 0.3, 0.45, () => tint(MUD, 0.85));
    for (let i = 0; i < 4; i++) m.prism(-0.17 + i * 0.03, 0.17, 6, 0.045, 0.045, 0.1 + i * 0.014, 0.112 + i * 0.014, () => c('#d3a262'));
  },
  datle(m, o) {
    m.box(0, 0, 0.78, 0.54, 0, 0.012, c('#cdb27a'));
    for (let i = 0; i < 6; i++) m.box(-0.33 + i * 0.13, 0, 0.012, 0.54, 0.012, 0.016, c('#b0935c'));
    for (let i = 0; i < 40; i++) { const [x, z] = [(hash(o.seed, i, 1) - 0.5) * 0.7, (hash(o.seed, i, 2) - 0.5) * 0.46]; m.prism(x, z, 4, 0.024, 0.008, 0.012, 0.034, () => tint(c('#6b3a22'), 0.8 + 0.7 * hash(i, 3)), i); }
  },
  // ------------------------------------------------ trh
  stanek(m, o) {
    const col = pick(CLOTH, o.seed);
    posts(m, 0.76, 0.6, 0.5, 0.64);
    awning(m, 0.86, 0.72, 0.5, 0.65, col);
    m.box(0, 0.12, 0.7, 0.26, 0.17, 0.2, WOOD);
    for (const x of [-0.3, 0.3]) m.box(x, 0.12, 0.04, 0.22, -0.08, 0.17, TIMBER);
    m.quad([-0.35, 0.03, 0.255], [0.35, 0.03, 0.255], [0.35, 0.19, 0.255], [-0.35, 0.19, 0.255], tint(col, 0.9));
    for (const [i, x] of [-0.24, -0.08, 0.08, 0.24].entries()) {
      m.box(x, 0.13, 0.13, 0.17, 0.2, 0.235, PALE);
      const k = pick(['#c0392b', '#e0b13a', '#7fae4a', '#d98a2b', '#a9784a'].map(c), o.seed, i);
      m.blob(x, 0.24, 0.13, 0.055, 0.03, 0.07, 0.25, i, (f) => tint(k, 0.8 + 0.4 * hash(f, i)), 0);
    }
    crate(m, -0.22, -0.18, 0, 0.17, 0.14, 0.2);
    barrel(m, 0.22, -0.18, 0, 0.09, 0.22);
  },
  stanek_koreni(m, o) {
    const col = pick([c('#2f8f96'), c('#b5452f'), c('#d29a34')], o.seed);
    posts(m, 0.78, 0.6, 0.56, 0.56, c('#8a6a45'));
    m.box(0, 0, 0.84, 0.66, 0.56, 0.575, tint(col, 1.1));
    for (let i = 0; i < 7; i++) for (const z of [-0.33, 0.33]) m.quad(...((): [V3, V3, V3, V3] => { const [a, b] = [-0.42 + i * 0.12, -0.3 + i * 0.12]; return z > 0 ? [[a, 0.5, z], [b, 0.5, z], [b, 0.57, z], [a, 0.57, z]] : [[b, 0.5, z], [a, 0.5, z], [a, 0.57, z], [b, 0.57, z]]; })(), i % 2 ? FRAME : col);
    m.box(0, 0.1, 0.72, 0.36, -0.05, 0.12, tint(WOOD, 0.9));
    for (let i = 0; i < 8; i++) {
      const [x, z] = [-0.27 + (i % 4) * 0.18, i < 4 ? 0.02 : 0.2];
      m.prism(x, z, 7, 0.06, 0.07, 0.12, 0.165, () => WICKER, 0, false);
      m.prism(x, z, 7, 0.063, 0, 0.155, 0.23, (k) => alt(pick(['#d9782b', '#b5302a', '#e2bd3b', '#7a4a2a', '#6f8f3a', '#c9a06a'].map(c), o.seed, i), k, 0.06));
    }
  },
  zavetri(m, o) {
    const col = pick([c('#c9682f'), c('#efe3c4'), c('#2f7f8c')], o.seed);
    const top: V3[] = [[-0.46, 0.5, -0.42], [0.46, 0.62, -0.42], [0.46, 0.5, 0.42], [-0.46, 0.62, 0.42]];
    for (const p of top) m.branch([p[0], -0.1, p[2]], p, 0.014, 0.012, WOOD, 5);
    const mid: V3 = [0, 0.52, 0];
    for (let i = 0; i < 4; i++) { const [a, b] = [top[i]!, top[(i + 1) % 4]!]; m.tri(mid, b, a, alt(col, i, 0.05)); m.tri(mid, a, b, tint(col, 0.7)); }
    m.box(0, 0, 0.5, 0.34, 0, 0.01, pick(RUGS, o.seed, 2));
    cushion(m, -0.13, 0.02, 0.01, 0.14, 0.14, pick(RUGS, o.seed, 4), 0.3);
    cushion(m, 0.14, -0.04, 0.01, 0.14, 0.14, pick(RUGS, o.seed, 5), -0.2);
  },
  sloup(m) {
    for (const [r, y] of [[0.28, 0.06], [0.2, 0.13]] as const) m.box(0, 0, r * 2, r * 2, -0.1, y, tint(STONE, 0.95 + y));
    m.prism(0, 0, 8, 0.075, 0.06, 0.13, 0.72, (i) => alt(STONE, i, 0.05));
    m.box(0, 0, 0.2, 0.2, 0.72, 0.76, tint(STONE, 1.1));
    m.box(0, 0, 0.16, 0.16, 0.76, 0.98, STONE);
    for (const [x, z] of [[0.082, 0], [-0.082, 0], [0, 0.082], [0, -0.082]] as const) m.box(x, z, x ? 0.006 : 0.09, x ? 0.09 : 0.006, 0.79, 0.94, c('#7d4a3a'));
    m.prism(0, 0, 4, 0.15, 0, 0.98, 1.16, () => tint(STONE, 0.8), Math.PI / 4);
    m.box(0, 0, 0.014, 0.014, 1.12, 1.3, IRON);
    m.box(0, 0, 0.08, 0.014, 1.21, 1.225, IRON);
  },
  pranyr(m) {
    m.prism(0, 0, 8, 0.36, 0.34, -0.1, 0.1, (i) => alt(STONE, i, 0.05));
    m.prism(0, 0, 8, 0.24, 0.23, 0.1, 0.17, (i) => alt(STONE, i, 0.05));
    m.prism(0, 0, 6, 0.06, 0.05, 0.17, 0.75, (i) => alt(STONE, i, 0.05));
    m.blob(0, 0.8, 0, 0.075, 0.075, 0.075, 0, 1, tint(STONE, 1.1), 0);
    for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) m.branch([s * (0.055 + i * 0.02), 0.6 - i * 0.05, 0], [s * (0.075 + i * 0.02), 0.55 - i * 0.05, 0], 0.007, 0.007, IRON, 3); m.prism(s * 0.12, 0, 6, 0.03, 0.03, 0.42, 0.445, () => IRON, 0, false); }
  },
  lucerna(m) {
    m.box(0, 0.08, 0.09, 0.09, -0.1, 0.05, STONE);
    m.branch([0, 0.03, 0.08], [0, 0.6, 0.08], 0.017, 0.013, TIMBER, 5);
    m.branch([0, 0.58, 0.07], [0, 0.6, 0.2], 0.01, 0.008, IRON, 4);
    m.branch([0, 0.59, 0.19], [0, 0.55, 0.19], 0.004, 0.004, IRON, 3);
    m.prism(0, 0.19, 4, 0.035, 0.045, 0.45, 0.53, () => FLAME, Math.PI / 4);
    m.prism(0, 0.19, 4, 0.055, 0, 0.53, 0.57, () => IRON, Math.PI / 4);
    m.prism(0, 0.19, 4, 0.04, 0.04, 0.44, 0.45, () => IRON, Math.PI / 4);
  },
  patnik(m) {
    m.prism(0, 0.1, 6, 0.06, 0.05, -0.08, 0.2, (i) => alt(STONE, i, 0.06));
    m.prism(0, 0.1, 6, 0.05, 0.012, 0.2, 0.25, () => tint(STONE, 1.1));
  },
  // ------------------------------------------------ zeleň
  truhlik(m, o) {
    m.box(0, 0.11, 0.56, 0.15, 0.02, 0.14, hash(o.seed, 6) < 0.5 ? WOOD : tint(STONE, 0.95));
    for (const x of [-0.22, 0.22]) m.box(x, 0.11, 0.05, 0.13, -0.08, 0.02, TIMBER);
    for (let i = 0; i < 4; i++) flowers(m, -0.2 + i * 0.133, 0.11, 0.13, 0.06, o, i);
  },
  zahonek(m, o) {
    m.box(0, 0.15, 0.8, 0.24, -0.1, 0.018, c('#6b5138'));
    for (let i = 0; i < 7; i++) m.blob(-0.38 + i * 0.127, 0.02, 0.28, 0.04, 0.03, 0.035, 0.2, i, tint(STONE, 0.9 + 0.2 * hash(i)), 0);
    for (let i = 0; i < 8; i++) flowers(m, -0.33 + (i % 4) * 0.21 + (i > 3 ? 0.06 : 0), i < 4 ? 0.09 : 0.19, 0.015, 0.05 + 0.03 * hash(o.seed, i), o, i);
  },
  bylinky(m, o) {
    for (const [i, x] of [-0.2, -0.04, 0.13].entries()) { const r = 0.06 + 0.02 * hash(o.seed, i); pot(m, x, 0.1, r, 0.11); m.blob(x, 0.15, 0.1, r * 1.1, 0.075, r * 1.1, 0.25, o.seed + i, tint(EVER, 0.9 + 0.35 * hash(o.seed, i, 2)), 0); }
  },
  palma(m, o) {
    pot(m, 0, 0.16, 0.12, 0.18, hash(o.seed, 3) < 0.5 ? TILE : CLAY);
    m.branch([0, 0.15, 0.16], [0.02, 0.4, 0.17], 0.03, 0.022, c('#8a6a45'), 6);
    for (let i = 0; i < 9; i++) {
      const f = (i / 9) * Math.PI * 2 + o.seed;
      const [x, z] = [Math.cos(f), Math.sin(f) * 0.8];
      const [a, b, d]: V3[] = [[0.02, 0.4, 0.17], [0.02 + x * 0.13, 0.53 + 0.05 * hash(i, o.seed), 0.17 + z * 0.13], [0.02 + x * 0.26, 0.42, 0.17 + z * 0.24]];
      const [nx, nz] = [-z * 0.035, x * 0.035];
      const col = tint(EVER, 0.95 + 0.3 * hash(i, 5));
      for (const s of [1, -1]) {
        const [p, q]: V3[] = [[b![0] + nx, b![1] - 0.012, b![2] + nz], [b![0] - nx, b![1] - 0.012, b![2] - nz]];
        if (s > 0) { m.tri(a!, p!, q!, col); m.tri(p!, d!, q!, col); } else { m.tri(a!, q!, p!, tint(col, 0.8)); m.tri(p!, q!, d!, tint(col, 0.8)); }
      }
    }
  },
  // ------------------------------------------------ ploty
  plot_drevo(m, o) {
    ends(o, (x) => m.box(x, 0, 0.045, 0.045, -0.15, 0.33, TIMBER));
    for (const y of [0.08, 0.21]) m.box(0, 0.012, 1, 0.014, y, y + 0.03, tint(WOOD, 0.85));
    for (let i = 0; i < 9; i++) { const x = -0.44 + i * 0.11; const h = 0.27 + 0.025 * hash(o.seed, i); m.box(x, -0.006, 0.062, 0.014, 0.01, h, tint(PALE, 0.88 + 0.2 * hash(o.seed, i, 1))); m.prism(x, -0.006, 4, 0.04, 0, h, h + 0.035, () => PALE, Math.PI / 4); }
  },
  plot_proutek(m, o) {
    for (let i = 0; i <= 6; i++) if (i < 6 || !o.ends?.[1]) m.branch([-0.5 + i / 6, -0.12, 0], [-0.5 + i / 6 + 0.01, 0.31 + 0.04 * hash(o.seed, i), 0], 0.014, 0.011, TIMBER, 4);
    for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) { const s = (i + j) % 2 ? 0.014 : -0.014; m.box(-0.5 + (i + 0.5) / 6, s, 1 / 6 + 0.01, 0.014, 0.015 + j * 0.037, 0.044 + j * 0.037, tint(WICKER, 0.82 + 0.3 * hash(i, j, o.seed))); }
  },
  zidka(m, o) {
    m.box(0, 0, 1.02, 0.1, -0.15, 0.2, tint(STONE, 0.78));
    for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) { const x = -0.41 + i * 0.2 + (j % 2) * 0.05; if (x < 0.48) m.box(x, 0, 0.17, 0.125, 0.005 + j * 0.067, 0.062 + j * 0.067, tint(STONE, 0.84 + 0.3 * hash(o.seed, i, j)), 0.03 * (hash(i, j) - 0.5)); }
    m.box(0, 0, 1.02, 0.145, 0.2, 0.235, tint(STONE, 1.06));
  },
  zivy_plot(m, o) {
    const n = 5;
    for (let i = 0; i < n; i++) m.blob(-0.4 + (i * 0.8) / (n - 1), 0.16, 0, 0.145, 0.17 + 0.02 * hash(o.seed, i), 0.105, 0.14, o.seed + i, o.season === 'winter' ? tint(LEAF.winter, 0.9) : tint(LEAF[o.season], 0.72 + 0.12 * hash(o.seed, i, 2)), 1);
    if (o.season === 'spring') for (let i = 0; i < 10; i++) m.prism(-0.45 + i * 0.1, (hash(i, o.seed) - 0.5) * 0.12, 4, 0.016, 0, 0.27 + 0.05 * hash(i), 0.33, () => FRAME);
  },
  branka_drevo(m) {
    for (const s of [-1, 1]) {
      m.box(s * 0.2, 0, 0.055, 0.055, -0.15, 0.42, TIMBER);
      m.box(s * 0.36, 0, 0.28, 0.018, 0.08, 0.11, tint(WOOD, 0.85));
      m.box(s * 0.36, 0, 0.28, 0.018, 0.21, 0.24, tint(WOOD, 0.85));
      for (let i = 0; i < 3; i++) m.box(s * (0.27 + i * 0.09), 0, 0.055, 0.02, 0.01, 0.28, alt(PALE, i));
    }
    wicket(m, 0.32, WOOD);
  },
  branka_zidka(m) {
    for (const s of [-1, 1]) { m.box(s * 0.36, 0, 0.28, 0.1, -0.15, 0.22, tint(STONE, 0.9)); m.box(s * 0.215, 0, 0.09, 0.15, -0.15, 0.4, STONE); m.prism(s * 0.215, 0, 4, 0.11, 0.02, 0.4, 0.46, () => tint(STONE, 1.1), Math.PI / 4); }
    wicket(m, 0.33, WOOD);
  },
  plot_hlina(m, o) {
    m.box(0, 0, 1.02, 0.12, -0.15, 0.24, tint(MUD, 0.95));
    m.prism(0, 0, 4, 0.001, 0.001, 0.24, 0.241, () => MUD);
    m.box(0, 0, 1.02, 0.08, 0.24, 0.275, tint(MUD, 1.08));
    for (let i = 0; i < 3; i++) m.box(-0.33 + i * 0.33, 0, 0.07, 0.124, 0.1 + 0.03 * hash(o.seed, i), 0.15, tint(MUD, 0.72));
  },
  plot_palma(m, o) {
    for (let i = 0; i < 16; i++) m.branch([-0.47 + i * 0.0625, -0.05, 0.012 * (i % 2 ? 1 : -1)], [-0.47 + i * 0.0625 + 0.04 * (hash(o.seed, i) - 0.5), 0.32 + 0.09 * hash(o.seed, i, 1), 0], 0.024, 0.006, tint(c('#c0a262'), 0.8 + 0.35 * hash(o.seed, i, 2)), 4);
    for (const y of [0.09, 0.24]) m.box(0, 0, 1.01, 0.045, y, y + 0.018, tint(WOOD, 0.8));
  },
  oleandr(m, o) {
    for (let i = 0; i < 5; i++) {
      m.blob(-0.4 + i * 0.2, 0.18, 0, 0.14, 0.18 + 0.03 * hash(o.seed, i), 0.1, 0.22, o.seed + i, tint(EVER, 0.85 + 0.2 * hash(o.seed, i, 3)), 1);
      if (o.season === 'spring' || o.season === 'summer') for (let k = 0; k < 4; k++) m.prism(-0.45 + i * 0.2 + 0.1 * hash(i, k, 1), 0.16 * (hash(i, k, 2) - 0.5), 5, 0.024, 0, 0.25 + 0.08 * hash(i, k), 0.36, () => (hash(o.seed, i) < 0.6 ? c('#e58aa8') : FRAME));
    }
  },
  branka_hlina(m) {
    for (const s of [-1, 1]) { m.box(s * 0.36, 0, 0.29, 0.12, -0.15, 0.25, tint(MUD, 0.95)); m.box(s * 0.225, 0, 0.09, 0.15, -0.15, 0.42, MUD); }
    m.box(0, 0, 0.56, 0.13, 0.6, 0.66, tint(MUD, 1.06));
    for (const s of [-1, 1]) m.box(s * 0.225, 0, 0.09, 0.12, 0.42, 0.6, MUD);
    wicket(m, 0.36, TILE);
  },
  branka_palma(m) {
    for (const s of [-1, 1]) { m.branch([s * 0.21, -0.15, 0], [s * 0.21, 0.5, 0], 0.024, 0.02, TIMBER, 5); for (let i = 0; i < 5; i++) m.branch([s * (0.26 + i * 0.06), -0.05, 0], [s * (0.26 + i * 0.06), 0.35, 0], 0.022, 0.008, alt(c('#c0a262'), i), 4); }
    log(m, [-0.25, 0.48, 0], [0.25, 0.48, 0], 0.014, WOOD, 4);
    wicket(m, 0.33, c('#a9824c'));
  },
};

/** Čtverec pole; brázdy vedou podél osy x od −0,5 do 0,5. left a right = pole tu končí. */
export function cropModel(m: MeshBuilder, crop: CropRule, season: Season, seed: number): void {
  if (terraced(crop)) { vineyardSample(m, crop, season, seed); return; }
  const { state, height: h, color, accent } = crop.seasons[season];
  const [soil, green, extra] = [c(crop.soil), c(color), c(accent)];
  const rows = crop.look === 'melon' ? 2 : crop.look === 'vine' ? 3 : crop.look === 'grain' ? 6 : crop.look === 'flower' && h > 0 ? 5 : 4;
  // Hřbety brázd.
  for (let j = 0; j < rows; j++) {
    const [z0, z1] = [-0.5 + j / rows, -0.5 + (j + 1) / rows];
    const mid = (z0 + z1) / 2;
    for (const [a, b] of [[-0.5, 0], [0, 0.5]] as const) {
      m.quad([a, 0.045, mid], [a, 0.012, z1], [b, 0.012, z1], [b, 0.045, mid], tint(soil, 0.95));
      m.quad([a, 0.012, z0], [a, 0.045, mid], [b, 0.045, mid], [b, 0.012, z0], tint(soil, 1.08));
    }
    if (state === 'bare') continue;
    const each = (n: number, f: (x: number, z: number, k: number, r: number) => void): void => { for (let i = 0; i < n; i++) f(-0.5 + (i + 0.5) / n + 0.03 * (hash(seed, i, j) - 0.5), mid + 0.02 * (hash(seed, i, j, 2) - 0.5), i * 31 + j, hash(seed, i, j, 3)); };
    const y = 0.04;
    if (state === 'stubble') {
      each(18, (x, z, k) => m.prism(x, z, 3, 0.006, 0.005, y, y + h, () => alt(green, k), k, false));
      continue;
    }
    switch (crop.look) {
      case 'grain':
        // Tenká stébla s klasem na konci, trochu nakloněná větrem.
        each(26, (x, z, k, r) => {
          const t = h * (0.82 + 0.32 * r);
          const [lx, lz] = [0.05 * t * (1 + r), 0.12 * t * (hash(k, 4) - 0.5)];
          const zz = z + 0.09 * (hash(seed, k, 8) - 0.5);
          m.prism(x, zz, 3, 0.0055, 0.004, y - 0.01, y + t * 0.74, () => tint(green, 0.8 + 0.3 * r), k, false, [lx, lz]);
          m.prism(x + lx, zz + lz, 3, 0.011, 0, y + t * 0.7, y + t, () => tint(extra, 0.88 + 0.22 * r), k, false, [lx * 0.8, lz * 0.8]);
        });
        break;
      case 'head':
        each(4, (x, z, k, r) => {
          const q = h * (0.85 + 0.25 * r);
          m.blob(x, y + q * 0.45, z, q * 0.72, q * 0.55, q * 0.72, 0.08, k, tint(extra, 0.95 + 0.1 * r), 0);
          for (let i = 0; i < 5; i++) { const f = (i / 5) * Math.PI * 2 + k; const [p, s] = [Math.cos(f), Math.sin(f)]; m.tri([x + p * q * 0.2 - s * q * 0.5, y, z + s * q * 0.2 + p * q * 0.5], [x + p * q * 1.1, y + q * 0.5, z + s * q * 1.1], [x + p * q * 0.2 + s * q * 0.5, y, z + s * q * 0.2 - p * q * 0.5], tint(green, 0.85 + 0.25 * hash(i, k))); }
        });
        break;
      case 'leaf':
        each(5, (x, z, k, r) => {
          const t = h * (0.8 + 0.4 * r);
          m.prism(x, z, 5, 0.026, 0.012, y - 0.01, y + 0.018, () => extra);
          for (let i = 0; i < 5; i++) { const f = (i / 5) * Math.PI * 2 + k; m.branch([x, y + 0.01, z], [x + Math.cos(f) * t * 0.45, y + t, z + Math.sin(f) * t * 0.45], 0.02, 0.004, tint(green, 0.85 + 0.3 * hash(i, k)), 3); }
        });
        break;
      case 'vine':
        each(4, (x, z, k, r) => {
          m.branch([x, 0, z], [x, y + h * 1.05, z], 0.007, 0.006, TIMBER, 3);
          for (let i = 0; i < 3; i++) m.blob(x, y + h * (0.2 + i * 0.29), z, 0.06, h * 0.17, 0.055, 0.3, k * 3 + i, tint(green, 0.85 + 0.25 * r), -1);
          for (let i = 0; i < 3; i++) m.prism(x + 0.055 * Math.cos(k + i * 2), z + 0.055 * Math.sin(k + i * 2), 3, 0.012, 0.004, y + h * (0.25 + i * 0.22), y + h * (0.25 + i * 0.22) + 0.045, () => extra);
        });
        break;
      case 'flower':
        each(6, (x, z, k, r) => {
          const t = h * (0.85 + 0.3 * r);
          m.prism(x, z, 4, 0.02, 0.05, y, y + t * 0.8, () => tint(green, 0.85 + 0.2 * r), k);
          for (let i = 0; i < 3; i++) { const f = i * 2.1 + k; m.prism(x + Math.cos(f) * 0.034, z + Math.sin(f) * 0.034, 4, 0.021, 0.008, y + t * 0.8, y + t * 0.8 + 0.035, () => extra, f); }
        });
        break;
      case 'stalk':
        each(5, (x, z, k, r) => {
          const t = h * (0.85 + 0.25 * r);
          m.branch([x, y - 0.02, z], [x, y + t * 0.8, z], 0.011, 0.008, green, 4);
          for (let i = 0; i < 3; i++) { const f = i * 2.2 + k; m.branch([x, y + t * (0.2 + 0.2 * i), z], [x + Math.cos(f) * 0.09, y + t * (0.3 + 0.2 * i), z + Math.sin(f) * 0.09], 0.016, 0.003, tint(green, 0.9 + 0.2 * r), 3); }
          m.prism(x, z, 5, 0.028, 0.014, y + t * 0.78, y + t, () => tint(extra, 0.9 + 0.2 * r), k);
        });
        break;
      case 'melon':
        each(4, (x, z, k, r) => {
          for (let i = 0; i < 4; i++) { const f = i * 1.6 + k; const [p, s] = [x + Math.cos(f) * 0.09, z + Math.sin(f) * 0.1]; m.prism(p, s, 5, 0.06, 0.02, y - 0.015, y + 0.02 + 0.02 * r, () => tint(green, 0.85 + 0.3 * hash(i, k)), f); }
          if (h > 0.06 ? r < 0.6 : r < 0.25) m.blob(x, y + h * 0.4, z, h * 0.62, h * 0.52, h * 0.5, 0, k, (f) => tint(extra, f % 3 ? 1 : 1.5), 1);
        });
        break;
    }
  }
}
