import * as THREE from 'three';
import { courtyards, houseStyle, innerYards, setYards, unitBase, seedOf, yardList } from '../sim/houses';
import { setGround, townGround } from '../sim/roads';
import { materialAt } from '../sim/housePlan';
import { ruinOf } from '../sim/ruins';
import type { World } from '../sim/world';
import { hash, type MeshBuilder, paint, type Rgb, Surface, type V3 } from './meshBuilder';
import { PLINTH, type Seg, spot, TIMBER, tint } from './houseParts';
import { surfaceFor } from './surfaces';

/**
 * Ruina je model celého domu bez střechy, uříznutý ve výšce, kam po zkáze sahají zdi. Zůstanou jí tak okna, dveře, zdivo i půdorys
 * domu, kterým bývala. Tady se zdi uříznou, očadí a dostanou rub, korunu a suť uvnitř.
 */
const SOOT = new THREE.Color('#2e2724');
/** Jak hustě se láme koruna zdi. */
const STEP = 0.17;
const THICK = 0.075;
const ROOFS: ReadonlySet<number> = new Set([Surface.Roof, Surface.Thatch, Surface.Shingle]);

const ghosts = new WeakMap<World, { key: string; ghost: World }>();
/** Tentýž svět, kde místo ruin stojí celé domy. Skutečný svět se nemění. */
export function standingWorld(w: World): World {
  const key = `${w.rev.structures},${w.rev.terrain},${w.rev.roads},${w.rev.clutter}`;
  const old = ghosts.get(w);
  if (old?.key === key) return old.ghost;
  const structures = w.structures.map((s) => (s?.type === 'house' && s.ruined ? { ...s, ruined: false, house: { ...s.house!, vines: undefined } } : s));
  const ghost = Object.create(w, { structures: { value: structures } }) as World;
  setYards(ghost, courtyards(w), innerYards(w), yardList(w));
  setGround(ghost, townGround(w));
  ghosts.set(w, { key, ghost });
  return ghost;
}

type Poly = V3[];
/** Rozřízne mnohoúhelník rovinami po STEP podél osy. */
function slice(poly: Poly, axis: 0 | 2, out: Poly[]): void {
  const lo = Math.floor(Math.min(...poly.map((p) => p[axis])) / STEP + 1e-4);
  const hi = Math.ceil(Math.max(...poly.map((p) => p[axis])) / STEP - 1e-4);
  if (hi - lo <= 1) { out.push(poly); return; }
  for (let i = lo; i < hi; i++) {
    const part = keep(keep(poly, (p) => p[axis] - i * STEP), (p) => (i + 1) * STEP - p[axis]);
    if (part.length > 2) out.push(part);
  }
}
/** Část mnohoúhelníku, kde je f nezáporná. */
function keep(poly: Poly, f: (p: V3) => number): Poly {
  const d = poly.map(f);
  if (d.every((v) => v >= -1e-7)) return poly;
  const out: Poly = [];
  poly.forEach((p, i) => {
    const j = (i + 1) % poly.length;
    const [a, b, q] = [d[i]!, d[j]!, poly[j]!];
    if (a >= 0) out.push(p);
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); }
  });
  return out;
}

/** Trosky domu. whole je celý dům bez střechy a walls jeho zdi po podlažích, obojí ze standingWorld. */
export function ruinModel(m: MeshBuilder, w: World, tiles: [number, number][], whole: MeshBuilder, walls: Seg[][]): void {
  const first = w.structureAt(...tiles[0]!)!;
  const level = ruinOf(first.house);
  const rule = houseStyle(w, first);
  const h = rule.floorHeight;
  const base = unitBase(w, ...tiles[0]!);
  const seed = seedOf(first.house!);
  const floors = new Map(tiles.map(([x, y]) => [w.tile(x, y), w.structureAt(x, y)!.house!.floors.length]));
  m.mark(`ruina_${level}`);

  const smooth = (x: number, z: number, step: number, salt: number): number => {
    const [i, j] = [Math.floor(x / step), Math.floor(z / step)];
    const [u, v] = [x / step - i, z / step - j];
    const at = (a: number, b: number): number => hash(i + a, j + b, seed, salt);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  /** Kam nad podlahu sahá zeď domu o n podlažích. */
  const height = (n: number, x: number, z: number): number => {
    const [wide, fine] = [smooth(x, z, 0.68, 1), smooth(x, z, STEP, 2)];
    if (level === 3) return 0.05 + 0.15 * fine;
    const full = n * h - 0.015;
    if (level === 1) return full - 0.06 * fine - h * 1.1 * Math.max(0, wide - 0.62);
    return Math.max(0.12, Math.min(full - 0.1, h * n * (0.12 + 0.95 * wide * wide + 0.24 * fine)));
  };
  /** Podlaží čtverce domu, nad kterým bod leží; co přečnívá, patří k nejbližšímu. */
  const under = (x: number, z: number): [number, number] => {
    if (floors.has(w.tile(Math.floor(x), Math.floor(z)))) return [Math.floor(x), Math.floor(z)];
    let [best, far] = [tiles[0]!, Infinity];
    for (const t of tiles) { const d = Math.max(Math.abs(x - t[0] - 0.5), Math.abs(z - t[1] - 0.5)); if (d < far - 1e-9) [best, far] = [t, d]; }
    return best;
  };
  const wooden = (x: number, y: number, k: number): boolean => ['wood', 'frame'].includes(materialAt(w, x, y, Math.min(k, w.structureAt(x, y)!.house!.floors.length - 1)).style);
  /** Barva ohořelé zdi; nejčernější je u koruny. */
  const soot = (c: Rgb, x: number, y: number, at: number, top: number): Rgb => {
    const near = Math.max(0, 1 - (top - at) / (h * 0.8));
    const k = Math.min(0.85, (wooden(x, y, Math.max(0, Math.floor((at - 0.01) / h))) ? 0.5 : level === 1 ? 0.2 : 0.12) + (level === 1 ? 0.42 : 0.25) * near);
    return [c[0] + (SOOT.r - c[0]) * k, c[1] + (SOOT.g - c[1]) * k, c[2] + (SOOT.b - c[2]) * k];
  };

  const most = base + Math.max(...floors.values()) * h;
  whole.each((a, b, c, color, surface) => {
    const low = Math.min(a[1], b[1], c[1]);
    if (ROOFS.has(surface) || low >= most) return;
    const parts: Poly[] = [];
    const strips: Poly[] = [];
    slice([a, b, c], 0, strips);
    for (const s of strips) slice(s, 2, parts);
    for (const poly of parts) {
      const mid = [0, 1, 2].map((i) => poly.reduce((n, p) => n + p[i]!, 0) / poly.length) as V3;
      const [x, y] = under(mid[0], mid[2]);
      const n = floors.get(w.tile(x, y))!;
      const left = keep(poly, (p) => base + height(n, p[0], p[2]) - p[1]);
      const shade = soot(color, x, y, mid[1] - base, height(n, mid[0], mid[2]));
      for (let i = 1; i + 1 < left.length; i++) m.put(left[0]!, left[i]!, left[i + 1]!, shade, surface);
    }
  });

  // Rub zdí a jejich koruna.
  const thick = level === 3 ? THICK * 1.3 : THICK;
  walls.forEach((list, k) => {
    for (const s of list) {
      if (s.cut) continue;
      const n = floors.get(w.tile(s.x, s.y));
      if (n === undefined || n <= k) continue;
      const mat = materialAt(w, s.x, s.y, k);
      const own = paint(new THREE.Color(mat.color), surfaceFor(mat.style));
      const count = Math.max(1, Math.round(s.len / STEP));
      const [y0, y1] = [k * h, (k + 1) * h];
      for (let i = 0; i < count; i++) {
        const [u0, u1] = [(i * s.len) / count, ((i + 1) * s.len) / count];
        const [p0, p1] = [spot(s, u0, 0), spot(s, u1, 0)];
        const [t0, t1] = [height(n, p0[0], p0[2]), height(n, p1[0], p1[2])];
        const top = Math.max(t0, t1);
        if (top <= y0) continue;
        const [c0, c1] = [Math.min(y1, Math.max(y0, t0)), Math.min(y1, Math.max(y0, t1))];
        const [r, g, b] = soot([own.r, own.g, own.b], s.x, s.y, (y0 + Math.min(y1, top)) / 2, top);
        const color = paint(new THREE.Color(r, g, b), surfaceFor(mat.style));
        m.quad(spot(s, u1, base + y0, -thick), spot(s, u0, base + y0, -thick), spot(s, u0, base + c0, -thick), spot(s, u1, base + c1, -thick), tint(color, 0.78));
        if (s.party) m.quad(spot(s, u0, base + y0), spot(s, u1, base + y0), spot(s, u1, base + c1), spot(s, u0, base + c0), color);
        if (t0 <= y1 || t1 <= y1) m.quad(spot(s, u0, base + c0), spot(s, u1, base + c1), spot(s, u1, base + c1, -thick), spot(s, u0, base + c0, -thick), tint(color, 0.85));
      }
    }
  });

  // Podlaha, suť a ohořelé trámy.
  const ash = tint(new THREE.Color('#6a5b4c'), 0.8);
  const inset = rule.inset;
  const own = (x: number, y: number): boolean => w.isLand(x, y) && floors.has(w.tile(x, y));
  for (const [x, y] of tiles) {
    const [x0, x1, z0, z1] = [x + (own(x - 1, y) ? 0 : inset), x + 1 - (own(x + 1, y) ? 0 : inset), y + (own(x, y - 1) ? 0 : inset), y + 1 - (own(x, y + 1) ? 0 : inset)];
    m.box((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, base, base + 0.03, ash);
    const mat = materialAt(w, x, y, 0);
    const stone = tint(new THREE.Color(mat.style === 'wood' ? '#4a3d33' : mat.color).lerp(PLINTH, 0.35), 0.85);
    const n = floors.get(w.tile(x, y))!;
    const heaps = level === 2 ? 7 : level === 3 ? 4 : 3;
    for (let i = 0; i < heaps; i++) {
      const r = 0.05 + 0.07 * hash(x, y, i, 3) * (level === 2 ? 1.4 : 1);
      m.blob(x + 0.22 + 0.56 * hash(x, y, i, 1), base + 0.04, y + 0.22 + 0.56 * hash(x, y, i, 2), r, r * 0.7, r * 0.9, 0.3, i, i % 3 ? stone : PLINTH, 0);
    }
    for (let i = 0; i < 3; i++) {
      const f = hash(x, y, i, 5) * 6.28;
      const [px, pz] = [x + 0.35 + 0.15 * i, y + 0.35 + 0.3 * hash(x, y, i, 6)];
      const up = level === 3 ? 0.06 : 0.12 + 0.3 * hash(x, y, i, 7);
      m.branch([px - Math.cos(f) * 0.18, base + 0.05, pz - Math.sin(f) * 0.18], [px + Math.cos(f) * 0.16, base + 0.05 + up, pz + Math.sin(f) * 0.16], 0.02, 0.017, tint(TIMBER, 0.6));
    }
    // Z krovu zůstalo pár trámů položených přes zdi.
    if (level === 1) {
      const top = base + n * h - 0.05;
      for (let i = 0; i < 3; i++) {
        const at = y + 0.22 + i * 0.28;
        const r = hash(x, y, i, 8);
        if (r < 0.25) continue;
        const fallen = r < 0.55;
        m.branch([x0 + 0.03, top, at], [fallen ? x + 0.55 : x1 - 0.03, fallen ? Math.max(base + 0.05, top - h * 0.9) : top - 0.02, at + 0.05 * (r - 0.5)], 0.022, 0.02, tint(TIMBER, 0.55));
      }
    }
  }
}
