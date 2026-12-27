import * as THREE from 'three';
import type { V3 } from './meshBuilder';
import { detailCount, detailScale, DRY, GOLDEN, ornament, type Plant } from './plantParts';

/** Palma: prohnutý kmen (nebo trs kmenů) a na vrcholu růžice zpeřených či vějířových listů. */
export function palm(p: Plant): void {
  const { m, rule, size, h, rnd, bark, leaf, detail, lod } = p;
  const { crown } = rule;
  const stems = crown.stems ?? 1;
  const color = leaf ?? ((): THREE.Color => DRY);
  // Suché listy visí podél kmene.
  const droop = leaf ? crown.droop ?? 0.3 : 1;
  for (let n = 0; n < stems; n++) {
    const a = rnd(3) * 6 + n * GOLDEN;
    const tall = h * crown.trunk * (n === 0 ? 1 : 0.55 + 0.35 * rnd(10 + n));
    const bend = h * (crown.lean ?? 0) * (0.5 + 0.7 * rnd(20 + n));
    const r = (0.022 + size * 0.0085) * (stems > 1 ? 0.8 : 1);
    const side: V3 = [-Math.sin(a), 0, Math.cos(a)];
    const steps = [6, 4, 2, 1][lod]!;
    const pts: V3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const f = k / steps;
      const out = bend * f * f + (n > 0 ? h * 0.05 : 0);
      pts.push([Math.cos(a) * out, -0.12 + (tall + 0.12) * f, Math.sin(a) * out]);
      radii.push(r * (k === 0 ? 1.5 : 1.05 - 0.4 * f));
    }
    m.tube(pts, radii, [6, 5, 4, 3][lod]!, side, (ring) => bark.clone().multiplyScalar(ring % 2 ? 0.86 : 1.04));
    const top = pts[steps]!;

    const full = crown.fronds ?? 12;
    const count = Math.max(4, Math.round((n === 0 ? full : full * 0.75) * [0.7, 0.8, 0.9, 1][size]! * [1, 0.85, 0.65, 0.5][lod]!));
    const length = h * crown.width * (n === 0 ? 1 : 0.8);
    for (let i = 0; i < count; i++) {
      const b = i * GOLDEN + rnd(40 + n);
      // Mladé listy uprostřed stojí, starší se sklánějí.
      const age = (i + 0.5) / count;
      const rise = 1.15 - 1.25 * age;
      const l = length * (0.85 + 0.25 * rnd(60 + i + n * 40)) * (0.8 + 0.2 * age);
      const c = color(i).clone().multiplyScalar(0.8 + 0.3 * rnd(120 + i + n * 40));
      const at = (f: number): V3 => {
        const s = l * f;
        const drop = droop * l * f * f * (0.7 + 1.1 * age);
        return [top[0] + Math.cos(b) * s * Math.cos(rise * 0.8), top[1] + s * Math.sin(rise) * 0.75 - drop, top[2] + Math.sin(b) * s * Math.cos(rise * 0.8)];
      };
      if (crown.fan) fan(p, at, b, l, c); else feather(p, at, b, l, c);
    }
    if (detail) {
      const fruits = Math.ceil(detailCount(detail, size, lod) / stems);
      for (let i = 0; i < fruits; i++) {
        const b = i * GOLDEN + n;
        const s = r * (1.5 + 1.6 * rnd(200 + i));
        ornament(p, detail, [top[0] + Math.cos(b) * s, top[1] - r * (0.4 + 1.6 * rnd(230 + i)), top[2] + Math.sin(b) * s], detailScale(size, lod));
      }
    }
  }
}

const both = (p: Plant, a: V3, b: V3, c: V3, color: THREE.Color): void => { p.m.tri(a, b, c, color); p.m.tri(b, a, c, color); };

/** Zpeřený list: lístky po obou stranách prohnutého řapíku, svěšené dolů. */
function feather(p: Plant, at: (f: number) => V3, b: number, l: number, color: THREE.Color): void {
  const n = [7, 5, 3, 2][p.lod]!;
  const [sx, sz] = [-Math.sin(b), Math.cos(b)];
  const dark = color.clone().multiplyScalar(0.84);
  for (let k = 0; k < n; k++) {
    const a = at((k + 0.25) / (n + 0.25));
    const c = at((k + 1.25) / (n + 0.25));
    const f = (k + 0.5) / n;
    const wide = l * 0.26 * Math.sin(Math.PI * (0.18 + 0.74 * f)) * (p.lod > 1 ? 1.15 : 1);
    for (const side of [-1, 1]) {
      const tip: V3 = [c[0] + sx * side * wide, c[1] - wide * 0.5, c[2] + sz * side * wide];
      both(p, a, c, tip, side < 0 ? color : dark);
    }
  }
}

/** Vějířový list: holý řapík a na konci kruh paprsků. */
function fan(p: Plant, at: (f: number) => V3, b: number, l: number, color: THREE.Color): void {
  const mid = at(0.5);
  p.m.branch(at(0), mid, l * 0.022, l * 0.016, color.clone().multiplyScalar(0.8), p.lod === 0 ? 3 : 2);
  const n = [7, 5, 4, 2][p.lod]!;
  const end = at(1);
  const [fx, fy, fz] = [(end[0] - mid[0]), (end[1] - mid[1]), (end[2] - mid[2])];
  const [sx, sz] = [-Math.sin(b), Math.cos(b)];
  const r = l * 0.5;
  const ray = (f: number, k: number): V3 => {
    const a = (f - 0.5) * 3.5;
    const s = Math.sin(a) * r * k;
    const e = Math.cos(a) * k;
    return [mid[0] + fx * e + sx * s, mid[1] + fy * e - Math.abs(s) * 0.18, mid[2] + fz * e + sz * s];
  };
  for (let i = 0; i < n; i++) both(p, ray(i / n, 0.62), ray((i + 1) / n, 0.62), ray((i + 0.5) / n, 1.08), color);
  for (let i = 0; i < n; i++) both(p, mid, ray(i / n, 0.62), ray((i + 1) / n, 0.62), color.clone().multiplyScalar(0.88));
}

export function cactus(p: Plant): void {
  const spots: V3[] = [];
  const { body } = p.rule.crown;
  if (body === 'pads') pads(p, spots);
  else if (body === 'barrel') barrels(p, spots);
  else columns(p, spots);
  const { detail, size, lod, rnd } = p;
  if (!detail || spots.length === 0) return;
  const n = detailCount(detail, size, lod);
  for (let i = 0; i < n; i++) ornament(p, detail, spots[Math.floor(rnd(700 + i) * spots.length)]!, detailScale(size, lod));
}

/** Hřbet žebra je světlejší než rýha mezi nimi. */
function skin({ leaf, rnd }: Plant, k: number): (ring: number, i: number) => THREE.Color {
  const base = (leaf ? leaf(k) : DRY).clone().multiplyScalar(0.92 + 0.16 * rnd(300 + k));
  const ridge = base.clone().multiplyScalar(1.12);
  return (_ring, i) => (i % 2 ? base : ridge);
}

/** Zaoblený konec: dva užší prstence a špička. */
function cap(pts: V3[], radii: number[], r: number, lod: number): void {
  const [x, y, z] = pts[pts.length - 1]!;
  if (lod < 2) { pts.push([x, y + r * 0.6, z]); radii.push(r * 0.72); }
  pts.push([x, y + r, z]);
  radii.push(0);
}

/** Sloupy: saguaro s rameny, varhanovec jako trs sloupů. */
function columns(p: Plant, spots: V3[]): void {
  const { m, rule, size, h, rnd, lod, leaf } = p;
  const { crown } = rule;
  const ribs = lod === 0 ? crown.ribs ?? 7 : lod === 1 ? Math.max(4, Math.round((crown.ribs ?? 7) * 0.6)) : 0;
  const sides = lod === 2 ? 5 : 4;
  const stems = Math.max(1, Math.round((crown.stems ?? 1) * [0.4, 0.6, 0.8, 1][size]! * (lod === 3 ? 0.7 : 1)));
  const r = h * crown.width * (leaf ? 1 : 0.8);
  for (let n = 0; n < stems; n++) {
    const a = n * GOLDEN + rnd(5);
    const l = n === 0 ? 0 : r * 2.1 * Math.sqrt(n);
    const tall = h * (n === 0 ? 1 : 0.55 + 0.35 * rnd(30 + n)) - r;
    const [x, z] = [Math.cos(a) * l, Math.sin(a) * l];
    const lean = stems > 1 ? l * 0.35 : 0;
    const pts: V3[] = [[x, -0.12, z], [x + Math.cos(a) * lean * 0.5, tall * 0.5, z + Math.sin(a) * lean * 0.5], [x + Math.cos(a) * lean, tall, z + Math.sin(a) * lean]];
    const radii = [r * 0.85, r * 1.05, r * 0.95];
    cap(pts, radii, r, lod);
    m.tube(pts, radii, sides, [-Math.sin(a), 0, Math.cos(a)], skin(p, n), ribs);
    const top = pts[pts.length - 1]!;
    spots.push(top, [top[0] + r * 0.6, top[1] - r * 0.3, top[2]], [top[0] - r * 0.5, top[1] - r * 0.3, top[2] + r * 0.4]);
  }
  const arms = Math.round((crown.arms ?? 0) * [0, 0.5, 0.8, 1][size]!);
  for (let i = 0; i < arms; i++) {
    const a = i * GOLDEN + rnd(50) * 6;
    const y = h * (0.34 + 0.22 * rnd(60 + i));
    const q = r * 0.68;
    const out = r * (2.2 + 0.9 * rnd(70 + i));
    const top = Math.min(h * 0.92, y + h * (0.2 + 0.26 * rnd(80 + i)));
    const at = (l: number, v: number): V3 => [Math.cos(a) * l, v, Math.sin(a) * l];
    const pts = lod < 2 ? [at(0, y), at(out * 0.7, y + q * 0.1), at(out, y + q * 0.9), at(out, top)] : [at(0, y), at(out, y + q * 0.5), at(out, top)];
    const radii = pts.map(() => q);
    cap(pts, radii, q, lod);
    m.tube(pts, radii, sides, [-Math.sin(a), 0, Math.cos(a)], skin(p, 20 + i), ribs);
    spots.push(pts[pts.length - 1]!, at(out + q * 0.5, top + q * 0.6));
  }
}

/** Kulaté kaktusy: jeden velký sud, nebo trs malých. */
function barrels(p: Plant, spots: V3[]): void {
  const { m, rule, size, h, rnd, lod, bark, leaf } = p;
  const { crown } = rule;
  const stems = Math.max(1, Math.round((crown.stems ?? 1) * [0.5, 0.65, 0.85, 1][size]!));
  for (let n = 0; n < stems; n++) {
    const a = n * GOLDEN + rnd(5);
    const s = n === 0 ? 1 : 0.55 + 0.3 * rnd(30 + n);
    const [r, tall] = [h * crown.width * s, h * s * (leaf ? 1 : 0.7)];
    const l = n === 0 ? 0 : h * crown.width * 1.5 * Math.sqrt(n * 0.8);
    const [x, z] = [Math.cos(a) * l, Math.sin(a) * l];
    const rows = [6, 4, 3, 2][lod]!;
    const pts: V3[] = [];
    const radii: number[] = [];
    for (let k = 0; k <= rows; k++) {
      const f = k / rows;
      pts.push([x, -tall * 0.08 + tall * 1.08 * f, z]);
      radii.push(k === rows ? 0 : r * Math.sqrt(Math.max(0.05, 1 - (1.75 * f - 0.75) ** 2)));
    }
    const ribs = lod === 0 ? crown.ribs ?? 10 : lod === 1 ? Math.max(4, Math.round((crown.ribs ?? 10) * 0.6)) : 0;
    const paint = skin(p, n);
    // Trny na hřbetech žeber a chomáč na temeni.
    const spine = leaf ? bark : DRY;
    m.tube(pts, radii, lod === 2 ? 6 : 5, [0, 0, 1], (ring, i) => paint(ring, i).clone().lerp(spine, ring >= rows - 1 ? 0.6 : ribs > 0 && i % 2 === 0 ? 0.28 : 0.12), ribs);
    for (let k = 0; k < 5; k++) {
      const b = (k / 5) * Math.PI * 2 + n;
      spots.push([x + Math.cos(b) * r * 0.32, tall * 0.95, z + Math.sin(b) * r * 0.32]);
    }
  }
}

/** Opuncie: ploché články vyrůstají jeden z druhého. */
function pads(p: Plant, spots: V3[]): void {
  const { m, rule, size, h, rnd, lod, leaf } = p;
  const n = [9, 7, 5, 4][lod]!;
  const depth = [1, 2, 2, 3][size]! - (lod === 3 && size === 3 ? 1 : 0);
  let id = 0;
  /** Článek stojí v bodě foot, up je směr růstu, turn natočení plochy. */
  const pad = (foot: V3, up: THREE.Vector3, turn: number, l: number, level: number): void => {
    const k = id++;
    const face = new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn));
    const wide = face.clone().cross(up).normalize();
    face.copy(up).cross(wide).normalize();
    const half = l * 0.5;
    const mid = new THREE.Vector3(...foot).addScaledVector(up, half * 0.94);
    const at = (a: number, s = 1): V3 => {
      // Nahoře širší než dole, jako vejce.
      const e = Math.sin(a) * half * s;
      const w = Math.cos(a) * half * (lod === 3 ? 0.86 : 0.74) * s * (1 + 0.18 * Math.sin(a));
      return [mid.x + up.x * e + wide.x * w, mid.y + up.y * e + wide.y * w, mid.z + up.z * e + wide.z * w];
    };
    const color = (leaf ? leaf(k) : DRY).clone().multiplyScalar(0.86 + 0.26 * rnd(400 + k));
    const off = half * 0.2;
    const front: V3 = [mid.x + face.x * off, mid.y + face.y * off, mid.z + face.z * off];
    const back: V3 = [mid.x - face.x * off, mid.y - face.y * off, mid.z - face.z * off];
    for (let i = 0; i < n; i++) {
      // Jeden roh je vždy nahoře, aby i hrubší článek zůstal stejně vysoký.
      const a = at((i / n + 0.25) * Math.PI * 2);
      const b = at(((i + 1) / n + 0.25) * Math.PI * 2);
      m.tri(b, a, front, color);
      m.tri(a, b, back, color.clone().multiplyScalar(0.94));
    }
    for (const a of [0.9, 1.57, 2.25]) spots.push(at(a));
    if (level <= 0) return;
    const kids = level > 1 || rnd(440 + k) < 0.7 ? 2 : 1;
    for (let i = 0; i < kids; i++) {
      const a = kids === 1 ? 1.57 : i ? 2.25 : 0.95;
      const dir = up.clone().addScaledVector(wide, Math.cos(a) * (0.9 + 0.4 * rnd(460 + k * 3 + i))).addScaledVector(face, (rnd(480 + k * 3 + i) - 0.5) * 0.7).normalize();
      if (dir.y < 0.25) dir.setY(0.25).normalize();
      pad(at(a, 0.94), dir, turn + (rnd(520 + k * 3 + i) - 0.5) * 1.2, l * (0.74 + 0.16 * rnd(540 + k * 3 + i)), level - 1);
    }
  };
  const stems = Math.max(1, Math.round((rule.crown.stems ?? 1) * [0.4, 0.5, 0.8, 1][size]!));
  const l = h / (0.95 * [1, 1.8, 2.4, 2.4, 2.9][Math.min(4, depth + 1)]!);
  for (let i = 0; i < stems; i++) {
    const a = i * GOLDEN + rnd(5) * 6;
    const out = i === 0 ? 0 : h * rule.crown.width * 0.8;
    const lean = i === 0 ? 0.08 : 0.4;
    pad([Math.cos(a) * out, -0.02, Math.sin(a) * out], new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(), a + 1.3 + rnd(560 + i), l * (i === 0 ? 1 : 0.8), Math.max(0, depth - (i === 0 ? 0 : 1)));
  }
}
