import * as THREE from 'three';
import { type CrownRule, FOREST_CROWN, hasForestShape, type Season, type TreeRule } from '../sim/rules';
import type { TreeState } from '../sim/world';
import { cactus, palm } from './exotic';
import { hash, MeshBuilder, type V3 } from './meshBuilder';
import { blossomed, detailCount, detailScale, DRY, GOLDEN, type Lod, ornament, type Plant } from './plantParts';

/** Kolik různých tvarů má každý druh rostliny v každé velikosti. */
export const VARIANTS = 4;

const BARK = new THREE.Color('#6b4f38');
/** Zuhelnatělé dřevo je černé, suché naproti tomu šedohnědé. */
const CHARRED = new THREE.Color('#1f1b1a');
const ASH = new THREE.Color('#8b857f');
const CUT = new THREE.Color('#d9b98a');
const BROAD_H = [0.45, 0.65, 0.9, 1.2];
const REED_H = [0.62, 0.76, 0.88, 1];

/** Základní výška podle velikosti; jehličnan má 2 až 5 pater. Druh ji násobí svým crown.height. */
const baseHeight = (rule: TreeRule, size: number): number => (rule.kind === 'conifer' ? 0.3 + (size + 2) * 0.2 : rule.kind === 'reed' ? REED_H[size]! : BROAD_H[size]!);

/** Celková výška rostliny, podle ní se vybírá podoba pro danou vzdálenost. */
export const plantHeight = (rule: TreeRule, size: number): number => baseHeight(rule, size) * rule.crown.height;

/** Suchý strom a pařez vypadají po celý rok stejně (sníh na ně kreslí shader), model tedy stačí jeden. */
export const looksSeasonal = (state: TreeState): boolean => state === 'alive';

/** Koruna téhož druhu v lese: výška zůstane, kmen je dlouho holý a koruna malá. */
export function forestCrown(crown: CrownRule): CrownRule {
  const { trunk, width } = crown.forest ?? FOREST_CROWN;
  const { stems: _one, ...rest } = crown;
  const out: CrownRule = { ...rest, trunk: Math.max(trunk, crown.trunk), width: crown.width * width };
  // Do kratší koruny se vejde méně listí i kratší převislé větve.
  if (crown.clumps !== undefined) out.clumps = Math.max(4, Math.round(crown.clumps * 0.7));
  if (crown.droop !== undefined) out.droop = crown.droop * 0.6;
  return out;
}

export function treeGeometry(species: TreeRule, size: number, variant: number, state: TreeState, season: Season = 'summer', forest = false, lod: Lod = 0, burnt = false): THREE.BufferGeometry {
  const tall = forest && hasForestShape(species);
  const rule = tall ? { ...species, crown: forestCrown(species.crown) } : species;
  const m = new MeshBuilder();
  const seed = variant * 97 + size * 13 + (rule.kind === 'conifer' ? 5 : 0);
  const rnd = (k: number): number => hash(seed, k);
  const reed = rule.crown.form === 'reeds';
  const alive = state === 'alive';
  // Rákosu stojí uschlé laty i přes podzim a zimu.
  const detail = !alive ? null : season === 'spring' ? rule.flower : season === 'summer' || reed ? rule.fruit : undefined;
  const p: Plant = {
    m, rule, size, seed, rnd, tall, lod,
    h: plantHeight(rule, size),
    burnt, bark: burnt ? CHARRED : state === 'dead' ? DRY : rule.bark ? new THREE.Color(rule.bark) : BARK,
    leaf: alive ? leafColor(rule, season, variant, rnd) : null,
    detail: detail ?? null,
  };
  if (reed) reeds(p, state);
  else if (burnt && state !== 'stump') charred(p);
  else if (state === 'stump') stump(p, (0.035 + size * 0.014) * (rule.kind === 'shrub' || rule.kind === 'cactus' ? 0.5 : 0.85));
  else if (rule.crown.form === 'palm') palm(p);
  else if (rule.crown.form === 'cactus') cactus(p);
  else if (rule.crown.form === 'tiers') tiers(p);
  else clumps(p);
  return m.build();
}

function leafColor(rule: TreeRule, season: Season, variant: number, rnd: (k: number) => number): ((k: number) => THREE.Color) | null {
  if (season === 'autumn') {
    // Každý strom má svou hlavní podzimní barvu a pár větví jinou.
    const all = rule.leaf.autumn.map((c) => new THREE.Color(c));
    return (k) => all[(variant + (rnd(900 + k) < 0.3 ? 1 : 0)) % all.length]!;
  }
  const hex = rule.leaf[season];
  if (!hex) return null;
  const c = new THREE.Color(hex);
  return () => c;
}

function stump({ m, rnd, bark, lod }: Plant, r: number): void {
  const h = 0.06 + rnd(1) * 0.05;
  const n = [7, 6, 5, 4][lod]!;
  m.prism(0, 0, n, r * 1.5, r, -0.15, h, (i) => bark.clone().multiplyScalar(0.85 + 0.3 * rnd(i)), 0, false);
  m.prism(0, 0, n, r, r * 0.55, h, h + 0.004, () => CUT);
  if (lod > 1) return;
  // kořenové náběhy
  for (let i = 0; i < 3; i++) {
    const t = (i + rnd(20 + i) * 0.6) * 2.1;
    m.branch([0, 0.03, 0], [Math.cos(t) * r * 2.4, -0.03, Math.sin(t) * r * 2.4], r * 0.5, r * 0.15, bark);
  }
}

/** Po požáru: tlustý černý kmen s ulomenou špičkou a pár pahýly větví, bez větviček. Na kůře a u paty je popel. */
function charred({ m, rule, size, h, rnd, bark, lod, tall }: Plant): void {
  const conifer = rule.crown.form === 'tiers';
  const stems = (rule.crown.stems ?? 1) > 1 ? 3 : 1;
  const sides = [7, 6, 4, 3][lod]!;
  const top = h * (conifer ? 0.82 : stems > 1 ? 0.5 : 0.68) * (0.85 + 0.2 * rnd(1));
  const r = (0.03 + size * 0.013) * (stems > 1 ? 0.55 : 1);
  const shade = (i: number): THREE.Color => bark.clone().lerp(ASH, i % 3 === 0 ? 0.28 * rnd(10 + i) : 0.05);
  for (let k = 0; k < stems; k++) {
    const a = k * GOLDEN + rnd(2) * 6;
    const lean: [number, number] = stems > 1 ? [Math.cos(a) * top * 0.4, Math.sin(a) * top * 0.4] : [(rnd(3) - 0.5) * 0.08, (rnd(4) - 0.5) * 0.08];
    m.prism(0, 0, sides, r * 1.5, r * 0.55, -0.15, top, shade, 0, false, lean);
    // Ulomená špička je šikmá, ne rovně uříznutá.
    m.branch([lean[0], top - 0.03, lean[1]], [lean[0] + r * 0.7, top + r * 3, lean[1] - r * 0.4], r * 0.55, r * 0.08, bark, Math.min(4, sides));
    const limbs = stems > 1 ? 1 : [3 + size * 2, 3 + size, 3, 2][lod]!;
    for (let i = 0; i < limbs; i++) {
      const f = (tall ? 0.55 : 0.38) + (0.55 - (tall ? 0.15 : 0)) * ((i + rnd(20 + i)) / limbs);
      const b = i * GOLDEN + rnd(40 + i) * 1.5;
      const l = h * (conifer ? 0.1 : 0.2) * (0.6 + 0.8 * rnd(60 + i));
      const from: V3 = [lean[0] * f, top * f, lean[1] * f];
      m.branch(from, [from[0] + Math.cos(b) * l, from[1] + l * (conifer ? 0.05 : 0.75), from[2] + Math.sin(b) * l], r * 0.45, r * 0.18, shade(i), Math.min(4, sides));
    }
  }
  if (lod < 2) m.prism(0, 0, 7, r * 3.4, r * 1.6, -0.02, 0.025, (i) => ASH.clone().multiplyScalar(0.55 + 0.3 * rnd(80 + i)), 0, false);
}

/** Suché pahýly pod korunou, kam už v lese nedosáhne světlo. */
function snags({ m, size, rnd, bark, lod }: Plant, top: number, r: number, lean: [number, number]): void {
  if (lod > 1) return;
  for (let i = 0; i < 1 + size; i++) {
    const f = 0.45 + 0.45 * rnd(1600 + i);
    const a = i * GOLDEN + rnd(1620 + i) * 2;
    const l = r * (1.5 + 1.1 * rnd(1640 + i));
    const at: V3 = [lean[0] * f, top * f, lean[1] * f];
    m.branch(at, [at[0] + Math.cos(a) * l, at[1] + l * 0.25, at[2] + Math.sin(a) * l], r * 0.26, r * 0.1, bark);
  }
}

/** Patra větví kolem kmene: smrk, jedle, modřín. Bez jehličí zbudou holé větve. */
function tiers(p: Plant): void {
  const { m, rule, size, h, rnd, bark, leaf, detail, tall, lod } = p;
  const { crown } = rule;
  const full = Math.max(tall ? 2 : 1, Math.round((size + 2 + (crown.tiers ?? 0)) * (tall ? 0.7 : 1)));
  const count = lod === 3 ? Math.max(1, Math.ceil(full * 0.6)) : full;
  const sides = [4, 3, 2, 2][lod]!;
  const thick = [1, 1.05, 1.3, 1.6][lod]!;
  const droop = crown.droop ?? 0.3;
  const r = (0.022 + size * 0.007) * 0.82;
  const lean: [number, number] = [(rnd(1) - 0.5) * 0.05, (rnd(2) - 0.5) * 0.05];
  m.prism(0, 0, [6, 5, 4, 3][lod]!, r * 1.3, leaf ? r * 0.5 : r * 0.2, -0.15, leaf ? h * 0.8 : h, () => bark, 0, true, lean);
  const y0 = h * crown.trunk;
  if (tall) snags(p, y0, r, lean);
  const step = (h - y0) / (count + 0.35);
  const spots: V3[] = [];
  for (let t = 0; t < count; t++) {
    const f = t / count;
    const y = y0 + t * step;
    const radius = (0.15 + size * 0.035) * crown.width * (1 - f * 0.68) * (0.9 + 0.2 * rnd(30 + t));
    const cx = lean[0] * f;
    const cz = lean[1] * f;
    if (!leaf) {
      const n = [9, 8, 6, 5][lod]!;
      for (let i = 0; i < n; i++) {
        if (rnd(200 + t * 9 + i) < 0.15) continue; // některé větve chybí
        const a = ((i + rnd(100 + t * 9 + i) * 0.7) / n) * Math.PI * 2 + t;
        const l = radius * (0.8 + 0.4 * rnd(300 + t * 9 + i));
        const from = y + step * (0.25 + 0.5 * rnd(350 + t * 9 + i));
        const tip: V3 = [cx + Math.cos(a) * l, from - step * droop * 0.5, cz + Math.sin(a) * l];
        m.branch([cx, from, cz], tip, r * 0.5 * thick, r * 0.14 * thick, bark, sides);
        if (lod > 1) continue;
        for (const side of [-1, 1]) {
          const mid: V3 = [cx + Math.cos(a) * l * 0.55, from - step * droop * 0.27, cz + Math.sin(a) * l * 0.55];
          m.branch(mid, [mid[0] + Math.cos(a + side * 0.8) * l * 0.38, mid[1], mid[2] + Math.sin(a + side * 0.8) * l * 0.38], r * 0.3, r * 0.08, bark, sides);
        }
      }
      continue;
    }
    // Patro: jehlan s nestejně dlouhými a svěšenými špičkami větví.
    const n = [9, 7, 6, 4][lod]!;
    const top = y + step * 1.75 * (1 - (crown.gap ?? 0));
    const color = leaf(t);
    const rim: V3[] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + (rnd(400 + t * 11 + i) - 0.5) * 0.5) / n) * Math.PI * 2 + t * 0.7;
      const l = radius * (lod > 1 ? 0.96 : i % 2 ? 0.78 : 1.05) * (0.88 + 0.24 * rnd(500 + t * 11 + i));
      rim.push([cx + Math.cos(a) * l, y - (i % 2 ? 0 : step * droop * 0.55) + (rnd(600 + t * 11 + i) - 0.5) * 0.03, cz + Math.sin(a) * l]);
    }
    for (let i = 0; i < n; i++) {
      const a = rim[i]!;
      const b = rim[(i + 1) % n]!;
      const c = color.clone().multiplyScalar(0.8 + 0.28 * f + 0.18 * rnd(700 + t * 11 + i));
      m.tri(b, a, [cx, top, cz], c);
      if (lod < 2) m.tri(a, b, [cx, y + step * 0.3, cz], c.clone().multiplyScalar(0.6));
      const k = 0.25 + 0.5 * rnd(800 + t * 11 + i);
      spots.push([a[0] + (cx - a[0]) * k, a[1] + (top - a[1]) * k, a[2] + (cz - a[2]) * k]);
    }
  }
  if (!detail) return;
  const n = Math.min(spots.length, detailCount(detail, size, lod));
  for (let i = 0; i < n; i++) ornament(p, detail, spots[Math.floor(((i + rnd(850 + i)) / n) * spots.length)]!, detailScale(size, lod));
}

/** Poloměr koruny (0–1) v poměrné výšce t podle zvoleného obrysu. */
function outline(shape: TreeRule['crown']['shape'], t: number): number {
  switch (shape) {
    case 'oval': return Math.sqrt(Math.max(0, 1 - (2.05 * t - 0.95) ** 2)) * 0.95 + 0.05;
    case 'dome': return Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.25) / 0.8) ** 2)) * (t < 0.25 ? 0.85 + 0.6 * t : 1);
    case 'cone': return t < 0.18 ? 0.75 + 1.4 * t : 1 - (t - 0.18) * 1.05;
    case 'spread': return 0.55 + 0.6 * t - Math.max(0, t - 0.72) * 2;
    default: return Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  }
}

/** Koruna z chuchvalců listí na větvích: listnáče, křoviny, borovice a tis. */
function clumps(p: Plant): void {
  const { m, rule, size, h, seed, rnd, bark, leaf, detail, tall, lod } = p;
  const sides = [4, 3, 2, 2][lod]!;
  const thick = [1, 1.05, 1.3, 1.7][lod]!;
  const { crown } = rule;
  const shrub = (crown.stems ?? 1) > 1;
  const r = (0.025 + size * 0.013) * (shrub ? 0.45 : 0.82);
  const lean: [number, number] = shrub ? [0, 0] : [(rnd(2) - 0.5) * 0.08, (rnd(3) - 0.5) * 0.08];
  const low = h * crown.trunk;
  const radius = h * crown.width;
  const n = Math.max(3, Math.round((crown.clumps ?? 8) * [0.5, 0.65, 0.85, 1][size]!));
  const flat = crown.flat ?? 0.85;
  const droop = (crown.droop ?? 0) * h;
  // Čím méně chuchvalců, tím větší, aby koruna zůstala plná.
  const base = radius * (crown.clump ?? 0.5) * Math.min(1.25, Math.sqrt((crown.clumps ?? 8) / n));

  if (tall) snags(p, low, r, lean);
  if (!shrub) {
    m.prism(0, 0, [6, 5, 4, 3][lod]!, r * 1.5, r * 0.85, -0.15, low, () => bark, 0, lod < 2, lean);
    if (!leaf || lod < 2) m.branch([lean[0], low - 0.02, lean[1]], [lean[0] * 1.5, h - base * 0.6, lean[1] * 1.5], r * 0.8, r * 0.15, bark, sides);
  }
  const balls: { at: V3; rx: number; ry: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const wide = Math.max(0.12, outline(crown.shape, t));
    const s = base * (0.86 + 0.28 * rnd(20 + i)) * (0.72 + 0.28 * wide);
    const ry = s * flat;
    const a = i * GOLDEN + rnd(4) * 6 + (rnd(40 + i) - 0.5) * 0.7;
    // Horní chuchvalec sedí nad kmenem, ostatní se drží obrysu koruny.
    const l = i === n - 1 && crown.shape !== 'spread' ? radius * 0.1 : Math.max(0, radius * wide - s * 0.72) * (0.86 + 0.22 * rnd(60 + i));
    // V lese koruna pod svůj začátek nepřesahuje, kmen má zůstat holý.
    const floor = Math.min(h - ry, tall ? low + ry * 0.7 : Math.max(low, ry * 0.75));
    const y = floor + (h - ry - floor) * t;
    balls.push({ at: [lean[0] + Math.cos(a) * l, y, lean[1] + Math.sin(a) * l], rx: s, ry });
  }

  if (lod === 3 && leaf) { silhouette(p, balls, lean); return; }
  balls.forEach(({ at, rx, ry }, i) => {
    const a = Math.atan2(at[2] - lean[1], at[0] - lean[0]);
    if (shrub) {
      const stem = Math.max(r * 0.8, h * 0.06) * (0.6 + rnd(80 + i));
      m.branch([Math.cos(a) * stem, -0.05, Math.sin(a) * stem], at, r * thick, r * 0.45 * thick, bark, sides);
    } else if (!leaf || lod < 2) {
      // Větev vyrůstá z kmene o kus níž, než kde nese listí.
      const k = Math.max(0, Math.min(0.92, ((at[1] - low) / (h - low)) * 0.6 - 0.05));
      m.branch([lean[0] * (1 + k * 0.5), low - 0.02 + (h - low) * k, lean[1] * (1 + k * 0.5)], at, r * 0.6 * (1 - k * 0.5) * thick, r * 0.26 * thick, bark, sides);
    }
    const strands = droop > 0 ? Math.round((4 + Math.round(droop * 9)) * [1, 0.7, 0.45, 0.3][lod]!) : 0;
    if (leaf) {
      const c = leaf(i).clone().multiplyScalar(0.88 + 0.2 * rnd(95 + i));
      const color = blossomed(detail, c, lod, blossomCover(p, balls), (k) => hash(seed, i, k, 7));
      // Méně plošek kouli zmenší, proto se o kousek zvětší.
      const g = [1, 1.07, 1.2][lod]!;
      m.blob(at[0], at[1], at[2], rx * g, ry * g, rx * g, crown.noise ?? 0.17, seed + i * 7, color, 1 - lod);
      for (let k = 0; k < strands; k++) {
        const b = a + ((k + rnd(500 + i * 9 + k)) / strands - 0.5) * 4.4;
        const from: V3 = [at[0] + Math.cos(b) * rx * 0.8, at[1] + ry * 0.1, at[2] + Math.sin(b) * rx * 0.8];
        const end = Math.max(0.04, from[1] - ry * 0.4 - droop * (0.75 + 0.4 * rnd(560 + i * 9 + k)));
        m.branch(from, [from[0] + Math.cos(b) * rx * 0.16, end, from[2] + Math.sin(b) * rx * 0.16], rx * 0.27 * thick, rx * 0.05, c.clone().multiplyScalar(0.92 + 0.16 * rnd(620 + i * 9 + k)), sides);
      }
      return;
    }
    // Holá koruna: větévky sahají zhruba tam, kde je v létě listí.
    const twigs = (shrub ? [4, 3, 2, 1] : [6, 5, 3, 1])[lod]!;
    for (let k = 0; k < twigs; k++) {
      // Jediná větévka v nejhrubší podobě míří ven, aby koruna zůstala stejně široká.
      const b = a + (twigs === 1 ? 0 : ((k + rnd(200 + i * 9 + k)) / twigs - 0.5) * 4.6);
      const out = rx * (0.65 + 0.45 * rnd(280 + i * 9 + k));
      const rise = ry * (0.15 + 0.95 * rnd(360 + i * 9 + k));
      const tip: V3 = [at[0] + Math.cos(b) * out, at[1] + rise, at[2] + Math.sin(b) * out];
      m.branch(at, tip, r * 0.26 * thick, r * 0.06 * thick, bark, sides);
      if (strands > 0 && lod < 3) m.branch(tip, [tip[0] + Math.cos(b) * rx * 0.12, Math.max(0.04, tip[1] - droop - ry * 0.4), tip[2] + Math.sin(b) * rx * 0.12], r * 0.12 * thick, r * 0.05 * thick, bark, sides);
    }
  });

  if (!detail) return;
  const count = detailCount(detail, size, lod);
  for (let i = 0; i < count; i++) {
    const { at, rx, ry } = balls[Math.floor(rnd(1000 + i) * balls.length)]!;
    const a = rnd(1200 + i) * Math.PI * 2;
    const y = -0.45 + 1.3 * rnd(1400 + i);
    const v = Math.min(0.95, y);
    const l = Math.sqrt(1 - v * v);
    ornament(p, detail, [at[0] + Math.cos(a) * l * rx, at[1] + v * ry, at[2] + Math.sin(a) * l * rx], detailScale(size, lod));
  }
}

/** Jaký díl koruny zakrývají květy či plody: celé plošky podle share a k tomu jednotlivé kousky. */
function blossomCover({ detail, size }: Plant, balls: { rx: number; ry: number }[]): number {
  if (!detail) return 0;
  const s = detail.size * detailScale(size, 0);
  // Plocha osmistěnu proti ploše koulí; koule se zčásti překrývají, vidět je zhruba polovina.
  const piece = detail.form === 'dot' ? 6.9 * s * s : 9 * s * s;
  const crown = balls.reduce((a, b) => a + 4 * Math.PI * b.rx * (b.rx + 2 * b.ry) / 3, 0);
  const pieces = Math.min(0.6, (detailCount(detail, size, 0) * piece) / crown);
  const share = detail.share ?? 0;
  return share + (1 - share) * pieces;
}

/** Nejvzdálenější podoba: celá koruna jako jeden dvacetistěn přes všechny chuchvalce. */
function silhouette(p: Plant, balls: { at: V3; rx: number; ry: number }[], lean: [number, number]): void {
  const { m, seed, leaf, rnd, detail, lod } = p;
  let [lo, hi, wide] = [Infinity, -Infinity, 0];
  for (const { at, rx, ry } of balls) {
    lo = Math.min(lo, at[1] - ry);
    hi = Math.max(hi, at[1] + ry);
    wide += (Math.hypot(at[0] - lean[0], at[2] - lean[1]) + rx) / balls.length;
  }
  const cover = blossomCover(p, balls);
  const color = (k: number): THREE.Color => {
    const c = blossomed(detail, leaf!(k), lod, cover, () => hash(seed, k, 9));
    return (c instanceof THREE.Color ? c : c(k)).clone().multiplyScalar(0.9 + 0.16 * rnd(95 + k));
  };
  m.blob(lean[0], (lo + hi) / 2, lean[1], wide * 1.12, ((hi - lo) / 2) * 1.05, wide * 1.12, 0.12, seed, color, 0);
}

/** Trs rákosu: tenká stébla, dlouhé listy a na vrcholu laty nebo doutníky. */
function reeds(p: Plant, state: TreeState): void {
  const { m, rule, size, h, rnd, bark, leaf, detail, lod } = p;
  const n = Math.max(2, Math.round((rule.crown.stems ?? 10) * [0.55, 0.7, 0.85, 1][size]! * [1, 1, 0.8, 0.5][lod]!));
  const thick = [1, 1.1, 1.5, 2.4][lod]!;
  const spread = h * rule.crown.width;
  const heads = detail ? Math.min(n, detailCount(detail, size, 0)) : 0;
  for (let i = 0; i < n; i++) {
    const a = i * GOLDEN + rnd(10 + i);
    const l = spread * Math.sqrt((i + 0.3) / n);
    const foot: V3 = [Math.cos(a) * l, -0.08, Math.sin(a) * l];
    const tall = (state === 'stump' ? 0.12 : 1) * h * (0.72 + 0.28 * rnd(40 + i));
    const bend = tall * (0.05 + 0.13 * rnd(70 + i)) * (state === 'dead' ? 2.6 : 1);
    const tip: V3 = [foot[0] + Math.cos(a) * bend, tall, foot[2] + Math.sin(a) * bend];
    const color = (leaf ? leaf(i) : p.burnt ? bark : DRY).clone().multiplyScalar(0.84 + 0.3 * rnd(100 + i));
    m.branch(foot, tip, 0.011 * thick, 0.005 * thick, color, [4, 3, 2, 2][lod]!);
    if (state === 'stump') continue;
    for (let k = 0; k < [2, 2, 1, 1][lod]!; k++) {
      // List: úzký trojúhelník viditelný z obou stran.
      const b = a + (rnd(130 + i * 3 + k) - 0.5) * 4;
      const y = tall * (0.12 + 0.3 * k);
      const f = y / tall;
      const at: V3 = [foot[0] + (tip[0] - foot[0]) * f, y, foot[2] + (tip[2] - foot[2]) * f];
      const reach = h * (0.14 + 0.12 * rnd(190 + i * 3 + k));
      const end: V3 = [at[0] + Math.cos(b) * reach, y + h * (0.3 + 0.2 * rnd(250 + i * 3 + k)), at[2] + Math.sin(b) * reach];
      const [sx, sz] = [-Math.sin(b) * 0.014 * thick, Math.cos(b) * 0.014 * thick];
      const c1: V3 = [at[0] + sx, y, at[2] + sz];
      const c2: V3 = [at[0] - sx, y, at[2] - sz];
      const shade = color.clone().multiplyScalar(0.92);
      m.tri(c1, c2, end, shade);
      m.tri(c2, c1, end, shade);
    }
    if (i < heads) ornament(p, detail!, tip, 1);
  }
}
