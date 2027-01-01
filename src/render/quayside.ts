import * as THREE from 'three';
import { CUT_SIZE, stepCount } from '../sim/stairs';
import { smallBoat } from './boats';
import { alt, barrel, bench, crate, type Draw, IRON, type Look, log, PALE, sack, WICKER, WOOD } from './clutterParts';
import { STONE, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, type V3 } from './meshBuilder';

/** Vybavení nábřeží. Záda jsou v z = 0 u hrany nad vodou, věc kouká dovnitř čtverce; čluny leží na hladině podél břehu. */
const ROPE = new THREE.Color('#c9b083');
const NET = new THREE.Color('#8f8a72');
const SAND = new THREE.Color('#cdb184');
const stoneOf = (o: Look): THREE.Color => (o.quay === 'sand' ? SAND : STONE);
/** Jak hluboko schody končí, když je věc jen na obrázku v katalogu. */
const SHOWN = -0.62;

/** Výšky stupňů od h0 k h1; staré schody nemají každý stejně vysoký. */
function rises(o: Look, h0: number, h1: number): number[] {
  const n = Math.max(1, Math.round((h0 - h1) / 0.085));
  return Array.from({ length: n }, (_, i) => h0 + ((h1 - h0) * (i + 1)) / n + (i + 1 < n ? 0.02 * (hash(o.seed, i, 11) - 0.5) : 0));
}
/** Zděné rameno: běží podél x od a k b a klesá z h0 na h1. Bok je z řádků lomového kamene, na nich leží ošlapané desky. */
function stoneFlight(m: MeshBuilder, o: Look, a: number, b: number, z0: number, z1: number, h0: number, h1: number, base: number): void {
  const c = stoneOf(o);
  const ys = rises(o, h0, h1);
  const w = (b - a) / ys.length;
  ys.forEach((y, i) => {
    const x = a + (i + 0.5) * w;
    m.box(x, (z0 + z1) / 2, Math.abs(w) - 0.001, Math.abs(z1 - z0) - 0.024, base, y - 0.04, tint(c, 0.62));
    // Deska kousek přečnívá a každá je jinak dlouhá.
    const over = 0.012 + 0.016 * hash(o.seed, i, 12);
    m.box(x + Math.sign(w) * 0.006, (z0 + z1) / 2, Math.abs(w) + 0.016, Math.abs(z1 - z0) + over, y - 0.048, y, tint(c, 0.94 + 0.16 * hash(o.seed, i, 13)));
  });
  masonry(m, o, Math.min(a, b), Math.max(a, b), [z0, z1], base, (x) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor((x - a) / w)))]! - 0.05);
}
/** Řádky kamene na svislých bocích v rovinách z, nahoře podle výšky top. */
function masonry(m: MeshBuilder, o: Look, x0: number, x1: number, sides: number[], base: number, top: (x: number) => number): void {
  const c = stoneOf(o);
  for (const z of sides) for (let row = 0; base + row * 0.1 < 0; row++) {
    const y = base + row * 0.1;
    let x = x0;
    for (let i = 0; x < x1 - 0.01; i++) {
      const to = Math.min(x1, x + 0.1 + 0.11 * hash(o.seed, row, i, 14));
      const high = Math.min(y + 0.092, top(x + 0.004), top(to - 0.004));
      if (high - y > 0.025 && to - x > 0.025) m.box((x + to) / 2, z, to - x - 0.009, 0.026, y, high, tint(c, 0.78 + 0.26 * hash(o.seed, row, i, 15)));
      x = to;
    }
  }
}
/** Tesané rameno: dvě šikmé schodnice, na nich nestejná prkna a dole kůly zaražené do dna. */
function woodFlight(m: MeshBuilder, o: Look, a: number, b: number, z0: number, z1: number, h0: number, h1: number): void {
  const ys = rises(o, h0, h1);
  const w = (b - a) / ys.length;
  const [lo, hi] = [Math.min(z0, z1), Math.max(z0, z1)];
  ys.forEach((y, i) => {
    const long = 0.02 + 0.03 * hash(o.seed, i, 16);
    m.box(a + (i + 0.5) * w, (lo + hi) / 2 + 0.012 * (hash(o.seed, i, 17) - 0.5), Math.abs(w) * 0.88 + 0.012, hi - lo + long, y - 0.032, y, tint(WOOD, 0.72 + 0.3 * hash(o.seed, i, 18)));
  });
  for (const z of [lo + 0.03, hi - 0.03]) m.branch([a, h0 - 0.085, z], [b, h1 - 0.055, z], 0.03, 0.03, tint(TIMBER, 1.05), 4);
}
/** Dřevěné zábradlí na kamenných schodech: dva kůly zapuštěné do stupňů a mezi nimi ohlazená tyč. */
function handrail(m: MeshBuilder, a: readonly [number, number, number], b: readonly [number, number, number]): void {
  for (const [x, y, z] of [a, b]) { stake(m, x, z, y - 0.05, y + 0.28); lashing(m, x, y + 0.245, z, 0.034); }
  const over = 0.06;
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  m.branch([a[0] - dx * over, a[1] + 0.25 - dy * over, a[2] - dz * over], [b[0] + dx * over, b[1] + 0.25 + dy * over, b[2] + dz * over], 0.015, 0.013, tint(WOOD, 0.9), 5);
}
/** Rozměry výřezů, stejné jako v pravidlech světa. */
const [ALONG, NOTCH, DEEP] = [CUT_SIZE.along.deep, CUT_SIZE.in.half, CUT_SIZE.in.deep];
/** Obezděná nebo obedněná stěna výřezu od bodu k bodu, nahoře s lemem v rovině dlažby. */
function lining(m: MeshBuilder, o: Look, wood: boolean, [x0, z0]: [number, number], [x1, z1]: [number, number], top: (u: number) => number, foot: number): void {
  const c = wood ? WOOD : stoneOf(o);
  const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = along ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const put = (u0: number, u1: number, y0: number, y1: number, thick: number, k: THREE.Color): void => {
    const u = (u0 + u1) / 2 - 0.5;
    m.box(mx + (along ? u * len : 0), mz + (along ? 0 : u * len), along ? (u1 - u0) * len : thick, along ? thick : (u1 - u0) * len, y0, y1, k);
  };
  put(0, 1, foot - 0.05, top(0.5) - 0.002, 0.02, tint(c, 0.5));
  const h = wood ? 0.115 : 0.12;
  for (let row = 0, y = -0.004; y > foot; row++, y -= h) {
    if (wood) { put(0, 1, Math.max(foot, y - h + 0.01), y, 0.034, tint(c, 0.62 + 0.22 * hash(o.seed, row, 31))); continue; }
    const n = Math.max(2, Math.round(len / 0.22));
    for (let i = -1; i < n; i++) {
      const [a, b] = [Math.max(0, (i + (row % 2 ? 0.5 : 1)) / n), Math.min(1, (i + (row % 2 ? 1.5 : 2)) / n)];
      if (b - a > 0.05) put(a + 0.01, b - 0.01, Math.max(foot, y - h + 0.01), y, 0.034, tint(c, 0.76 + 0.26 * hash(o.seed, row, i, 32)));
    }
  }
  const k = wood ? 1 : 3;
  for (let i = 0; i < k; i++) put(i / k + 0.004, (i + 1) / k - 0.004, -0.05, 0.03, 0.085, tint(c, (wood ? 0.8 : 1) + 0.12 * hash(o.seed, i, 33)));
}
/** Kamenné stupně kolmo k hraně: nahoře u z = deep, dole u vody. Široké rameno je v řadě z více desek. */
function inwardStone(m: MeshBuilder, o: Look, half: number, deep: number, foot: number, slab = 0.6): void {
  const c = stoneOf(o);
  const n = stepCount(-foot);
  // Čelo dlažby nad prvním stupněm.
  m.box(0, deep + 0.008, half * 2, 0.02, foot - 0.05, -0.001, tint(c, 0.82));
  for (let i = 0; i < n; i++) {
    const y = (foot * (i + 1)) / n;
    const z = deep * (1 - (i + 0.5) / n);
    m.box(0, z, half * 2 - 0.002, deep / n, foot - 0.3, y - 0.04, tint(c, 0.6));
    const k = Math.max(1, Math.round((half * 2) / slab));
    const shift = k > 1 && i % 2 ? 0.5 / k : 0;
    for (let j = 0; j <= k; j++) {
      const [a, b] = [Math.max(0, j / k - shift), Math.min(1, (j + 1) / k - shift)];
      if (b - a < 0.02) continue;
      // Uprostřed jsou stupně prošlapané, proto jsou krajní desky o chlup výš.
      const worn = 0.012 * hash(o.seed, i, j, 34);
      m.box(((a + b) / 2 - 0.5) * half * 2, z - 0.006, (b - a) * half * 2 - 0.006, deep / n + 0.012, y - 0.048, y - worn, tint(c, 0.92 + 0.18 * hash(o.seed, i, j, 35)));
    }
  }
}
/** Dřevěné stupně ve výřezu: prkna na podstupnicích, na šířku podepřená kůly. */
function boarded(m: MeshBuilder, o: Look, [a, b]: [number, number], [z0, z1]: [number, number], foot: number, run: 'x' | 'z', open = 0): void {
  const n = stepCount(-foot);
  const [cx, cz, w, d] = [(a + b) / 2, (z0 + z1) / 2, Math.abs(b - a), Math.abs(z1 - z0)];
  if (run === 'x') m.box(a - Math.sign(b - a) * 0.008, cz, 0.02, d, foot - 0.05, -0.001, tint(WOOD, 0.6)); else m.box(cx, z0 + 0.008, w, 0.02, foot - 0.05, -0.001, tint(WOOD, 0.6));
  for (let i = 0; i < n; i++) {
    const y = (foot * (i + 1)) / n;
    const u = (i + 0.5) / n;
    const [x, z] = run === 'x' ? [a + (b - a) * u, cz] : [cx, z0 + (z1 - z0) * u];
    const [sx, sz] = run === 'x' ? [w / n, d - 0.03] : [w - (open ? 0.006 : 0.03), d / n];
    m.box(x, z, sx, sz, foot - 0.3, y - 0.034, tint(WOOD, 0.42 + 0.1 * hash(o.seed, i, 36)));
    m.box(x, z, sx + (run === 'x' ? 0.014 : 0), sz + (run === 'z' ? 0.014 : 0), y - 0.034, y, tint(WOOD, 0.74 + 0.28 * hash(o.seed, i, 37)));
  }
  if (open) for (const s of [-1, 1]) stake(m, s * (open - 0.06), 0.03, foot - 0.3, foot + 0.42);
}
/** Kůl s osekanou hlavou. */
const stake = (m: MeshBuilder, x: number, z: number, y0: number, y1: number, r = 0.028): void => {
  m.prism(x, z, 7, r, r * 0.92, y0, y1, (i) => alt(TIMBER, i, 0.07));
  m.prism(x, z, 7, r * 0.92, r * 0.45, y1, y1 + 0.025, () => tint(TIMBER, 1.3));
};
/** Provaz omotaný kolem tyče nebo spoje. */
const lashing = (m: MeshBuilder, x: number, y: number, z: number, r: number): void => { for (const k of [-0.012, 0.012]) m.prism(x, z, 6, r, r, y + k - 0.009, y + k + 0.009, () => tint(ROPE, 0.85)); };
/** Rozměry dvojitých schodů: podesta je v půli výšky, dolní rameno míří od zdi. */
function double(o: Look): { foot: number; rest: number; half: number; land: number; run: number } {
  const foot = o.foot ?? SHOWN;
  const rest = Math.min(-0.09, Math.max(foot * 0.5, foot + 0.09));
  return { foot, rest, half: (o.room ?? 0.92) / 2, land: 0.14, run: Math.min(0.42, Math.max(0.12, (rest - foot) * 0.95)) };
}
/** Pachole: kamenný dřík s hlavou, která drží lano. */
function bollard(m: MeshBuilder, x: number, z: number, r: number, h: number, c: THREE.Color): void {
  m.prism(x, z, 10, r * 1.18, r * 1.1, -0.04, h * 0.14, (i) => alt(c, i, 0.05));
  m.prism(x, z, 10, r, r * 0.8, h * 0.14, h * 0.7, (i) => alt(c, i, 0.05));
  m.prism(x, z, 10, r * 0.8, r * 1.15, h * 0.7, h * 0.8, () => tint(c, 1.02));
  m.prism(x, z, 10, r * 1.15, r * 0.95, h * 0.8, h * 0.94, () => tint(c, 1.1));
  m.prism(x, z, 10, r * 0.95, r * 0.4, h * 0.94, h, () => tint(c, 1.15));
}

/** Smotané lano: kruhy položené na sobě. */
function coil(m: MeshBuilder, x: number, z: number, y: number, r: number, turns: number): void {
  for (let k = 0; k < turns; k++) {
    const q = r * (1 - 0.1 * (k % 2));
    for (let i = 0; i < 10; i++) {
      const at = (j: number): V3 => [x + Math.cos((j / 10) * Math.PI * 2) * q, y + 0.012 + k * 0.021, z + Math.sin((j / 10) * Math.PI * 2) * q];
      m.branch(at(i), at(i + 1), 0.012, 0.012, tint(ROPE, 0.9 + 0.1 * (k % 2)), 4);
    }
  }
}
function lying(m: MeshBuilder, x: number, y: number, z: number, r: number, h: number): void {
  log(m, [x, y, z], [x, y, z + h], r, WOOD, 8);
  for (const k of [0.15, 0.75]) log(m, [x, y, z + h * k], [x, y, z + h * k + 0.016], r * 1.05, IRON, 8);
}
/** Člunek uvázaný u kůlu při břehu. */
function moored(m: MeshBuilder, seed: number, load: (m: MeshBuilder) => void): void {
  const boat = new MeshBuilder();
  smallBoat(boat, seed);
  load(boat);
  m.stamp(boat, 0.03, 0, 0.17, (hash(seed, 3) - 0.5) * 0.12 + (hash(seed, 4) < 0.5 ? Math.PI : 0));
  m.prism(-0.38, 0.03, 6, 0.026, 0.022, -0.9, 0.24, (i) => alt(TIMBER, i, 0.06));
  m.branch([-0.38, 0.18, 0.03], [-0.31, 0.12, 0.15], 0.006, 0.006, ROPE, 3);
}

export const QUAYSIDE: Record<string, Draw> = {
  schody_voda(m, o) {
    const foot = o.foot ?? SHOWN;
    const side = hash(o.seed, 7) < 0.5 ? 1 : -1;
    const half = Math.min((o.room ?? 0.92) / 2, Math.max(0.2, -foot * 0.6));
    stoneFlight(m, o, -half * side, half * side, 0.012, -0.28, 0, foot, foot - 0.4);
    handrail(m, [-half * side * 0.9, -0.03, -0.255], [half * side * 0.9, foot, -0.255]);
  },
  schody_dvoje(m, o) {
    // Dvě ramena se sejdou na podestě a odtud vede společné rovně k vodě.
    const { foot, rest, half, land, run } = double(o);
    const wide = 0.27;
    const base = foot - 0.4;
    for (const s of [-1, 1]) stoneFlight(m, o, half * s, land * s, 0.012, -wide, 0, rest, base);
    m.box(0, 0.006 - wide / 2, land * 2, wide - 0.012, base, rest - 0.04, tint(stoneOf(o), 0.62));
    for (const s of [-1, 1]) m.box((s * land) / 2, 0.006 - wide / 2, land - 0.006, wide + 0.03, rest - 0.045, rest, tint(stoneOf(o), 1 + 0.08 * hash(o.seed, s + 3)));
    for (const s of [-1, 1]) handrail(m, [s * half * 0.94, -0.03, -wide + 0.025], [s * (land + 0.03), rest, -wide + 0.025]);
    const down = new MeshBuilder();
    stoneFlight(down, o, 0, run, -land, land, rest, foot, base);
    m.stamp(down, 0, 0, -wide, -Math.PI / 2);
  },
  schody_drevo(m, o) {
    const foot = o.foot ?? SHOWN;
    const side = hash(o.seed, 7) < 0.5 ? 1 : -1;
    const half = Math.min((o.room ?? 0.92) / 2, Math.max(0.2, -foot * 0.6)) - 0.03;
    woodFlight(m, o, -half * side, half * side, -0.02, -0.28, 0, foot);
    // Zábradlí z ohlazené tyče na dvou kůlech, od vody.
    stake(m, -half * side, -0.3, foot - 0.4, 0.26);
    stake(m, half * side, -0.3, foot - 0.4, foot + 0.32);
    m.branch([-half * side * 1.08, 0.24, -0.3], [half * side * 1.08, foot + 0.27, -0.3], 0.016, 0.014, tint(WOOD, 0.9), 5);
    lashing(m, -half * side, 0.215, -0.3, 0.034);
    lashing(m, half * side, foot + 0.29, -0.3, 0.034);
  },
  schody_drevo_dvoje(m, o) {
    const { foot, rest, half, land, run } = double(o);
    const wide = 0.28;
    for (const s of [-1, 1]) woodFlight(m, o, (half - 0.02) * s, land * s, -0.02, -wide, 0, rest);
    for (let i = 0; i < 4; i++) m.box((i - 1.5) * ((land * 2) / 4), -wide / 2 - 0.01, (land * 2) / 4 - 0.006, wide + 0.02 + 0.03 * hash(o.seed, i, 19), rest - 0.034, rest, tint(WOOD, 0.74 + 0.28 * hash(o.seed, i, 20)));
    for (const z of [-0.05, -wide + 0.02]) m.box(0, z, land * 2 + 0.05, 0.05, rest - 0.085, rest - 0.034, TIMBER);
    const down = new MeshBuilder();
    woodFlight(down, o, 0, run, -land + 0.03, land - 0.03, rest, foot);
    m.stamp(down, 0, 0, -wide, -Math.PI / 2);
    for (const s of [-1, 1]) {
      stake(m, s * (land + 0.02), -wide - 0.01, foot - 0.4, rest + 0.3);
      stake(m, s * (half - 0.02), -wide - 0.01, foot - 0.4, 0.24);
      m.branch([s * (half + 0.01), 0.22, -wide - 0.01], [s * land, rest + 0.27, -wide - 0.01], 0.015, 0.013, tint(WOOD, 0.9), 5);
      lashing(m, s * (land + 0.02), rest + 0.265, -wide - 0.01, 0.034);
    }
  },
  zebrik(m, o) {
    // Dvě tyče stojí šikmo ve vodě a horní konec se opírá o hranu; příčle jsou přivázané provazem.
    const foot = (o.foot ?? SHOWN) - 0.3;
    const [rest, top] = [-0.075, 0.26];
    const lean = Math.min(0.42, -foot * 0.33) / -foot;
    const at = (y: number): number => rest + (y - 0.04) * lean;
    const spread = (y: number): number => 0.105 - 0.03 * (y / -foot);
    for (const s of [-1, 1]) {
      const bow = 0.012 * (hash(o.seed, s + 5) - 0.5);
      const mid = foot * 0.45;
      const high = top + 0.05 * (hash(o.seed, s + 8) - 0.5);
      m.branch([s * spread(foot), foot, at(foot)], [s * spread(mid) + bow, mid, at(mid)], 0.024, 0.021, tint(TIMBER, 1.15), 6);
      m.branch([s * spread(mid) + bow, mid, at(mid)], [s * spread(high), high, at(high)], 0.021, 0.017, tint(TIMBER, 1.15), 6);
    }
    for (let y = 0.13, i = 0; y > foot + 0.08; y -= 0.115, i++) {
      const [w, tilt] = [spread(y) + 0.035, 0.014 * (hash(o.seed, i, 21) - 0.5)];
      m.branch([-w, y - tilt, at(y) - 0.018], [w, y + tilt, at(y) - 0.018], 0.0135, 0.0135, tint(WOOD, 0.8 + 0.3 * hash(o.seed, i, 22)), 5);
      for (const s of [-1, 1]) lashing(m, s * spread(y), y + s * tilt, at(y) - 0.006, 0.028);
    }
    // Nahoře je uvázaný ke kolíku v dlažbě, aby neodplaval.
    m.prism(0.17, 0.12, 6, 0.018, 0.013, -0.03, 0.07, (i) => alt(TIMBER, i));
    m.branch([0.17, 0.045, 0.12], [spread(0.05), 0.06, at(0.06)], 0.007, 0.007, ROPE, 4);
  },
  zebrik_zed(m, o) {
    // Svislý výklenek ve zdi: tmavé dno, ostění z větších kvádrů a dubové příčle zasazené do kamene.
    const foot = (o.foot ?? SHOWN) - 0.12;
    const c = stoneOf(o);
    m.box(0, -0.006, 0.27, 0.016, foot, -0.075, tint(c, 0.3));
    for (let y = foot, i = 0; y < -0.075; y += 0.17, i++) {
      const high = Math.min(-0.075, y + 0.162);
      if (high - y < 0.02) break;
      for (const s of [-1, 1]) { const w = (i + (s > 0 ? 1 : 0)) % 2 ? 0.13 : 0.085; m.box(s * (0.13 + w / 2), -0.028, w, 0.06, y, high, tint(c, 0.86 + 0.2 * hash(o.seed, i, s + 2))); }
    }
    for (let y = -0.13, i = 0; y > foot + 0.03; y -= 0.125, i++) m.branch([-0.15, y, -0.034], [0.15, y + 0.008 * (hash(o.seed, i) - 0.5), -0.034], 0.017, 0.017, tint(TIMBER, 1.1 + 0.3 * hash(o.seed, i, 23)), 6);
    // V obrubě je sešlapané místo a vedle něj kolík, kterého se člověk chytí.
    m.box(0, 0.045, 0.27, 0.17, -0.02, 0.034, tint(c, 0.82));
    m.prism(0.19, 0.1, 6, 0.024, 0.02, -0.03, 0.19, (i) => alt(TIMBER, i));
  },
  schody_podel(m, o) {
    const [foot, s] = [o.foot ?? SHOWN, o.flip ? -1 : 1];
    stoneFlight(m, o, -0.5 * s, 0.5 * s, 0, ALONG, 0, foot, foot - 0.02);
    m.box(-0.508 * s, ALONG / 2, 0.02, ALONG, foot - 0.05, -0.001, tint(stoneOf(o), 0.82));
    lining(m, o, false, [-0.5, ALONG], [0.5, ALONG], () => 0, foot);
    // Čelo výřezu na dolním konci; na horním se přichází z dlažby.
    lining(m, o, false, [0.5 * s, 0], [0.5 * s, ALONG], () => 0, foot);
    handrail(m, [-0.44 * s, -0.03, 0.03], [0.44 * s, foot + 0.01, 0.03]);
  },
  schody_podel_drevo(m, o) {
    const [foot, s] = [o.foot ?? SHOWN, o.flip ? -1 : 1];
    boarded(m, o, [-0.5 * s, 0.5 * s], [0, ALONG], foot, 'x');
    lining(m, o, true, [-0.5, ALONG], [0.5, ALONG], () => 0, foot);
    lining(m, o, true, [0.5 * s, 0], [0.5 * s, ALONG], () => 0, foot);
    stake(m, -0.44 * s, 0.03, foot, 0.3);
    stake(m, 0.44 * s, 0.03, foot - 0.3, 0.3);
    m.branch([-0.47 * s, 0.27, 0.03], [0.47 * s, 0.27, 0.03], 0.015, 0.014, tint(WOOD, 0.9), 5);
    for (const x of [-0.44, 0.44]) lashing(m, x, 0.265, 0.03, 0.034);
  },
  schody_zarez(m, o) {
    const foot = o.foot ?? SHOWN;
    inwardStone(m, o, NOTCH, DEEP, foot);
    const r = (hash(o.seed, 7) < 0.5 ? 1 : -1) * (NOTCH - 0.03);
    handrail(m, [r, -0.02, DEEP - 0.04], [r, foot + 0.02, 0.04]);
    for (const s of [-1, 1]) lining(m, o, false, [s * NOTCH, 0], [s * NOTCH, DEEP], () => 0, foot);
  },
  schody_zarez_drevo(m, o) {
    const foot = o.foot ?? SHOWN;
    boarded(m, o, [-NOTCH, NOTCH], [DEEP, 0], foot, 'z');
    for (const s of [-1, 1]) lining(m, o, true, [s * NOTCH, 0], [s * NOTCH, DEEP], () => 0, foot);
    const s = hash(o.seed, 7) < 0.5 ? 1 : -1;
    stake(m, s * (NOTCH - 0.03), 0.03, foot - 0.2, 0.32);
    stake(m, s * (NOTCH - 0.03), DEEP - 0.03, -0.1, 0.32);
    m.branch([s * (NOTCH - 0.03), 0.285, -0.01], [s * (NOTCH - 0.03), 0.285, DEEP], 0.015, 0.014, tint(WOOD, 0.9), 5);
  },
  schody_mezera(m, o) { inwardStone(m, o, 0.5, 1, o.foot ?? SHOWN, 0.5); },
  schody_mezera_drevo(m, o) { boarded(m, o, [-0.5, 0.5], [1, 0], o.foot ?? SHOWN, 'z', 0.5); },
  pachole_velke(m, o) {
    bollard(m, 0, 0.17, 0.115, 0.34, stoneOf(o));
    coil(m, 0, 0.17, 0.09, 0.118, 3);
    m.branch([0.09, 0.12, 0.1], [0.15, 0.02, -0.02], 0.013, 0.013, ROPE, 4);
  },
  pachole_dvojite(m, o) {
    m.box(0, 0.16, 0.56, 0.25, -0.05, 0.05, tint(stoneOf(o), 1.05));
    for (const x of [-0.16, 0.16]) bollard(m, x, 0.16, 0.08, 0.27, stoneOf(o));
    // Lano kolem obou hlav do osmičky.
    for (const s of [-1, 1]) for (const y of [0.09, 0.12]) m.branch([-0.16, y, 0.16 + s * 0.085], [0.16, y + 0.012, 0.16 - s * 0.085], 0.012, 0.012, ROPE, 4);
    for (const x of [-0.16, 0.16]) coil(m, x, 0.16, 0.075, 0.084, 2);
  },
  uvaziste_kamen(m) {
    m.prism(0, 0.12, 8, 0.075, 0.055, -0.04, 0.16, (i) => alt(STONE, i, 0.06), Math.PI / 8);
    m.prism(0, 0.12, 8, 0.08, 0.075, 0.16, 0.2, () => tint(STONE, 1.08), Math.PI / 8);
    m.prism(0, 0.12, 8, 0.075, 0.02, 0.2, 0.235, () => tint(STONE, 1.15), Math.PI / 8);
    coil(m, 0, 0.12, 0.05, 0.073, 3);
    m.branch([0.06, 0.07, 0.08], [0.1, 0.015, -0.01], 0.011, 0.011, ROPE, 4);
  },
  uvaziste_kuly(m) {
    for (const x of [-0.11, 0.11]) m.prism(x, 0.12, 7, 0.036, 0.034, -0.05, 0.25, (i) => alt(TIMBER, i, 0.06));
    m.branch([-0.18, 0.18, 0.12], [0.18, 0.18, 0.12], 0.02, 0.02, WOOD, 5);
    coil(m, -0.11, 0.12, 0.06, 0.045, 4);
    m.branch([-0.07, 0.1, 0.1], [0.09, 0.13, 0.15], 0.01, 0.01, ROPE, 4);
  },
  sudy_rada(m, o) {
    for (const x of [-0.25, 0]) barrel(m, x, 0.14, 0, 0.1, 0.26, x === 0 && hash(o.seed, 1) < 0.5 ? PALE : WOOD);
    lying(m, 0.24, 0.095, 0.05, 0.09, 0.26);
    m.box(0.13, 0.18, 0.03, 0.2, -0.03, 0.03, TIMBER);
  },
  bedny_stoh(m, o) {
    crate(m, -0.17, 0.16, 0, 0.23, 0.2, 0.05);
    crate(m, 0.1, 0.15, 0, 0.22, 0.19, -0.06);
    crate(m, -0.05, 0.15, 0.2, 0.2, 0.17, 0.2 * (hash(o.seed, 2) - 0.5));
    sack(m, 0.28, 0.17, 0, 0.075, o.seed);
  },
  lana(m) {
    coil(m, -0.13, 0.16, 0, 0.1, 4);
    // Kotva opřená o svinuté lano.
    m.branch([0.02, 0.02, 0.2], [0.27, 0.12, 0.12], 0.014, 0.012, IRON, 5);
    m.branch([0.24, 0.05, 0.12], [0.24, 0.17, 0.13], 0.01, 0.01, IRON, 4);
    for (const k of [-1, 1]) m.branch([0.02, 0.02, 0.2], [0.09, 0.05, 0.2 + k * 0.09], 0.014, 0.006, IRON, 4);
  },
  site(m, o) {
    for (const x of [-0.3, 0.3]) m.prism(x, 0.08, 5, 0.018, 0.014, -0.06, 0.42, () => TIMBER);
    m.branch([-0.33, 0.4, 0.08], [0.33, 0.4, 0.08], 0.012, 0.012, WOOD, 4);
    // Síť visí v obloucích z bidla.
    const at = (i: number, j: number): V3 => [-0.28 + i * 0.07, 0.4 - (j / 4) * (0.27 + 0.05 * Math.sin(i * 1.3 + o.seed)), 0.09 + 0.03 * (j / 4)];
    for (let i = 0; i <= 8; i++) for (let j = 0; j < 4; j++) {
      m.branch(at(i, j), at(i, j + 1), 0.0035, 0.0035, NET, 3);
      if (i < 8) m.branch(at(i, j + 1), at(i + 1, j + 1), 0.0035, 0.0035, NET, 3);
    }
    m.prism(0.12, 0.24, 8, 0.06, 0.075, 0, 0.11, (i) => alt(WICKER, i, 0.1));
  },
  lavicka_voda(m, o) {
    const b = new MeshBuilder();
    bench(b, [WOOD, PALE][o.seed % 2]!, false);
    m.stamp(b, 0, 0, 0.36, Math.PI);
  },
  clunek: (m, o) => moored(m, o.seed, () => undefined),
  clunek_naklad: (m, o) => moored(m, o.seed, (b) => { crate(b, -0.1, 0, 0.03, 0.085, 0.08, 0.15); barrel(b, 0.04, 0.01, 0.03, 0.036, 0.09); sack(b, 0.13, 0, 0.03, 0.036, o.seed); }),
  clunek_rybar: (m, o) => moored(m, o.seed, (b) => {
    b.branch([-0.2, 0.09, 0.02], [0.24, 0.28, 0], 0.006, 0.003, PALE, 4);
    b.prism(-0.04, 0, 7, 0.034, 0.042, 0.03, 0.08, (i) => alt(WICKER, i, 0.1));
    for (let i = 0; i < 4; i++) b.branch([0.05 + i * 0.03, 0.05, -0.04], [0.06 + i * 0.03, 0.055, 0.045], 0.014, 0.01, NET, 4);
  }),
  clun_dnem(m, o) {
    const b = new MeshBuilder();
    smallBoat(b, o.seed, true);
    m.stamp(b, 0, 0, 0, 0);
    for (const x of [-0.16, 0.16]) m.box(x, 0, 0.045, 0.24, -0.04, 0.04, TIMBER);
    m.branch([-0.3, 0.02, 0.17], [0.26, 0.03, 0.2], 0.01, 0.01, PALE, 4);
  },
};
