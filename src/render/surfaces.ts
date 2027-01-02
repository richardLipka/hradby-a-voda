import * as THREE from 'three';
import { hash, SHELTERED, Surface } from './meshBuilder';

/**
 * Kreslené povrchy: střechy, zdi, dřevo, skály a půdy. Vzory vznikají v kódu, žádné obrázky se nestahují.
 *
 * Vzor nenese barvu, jen o kolik je místo světlejší nebo tmavší. Průměr je přesně 1, takže barvy domů, období ani celková
 * světlost se nezmění. Jaký povrch plocha má, si s sebou nese její barva (paint); tint ho zachová, clone zahodí.
 * Souřadnice vzoru se počítají až při kreslení z polohy a sklonu plochy, modely je proto nepotřebují.
 */
/** Rozměr opakování ve čtvercích a velikost nejmenšího tvaru; podle ní kresba v dálce mizí. Pořadí je pořadím vrstev textury. */
const KINDS: [Surface, number, number][] = [
  [Surface.Roof, 0.8, 0.07], [Surface.Plaster, 2, 0.12], [Surface.Blocks, 1.6, 0.1], [Surface.Grass, 3, 0.07], [Surface.Brick, 0.8, 0.05],
  [Surface.Wood, 1.2, 0.045], [Surface.Rock, 2.4, 0.16], [Surface.Sand, 3, 0.1], [Surface.Clay, 3, 0.09], [Surface.Packed, 2.4, 0.12],
  [Surface.Cyclopean, 1.8, 0.14], [Surface.Shingle, 1, 0.07], [Surface.Thatch, 1.2, 0.06],
];
export const SURFACES = KINDS.map(([k]) => k);
/** Povrch zdiva a dřeva podle stylu materiálu v datech. */
export const surfaceFor = (style: string): Surface => (style === 'stone' ? Surface.Blocks : style === 'brick' ? Surface.Brick : style === 'wood' ? Surface.Wood : Surface.Plain);
export const DRAWING = 512;

type Pattern = (u: number, v: number) => number;
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Hladký šum 0–1, který se po obou stranách opakuje; n = počet vln na šířku vzoru. */
function noise(n: number, seed: number, rows = n): Pattern {
  const at = Float32Array.from({ length: n * rows }, (_, i) => hash(i, seed));
  return (u, v) => {
    const x = u * n;
    const y = v * rows;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const a = (x - i) * (x - i) * (3 - 2 * (x - i));
    const b = (y - j) * (y - j) * (3 - 2 * (y - j));
    const [l, r, d, t] = [i % n, (i + 1) % n, (j % rows) * n, ((j + 1) % rows) * n];
    return (at[d + l]! * (1 - a) + at[d + r]! * a) * (1 - b) + (at[t + l]! * (1 - a) + at[t + r]! * a) * b;
  };
}

/** Nepravidelné kusy (skála, rozpraskaná hlína): vrátí číslo kusu, vzdálenost ke spáře v poměru k jeho velikosti a jak moc spára leží nahoře (1) nebo dole (-1). */
function shards(n: number, seed: number): (u: number, v: number) => { id: number; edge: number; up: number } {
  const px = Float32Array.from({ length: n * n }, (_, i) => 0.2 + 0.6 * hash(i, seed));
  const py = Float32Array.from({ length: n * n }, (_, i) => 0.2 + 0.6 * hash(i, seed, 1));
  const out = { id: 0, edge: 0, up: 0 };
  return (u, v) => {
    const x = u * n;
    const y = v * n;
    const i = Math.floor(x);
    const j = Math.floor(y);
    let near = 9;
    let next = 9;
    let nx = 0;
    let ny = 0;
    let mx = 0;
    let my = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const id = ((j + b + n) % n) * n + ((i + a + n) % n);
      const dx = i + a + px[id]! - x;
      const dy = j + b + py[id]! - y;
      const d = dx * dx + dy * dy;
      if (d < near) { next = near; mx = nx; my = ny; near = d; nx = dx; ny = dy; out.id = id; } else if (d < next) { next = d; mx = dx; my = dy; }
    }
    const gap = Math.sqrt((mx - nx) ** 2 + (my - ny) ** 2);
    out.edge = (next - near) / (2 * gap);
    out.up = (my - ny) / gap;
    return out;
  };
}

/** Tahy nakreslené předem do pole bodů: čára se od začátku ke konci zužuje a přes okraj pokračuje na druhé straně. */
class Marks {
  private readonly at: Float32Array;
  constructor(private readonly n: number) { this.at = new Float32Array(n * n); }
  line(x0: number, y0: number, x1: number, y1: number, wide: number, k: number): void {
    const { n } = this;
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * n * 1.5);
    for (let i = 0; i <= steps; i++) {
      const t = i / Math.max(1, steps);
      const r = Math.max(0.7, wide * n * (1 - t));
      const cx = (x0 + (x1 - x0) * t) * n;
      const cy = (y0 + (y1 - y0) * t) * n;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.at[mod(y, n) * n + mod(x, n)] = k;
    }
  }
  get(u: number, v: number): number { return this.at[Math.floor(v * this.n) * this.n + Math.floor(u * this.n)]!; }
}

/** Bobrovky: řady tašek s oblým spodkem, sousední posunuté o půl. */
function roofPattern(): Pattern {
  const [cols, rows] = [12, 10];
  const tone = Float32Array.from({ length: cols * rows }, (_, i) => 0.86 + 0.26 * hash(i, 11));
  return (u, v) => {
    const y = v * rows;
    let r = Math.floor(y);
    let shade = 1;
    let c = 0;
    let d = 0;
    let low = 0;
    for (let turn = 0; turn < 2; turn++) {
      const x = u * cols + (r & 1) * 0.5;
      c = Math.floor(x);
      d = Math.abs(x - c - 0.5) * 2;
      low = 0.36 * (1 - Math.sqrt(1 - d * d * 0.98));
      if (turn === 1 || y - r >= low) break;
      // Pod spodkem horní tašky je vidět spodní řada ve stínu.
      r--;
      shade = 0.62;
    }
    if (shade === 1) shade -= 0.2 * smooth(0.55, 1, y - r);
    return tone[mod(r, rows) * cols + (c % cols)]! * shade * (1 - 0.34 * smooth(0.86, 0.97, d)) * (1 + 0.16 * (1 - smooth(0.05, 0.16, y - r - low)));
  };
}

/** Štípaný šindel: řady úzkých prken různé šířky a odstínu, spodní hrany nerovné, pod nimi stín. */
function shinglePattern(): Pattern {
  const [cols, rows] = [16, 9];
  const fibre = noise(96, 61, 9);
  return (u, v) => {
    const y = v * rows;
    let r = Math.floor(y);
    let [c, x, low] = [0, 0, 0];
    let shade = 1;
    for (let turn = 0; turn < 2; turn++) {
      const row = mod(r, rows);
      x = u * cols + hash(row, 62) + 0.28 * Math.sin((u * 3 + hash(row, 63)) * Math.PI * 2);
      c = mod(Math.floor(x), cols);
      low = 0.2 * hash(c, row, 64);
      if (turn === 1 || y - r >= low) break;
      r--;
      shade = 0.55;
    }
    const row = mod(r, rows);
    const gap = Math.min(x - Math.floor(x), Math.ceil(x) - x);
    return (0.8 + 0.36 * hash(c, row, 65)) * shade * (0.92 + 0.16 * fibre(u, v)) * (0.6 + 0.4 * smooth(0.02, 0.1, gap)) * (1 - 0.16 * smooth(0.6, 1, y - r));
  };
}

/** Došky: silné vrstvy slámy s roztřepeným spodním okrajem a stébly po spádu. */
function thatchPattern(size: number): Pattern {
  const rows = 4;
  const [straw, tuft, big] = [noise(110, 71, 7), noise(38, 72, 4), noise(5, 73)];
  const marks = new Marks(size);
  for (let i = 0; i < 260; i++) { const [x, y] = [hash(i, 74), hash(i, 75)]; marks.line(x, y, x + 0.02 * (hash(i, 76) - 0.5), y - 0.05 - 0.06 * hash(i, 77), 0.0028, hash(i, 78) < 0.55 ? 0.17 : -0.2); }
  return (u, v) => {
    const y = v * rows + 0.2 * (tuft(u, 0.1) - 0.5) + 0.08 * (straw(u, 0.2) - 0.5);
    const t = y - Math.floor(y);
    return (0.86 + 0.24 * straw(u, v) + 0.12 * tuft(u, v) + 0.1 * (big(u, v) - 0.5) + marks.get(u, v)) * (0.66 + 0.34 * smooth(0, 0.09, t)) * (1 - 0.14 * smooth(0.7, 1, t));
  };
}

/** Omítka: velké nerovné skvrny, vodorovné tahy hladítkem a pár prasklin. */
function plasterPattern(size: number): Pattern {
  const [big, mid, fine] = [noise(4, 21), noise(11, 22), noise(48, 23)];
  const marks = new Marks(size);
  for (let i = 0; i < 34; i++) {
    const [x, y, len, k] = [hash(i, 41), hash(i, 42), 0.03 + 0.05 * hash(i, 43), hash(i, 44) > 0.5 ? 0.07 : -0.06];
    for (const side of [-1, 1]) marks.line(x, y, x + side * len, y - 0.005, 0.003, k);
  }
  for (let i = 0; i < 7; i++) {
    let [x, y] = [hash(i, 31), hash(i, 32)];
    const lean = hash(i, 34) - 0.5;
    for (let j = 0; j < 4; j++) { const [p, q] = [x + lean * 0.015 + (j % 2 ? 0.008 : -0.008), y + 0.012 + 0.012 * hash(i, j, 33)]; marks.line(x, y, p, q, 0.0022, -0.28); [x, y] = [p, q]; }
  }
  return (u, v) => {
    // Tři zřetelné odstíny místo plynulého přechodu, jako vybarvené štětcem.
    const t = big(u, v) * 0.65 + mid(u, v) * 0.35;
    return 0.95 + 0.05 * smooth(0.4, 0.44, t) + 0.05 * smooth(0.58, 0.62, t) + 0.03 * (fine(u, v) - 0.5) + marks.get(u, v);
  };
}

/** Kvádry: šestnáct řad po desetině čtverce, svislé spáry na vazbu a trochu nepravidelné. */
function blocksPattern(): Pattern {
  const [cols, rows] = [8, 16];
  const wear = noise(26, 51);
  const table = (seed: number): Float32Array => Float32Array.from({ length: cols * rows }, (_, i) => hash(i, seed));
  const [shift, tone, scratch, place] = [table(52), table(53), table(54), table(55)];
  /** Svislá spára vlevo od kamene c v řadě r. */
  const joint = (r: number, c: number): number => c + (r & 1) * 0.5 + 0.34 * (shift[r * cols + mod(c, cols)]! - 0.5);
  return (u, v) => {
    const r = Math.floor(v * rows);
    const f = v * rows - r;
    const x = u * cols;
    let c = Math.floor(x) + 1;
    while (joint(r, c) > x) c--;
    const id = r * cols + mod(c, cols);
    // Kámen má oblé rohy, vzdálenost ke kraji je v desetinách čtverce.
    const l = (x - joint(r, c)) * 2;
    const a = Math.min(l, (joint(r, c + 1) - x) * 2);
    const b = Math.min(f, 1 - f);
    const edge = a < 0.22 && b < 0.22 ? 0.22 - Math.sqrt((0.22 - a) ** 2 + (0.22 - b) ** 2) : Math.min(a, b);
    let k = 0.88 + 0.24 * tone[id]! + 0.07 * (wear(u, v) - 0.5);
    // Světlo shora: horní hrana svítí, spodní je ve stínu.
    if (edge < 0.2) { if (1 - f < 0.2) k += 0.1; else if (f < 0.2) k -= 0.1; }
    // Na některých kamenech dvě krátké rýhy.
    if (scratch[id]! < 0.3) {
      const p = l - 0.5 - 0.5 * place[id]!;
      const q = f - 0.45 - p * 0.2;
      if ((p > 0 && p < 0.4 && Math.abs(q) < 0.035) || (p > 0.12 && p < 0.34 && Math.abs(q + 0.16) < 0.03)) k -= 0.2;
    }
    return k * (0.6 + 0.4 * smooth(0.035, 0.085, edge));
  };
}

/** Tráva shora: světlejší a tmavší plochy a v nich trsy po třech stéblech. */
function grassPattern(size: number): Pattern {
  const [big, mid] = [noise(5, 61), noise(13, 62)];
  const marks = new Marks(size);
  for (let i = 0; i < 230; i++) {
    const [x, y, k] = [hash(i, 63), hash(i, 64), hash(i, 65) < 0.62 ? 0.15 : -0.15];
    const long = 0.015 + 0.011 * hash(i, 66);
    for (const lean of [-0.6, 0.05, 0.7]) marks.line(x + lean * 0.004, y, x + lean * long, y + long * (1.15 - 0.35 * Math.abs(lean)), 0.0032, k);
  }
  return (u, v) => {
    const t = big(u, v) * 0.6 + mid(u, v) * 0.4;
    return 0.95 + 0.05 * smooth(0.42, 0.45, t) + 0.05 * smooth(0.56, 0.59, t) + marks.get(u, v);
  };
}

/** Cihly: šestnáct řad na běhounovou vazbu se světlou maltou. */
function brickPattern(): Pattern {
  const [cols, rows] = [8, 16];
  const tone = Float32Array.from({ length: cols * rows }, (_, i) => { const k = hash(i, 71); return k < 0.12 ? 0.86 : k > 0.9 ? 1.14 : 0.92 + 0.14 * k; });
  return (u, v) => {
    const r = Math.floor(v * rows);
    const f = v * rows - r;
    const x = u * cols + (r & 1) * 0.5;
    const c = Math.floor(x);
    // Cihla je dvakrát delší než vyšší, vzdálenost ke kraji je v její výšce.
    const edge = Math.min((x - c) * 2, (c + 1 - x) * 2, f, 1 - f);
    const brick = tone[r * cols + (c % cols)]! + (edge < 0.24 ? (1 - f < 0.24 ? 0.07 : f < 0.24 ? -0.09 : 0) : 0);
    return brick + (1.4 - brick) * (1 - smooth(0.07, 0.12, edge));
  };
}

/** Dřevo: vlnitá léta podél trámu a tu a tam suk, který obtékají. */
function woodPattern(): Pattern {
  const lines = 26;
  const [bend, gap] = [noise(3, 81, 9), noise(7, 82, 40)];
  const tone = Float32Array.from({ length: lines }, (_, i) => 0.93 + 0.14 * hash(i, 83));
  const knots = Array.from({ length: 6 }, (_, i) => ({ x: (i + 0.8 * hash(i, 84)) / 6, y: hash(i, 85), r: 0.013 + 0.008 * hash(i, 86) }));
  const near = (a: number): number => a - Math.round(a);
  return (u, v) => {
    let p = v * lines + 2.2 * bend(u, v);
    let knot = 9;
    for (const k of knots) {
      const dx = near(u - k.x) / (k.r * 2.2);
      const dy = near(v - k.y) / k.r;
      const d = dx * dx + dy * dy;
      if (d < 12) { p += 0.9 * dy * Math.exp(-d * 0.4); knot = Math.min(knot, d); }
    }
    if (knot < 1) return knot > 0.45 ? 0.68 : 0.86;
    const band = Math.floor(p);
    const d = Math.min(p - band, band + 1 - p);
    return tone[mod(band, lines)]! - 0.24 * (1 - smooth(0.05, 0.13, d)) * smooth(0.3, 0.45, gap(u, v));
  };
}

/** Skála: hranaté plochy, každá jinak nasvícená, mezi nimi přerušované praskliny. */
function rockPattern(): Pattern {
  const [split, fine, open] = [shards(6, 91), shards(15, 92), noise(9, 93)];
  const [push, lift] = [noise(8, 96), noise(8, 97)];
  const [tone, spot] = [36, 225].map((n, k) => Float32Array.from({ length: n }, (_, i) => hash(i, 94 + k))) as [Float32Array, Float32Array];
  return (u, v) => {
    // Zvlněné hranice, jinak by skála vypadala jako dlažba.
    const big = split(mod(u + 0.09 * (push(u, v) - 0.5), 1), mod(v + 0.09 * (lift(u, v) - 0.5) + 0.03 * Math.sin(u * Math.PI * 4), 1));
    const small = fine(u, v);
    const wide = smooth(0.46, 0.62, open(u, v));
    let k = 0.91 + 0.18 * tone[big.id]! + 0.12 * (spot[small.id]! - 0.5);
    if (big.edge > 0.045 && big.edge < 0.085) k += 0.09 * wide;
    k -= 0.34 * (1 - smooth(0.018, 0.045, big.edge)) * wide;
    return k;
  };
}

/** Písek: krátké vlnky od větru, světlý hřeben a pod ním stín, a pár zrnek. */
function sandPattern(size: number): Pattern {
  const [bend, open, big] = [noise(4, 101, 3), noise(6, 102, 12), noise(5, 103)];
  const marks = new Marks(size);
  for (let i = 0; i < 260; i++) { const [x, y] = [hash(i, 104), hash(i, 105)]; marks.line(x, y, x + 0.002, y, 0.0026, hash(i, 106) < 0.5 ? 0.13 : -0.13); }
  return (u, v) => {
    const p = v * 14 + 2 * bend(u, v);
    const f = p - Math.floor(p);
    const wave = smooth(0.5, 0.62, open(u, v));
    return 0.97 + 0.05 * smooth(0.48, 0.52, big(u, v)) + wave * (f < 0.16 ? 0.12 : f < 0.36 ? -0.1 : 0) + marks.get(u, v);
  };
}

/** Jíl: mazlavé tmavší a světlejší plochy, obloučky po rýči a kamínky. */
function clayPattern(size: number): Pattern {
  const [big, mid] = [noise(6, 111), noise(15, 112)];
  const marks = new Marks(size);
  for (let i = 0; i < 90; i++) {
    const [x, y, r, k] = [hash(i, 113), hash(i, 114), 0.012 + 0.012 * hash(i, 115), hash(i, 116) < 0.5 ? -0.17 : 0.14];
    for (let j = 0; j < 4; j++) { const [a, b] = [0.5 + j * 0.53, 1.03 + j * 0.53]; marks.line(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.6, x + Math.cos(b) * r, y + Math.sin(b) * r * 0.6, 0.0018, k); }
  }
  for (let i = 0; i < 70; i++) { const [x, y] = [hash(i, 117), hash(i, 118)]; marks.line(x, y - 0.003, x + 0.004, y - 0.003, 0.0055, -0.2); marks.line(x, y, x + 0.003, y, 0.0048, 0.2); }
  return (u, v) => {
    const t = big(u, v) * 0.6 + mid(u, v) * 0.4;
    return 0.95 + 0.06 * smooth(0.42, 0.45, t) + 0.05 * smooth(0.57, 0.6, t) + marks.get(u, v);
  };
}

/** Ubitý jíl: vyschlý a popraskaný na destičky. */
function packedPattern(): Pattern {
  const [plates, open] = [shards(9, 121), noise(7, 122)];
  const tone = Float32Array.from({ length: 81 }, (_, i) => 0.94 + 0.12 * hash(i, 123));
  return (u, v) => {
    const { id, edge } = plates(u, v);
    let k = tone[id]!;
    if (edge > 0.06 && edge < 0.12) k += 0.05;
    return k - 0.28 * (1 - smooth(0.02, 0.055, edge)) * smooth(0.34, 0.5, open(u, v));
  };
}

/** Kyklopské zdivo: velké mnohoúhelné balvany těsně na sobě, každý vypouklý a jinak světlý. */
function cyclopeanPattern(): Pattern {
  const n = 8;
  const stones = shards(n, 131);
  const [push, lift, wear] = [noise(12, 132), noise(12, 133), noise(22, 134)];
  const tone = Float32Array.from({ length: n * n }, (_, i) => 0.88 + 0.26 * hash(i, 135));
  return (u, v) => {
    const { id, edge, up } = stones(mod(u + 0.035 * (push(u, v) - 0.5), 1), mod(v + 0.035 * (lift(u, v) - 0.5), 1));
    // Světlo shora: horní hrana balvanu svítí, spodní je ve stínu.
    const bevel = (1 - smooth(0.1, 0.17, edge)) * 0.13 * up;
    return (tone[id]! + bevel + 0.08 * (wear(u, v) - 0.5)) * (0.55 + 0.45 * smooth(0.02, 0.055, edge));
  };
}

const PATTERNS: Partial<Record<Surface, (size: number) => Pattern>> = {
  [Surface.Roof]: roofPattern, [Surface.Plaster]: plasterPattern, [Surface.Blocks]: blocksPattern, [Surface.Grass]: grassPattern, [Surface.Brick]: brickPattern,
  [Surface.Wood]: woodPattern, [Surface.Rock]: rockPattern, [Surface.Sand]: sandPattern, [Surface.Clay]: clayPattern, [Surface.Packed]: packedPattern, [Surface.Cyclopean]: cyclopeanPattern,
  [Surface.Shingle]: shinglePattern, [Surface.Thatch]: thatchPattern,
};

/** Kreslí povrch po kouscích, ať se mezi nimi stihne vykreslit hra. */
function* drawing(kind: Surface, size: number): Generator<void, Uint8Array, void> {
  const f = PATTERNS[kind]!(size);
  const raw = new Float32Array(size * size);
  let sum = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Čtyři vzorky na bod vyhladí hrany.
      const k = (f((x + 0.25) / size, (y + 0.25) / size) + f((x + 0.75) / size, (y + 0.25) / size) + f((x + 0.25) / size, (y + 0.75) / size) + f((x + 0.75) / size, (y + 0.75) / size)) / 4;
      raw[y * size + x] = k;
      sum += k;
    }
    if (y % 4 === 3) yield;
  }
  const mean = sum / raw.length;
  return Uint8Array.from(raw, (k) => Math.round(Math.min(1, Math.max(0, k / mean - 0.5)) * 255));
}

/** Nakreslí povrch: 0 až 255 znamená násobek barvy 0,5 až 1,5. První řádek je dole. */
export function drawSurface(kind: Surface, size = DRAWING): Uint8Array {
  const steps = drawing(kind, size);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

let drawings: THREE.DataArrayTexture | null = null;
/**
 * Všechny vzory v jedné vrstvené textuře. Nakreslí se jednou a slouží všem mapám; zmenšeniny pro dálku vytvoří grafická karta.
 * Kreslí se ve vlastním vlákně, aby spuštění hry nezdržely; do té doby jsou plochy hladké.
 */
export function surfaceTexture(): THREE.DataArrayTexture {
  if (drawings) return drawings;
  const data = new Uint8Array(DRAWING * DRAWING * SURFACES.length).fill(128);
  const t = drawings = new THREE.DataArrayTexture(data, DRAWING, DRAWING, SURFACES.length);
  let left = SURFACES.length;
  const done = (layer: number, pixels: Uint8Array): void => { data.set(pixels, layer * DRAWING * DRAWING); if (--left === 0) t.needsUpdate = true; };
  /** Bez vlákna se kreslí po kouscích mezi snímky. */
  const here = (): void => {
    left = SURFACES.length;
    let layer = 0;
    let steps = drawing(SURFACES[0]!, DRAWING);
    const draw = (): void => {
      for (const end = performance.now() + 12; performance.now() < end;) {
        const s = steps.next();
        if (!s.done) continue;
        done(layer, s.value);
        if (++layer === SURFACES.length) return;
        steps = drawing(SURFACES[layer]!, DRAWING);
      }
      setTimeout(draw, 0);
    };
    draw();
  };
  try {
    const worker = new Worker(new URL('./surfaceWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ layer: number; pixels: Uint8Array }>) => { done(e.data.layer, e.data.pixels); if (left === 0) worker.terminate(); };
    worker.onerror = () => { worker.terminate(); here(); };
  } catch { here(); }
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Zapnutá kresba: 1, vypnutá: 0. */
export interface Drawn { value: number }
/** Přidá kreslené povrchy do shaderu; volá se z onBeforeCompile před vším, co barvu dál mění (vlhkost, sníh). */
export function drawSurfaces(s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, drawn: Drawn): void {
  s.uniforms.uDrawn = drawn;
  s.uniforms.uDrawings = { value: surfaceTexture() };
  s.uniforms.uKinds = { value: KINDS.map(([, size, detail]) => new THREE.Vector2(size, detail)) };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSurface;\nuniform float uDrawn;\nvarying vec3 vDraw;')
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vDraw = vec3(0.0);
      float drawnAs = mod(aSurface + 0.5, ${SHELTERED}.0) - 0.5;
      if (uDrawn > 0.5 && drawnAs > 0.5) {
        vec3 n = normalize(normal);
        if (drawnAs > ${Surface.Patch}.0 - 0.5) transformed = vec3(0.0);
        else {
          // Směr do strany po svislé ploše je zaokrouhlený, aby sousední trojúhelníky navazovaly i daleko od počátku. Výš se měří z výšky.
          float turn = floor(atan(n.z, n.x) * 128.0 / 6.2831853 + 0.5) * 6.2831853 / 128.0;
          vec2 wall = vec2(position.z * cos(turn) - position.x * sin(turn), position.y / sqrt(max(0.02, 1.0 - n.y * n.y)));
          vec2 above = vec2(position.x, -position.z);
          int kind = int(drawnAs + 0.5);
          if (kind == ${Surface.Grass}) vDraw = vec3(above, drawnAs);
          else if (kind == ${Surface.Wood}) vDraw = vec3(abs(n.y) > 0.7 ? above : wall, drawnAs);
          else if (kind == ${Surface.WoodUp}) vDraw = vec3((abs(n.y) > 0.7 ? above : wall).yx, ${Surface.Wood}.0);
          // Skála a půdy se promítají podle převažujícího směru, takže přes hrany šikmých ploch většinou navazují.
          else if (kind >= ${Surface.Rock} && kind <= ${Surface.Packed}) vDraw = vec3(abs(n.y) > 0.57 ? above : abs(n.x) > abs(n.z) ? vec2(position.z, position.y) : vec2(position.x, position.y), drawnAs);
          else if (kind == ${Surface.Roof} || kind == ${Surface.Shingle} || kind == ${Surface.Thatch} ? n.y > 0.15 && n.y < 0.97 : abs(n.y) < 0.5) vDraw = vec3(wall, drawnAs);
        }
      }`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform mediump sampler2DArray uDrawings;\nuniform vec2 uKinds[${KINDS.length}];\nvarying vec3 vDraw;`)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      vec2 drawX = dFdx(vDraw.xy);
      vec2 drawY = dFdy(vDraw.xy);
      if (vDraw.z > 0.5) {
        int kind = int(vDraw.z + 0.5) - 1;
        vec2 how = uKinds[kind];
        // Když je tvar menší než pár bodů obrazovky, kresba se vytratí a zbude čistá barva.
        float far = max(length(drawX), length(drawY)) / how.y;
        float show = 1.0 - 0.85 * smoothstep(0.25, 0.9, far);
        diffuseColor.rgb *= 1.0 + show * (textureGrad(uDrawings, vec3(vDraw.xy / how.x, float(kind)), drawX / how.x, drawY / how.x).r - 0.5);
      }`);
}
