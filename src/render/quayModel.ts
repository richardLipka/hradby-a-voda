import * as THREE from 'three';
import { landAt } from '../sim/clutter';
import { SIDES } from '../sim/houses';
import { bevelDrop, bevelHeight, bevelOut, isQuay, quayDrop } from '../sim/quays';
import { isWooden, roadAt } from '../sim/roads';
import { CUT_SIZE } from '../sim/stairs';
import type { World } from '../sim/world';
import { baseOf } from '../sim/edges';
import { WOOD } from './clutterParts';
import { STONE, TIMBER, tint } from './houseParts';
import { hash, MeshBuilder, type V3 } from './meshBuilder';

/** Kamenné zdi nábřeží: řádky kvádrů kolmo dolů až na dno a nahoře obrubní kameny. */
const COURSE = 0.17;
const SAND = new THREE.Color('#cdb184');
/** Od jakého schodu má hrana obrubu; menší se přejde. */
const EDGE = 0.2;
const PLANK_H = 0.115;
const CORNER = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;

/** Rovná zeď od hrany dolů: střed hrany, směr ven a délka. id odlišuje kameny sousedních zdí. */
interface Wall { x: number; z: number; out: readonly [number, number]; len: number; h: number; drop: number; color: THREE.Color; id: number; d: number; coping: boolean; wood: boolean; piles?: number }

function wall(m: MeshBuilder, { x, z, out: [nx, nz], len, h, drop, color, id, d, coping, wood, piles = len > 1.2 ? 4 : 3 }: Wall): void {
  // Podél hrany běží u od 0 do 1, off je vzdálenost ven.
  const at = (u: number, off: number, y: number): V3 => [x + nx * off + nz * (u - 0.5) * len, y, z + nz * off - nx * (u - 0.5) * len];
  const face = (u0: number, u1: number, z0: number, z1: number, off: number, c: THREE.Color): void => m.quad(at(u0, off, z0), at(u1, off, z0), at(u1, off, z1), at(u0, off, z1), c);
  const low = h - drop - 0.06;
  if (wood) {
    // Roubená stěna: vodorovné fošny, před nimi zaražené kůly a nahoře tesaný trám.
    face(0, 1, low, h, 0, tint(TIMBER, 0.6));
    for (let row = Math.floor(low / PLANK_H); row * PLANK_H < h; row++) {
      const [z0, z1] = [Math.max(low, row * PLANK_H + 0.006), Math.min(h, (row + 1) * PLANK_H - 0.006)];
      if (z1 - z0 > 0.02) face(0, 1, z0, z1, 0.012, tint(WOOD, (0.62 + 0.2 * hash(row, 3)) * (0.8 + 0.2 * Math.min(1, (z0 - low) / 0.6))));
    }
    for (let i = 0; i < piles; i++) {
      const [px, , pz] = at((i + 0.5) / piles + (hash(id, d, i) - 0.5) * 0.04, 0.04, 0);
      const c = tint(TIMBER, 0.95 + 0.25 * hash(id, i, d + 9));
      m.prism(px, pz, 7, 0.044, 0.04, low - 0.1, coping ? h - 0.04 : h - 0.01, (k) => tint(c, k % 2 ? 1.06 : 0.94), hash(id, i));
    }
    if (coping) beam(m, at, h, (i) => tint(WOOD, 0.72 + 0.14 * hash(id, d, i)), 1, -0.07, 0.095, 0.075);
    return;
  }
  const n = len > 1.2 ? 4 : 3;
  face(0, 1, low, h, 0, tint(color, 0.52));
  // Spáry běží v jedné výšce po celém městě, aby na sebe čtverce navazovaly.
  for (let row = Math.floor(low / COURSE); row * COURSE < h; row++) {
    const [z0, z1] = [Math.max(low, row * COURSE), Math.min(h, (row + 1) * COURSE)];
    if (z1 - z0 < 0.02) continue;
    const shift = row % 2 === 0 ? 0 : 1 / (2 * n);
    for (let i = 0; i <= n; i++) {
      const [u0, u1] = [Math.max(0, i / n - shift), Math.min(1, (i + 1) / n - shift)];
      if (u1 - u0 < 0.03) continue;
      // Kámen přes hranici čtverců má spáru jen na svém konci.
      const [a, b] = [u0 === 0 && shift > 0 ? 0 : u0 + 0.008, u1 === 1 && shift > 0 ? 1 : u1 - 0.008];
      const end = shift > 0 && (u0 === 0 || u1 === 1) ? at(u0 === 0 ? 0 : 1, 0, 0) : null;
      face(a, b, z0 + 0.008, z1 - 0.008, 0.008, tint(color, (0.8 + 0.2 * hash(row, end ? Math.round(end[0] * 131 + end[2]) : i, end ? 0 : id, end ? 0 : d)) * (0.86 + 0.14 * Math.min(1, (z0 - low) / 0.6))));
    }
  }
  if (coping) beam(m, at, h, (i) => tint(color, 1.02 + 0.12 * hash(id, d, i)), len > 1.2 ? 3 : 2, -0.125, 0.035, 0.07);
}
/** Obruba po celé délce hrany z několika kusů. */
function beam(m: MeshBuilder, at: (u: number, off: number, y: number) => V3, h: number, color: (i: number) => THREE.Color, stones: number, back: number, front: number, depth: number): void {
  const [foot, top] = [h - depth, h + 0.03];
  for (let i = 0; i < stones; i++) {
    const [a, b] = [i / stones + 0.004, (i + 1) / stones - 0.004];
    const c = color(i);
    m.quad(at(a, front, foot), at(b, front, foot), at(b, front, top), at(a, front, top), c);
    m.quad(at(a, front, top), at(b, front, top), at(b, back, top), at(a, back, top), c);
    m.quad(at(b, back, foot), at(a, back, foot), at(a, back, top), at(b, back, top), c);
    m.quad(at(b, front, foot), at(b, back, foot), at(b, back, top), at(b, front, top), c);
    m.quad(at(a, back, foot), at(a, front, foot), at(a, front, top), at(a, back, top), c);
    m.quad(at(a, back, foot), at(b, back, foot), at(b, front, foot), at(a, front, foot), c);
  }
}

/** own = jen některé čtverce. */
export function quayModel(w: World, own?: ReadonlySet<number>): MeshBuilder {
  const m = new MeshBuilder();
  const colorAt = (x: number, y: number): THREE.Color => (landAt(w, x, y) === 'poust' ? SAND : STONE);
  w.quays.forEach((_, t) => {
    if (own && !own.has(t)) return;
    const [x, y] = [t % w.w, Math.floor(t / w.w)];
    const bevel = w.bevels[t]!;
    if (bevel) {
      const h = bevelHeight(w, x, y);
      const drop = bevelDrop(w, x, y);
      const at = (c: number): V3 => { const [i, j] = CORNER[c % 4]!; return [x + i, h, y + j]; };
      const color = colorAt(x, y);
      m.tri(at(bevel - 1), at(bevel + 2), at(bevel), tint(baseOf(w, x, y) === 'wood' ? WOOD : color, 0.8));
      if (drop >= 0.01) wall(m, { x: x + 0.5, z: y + 0.5, out: bevelOut(bevel), len: Math.SQRT2, h, drop, color, id: t, d: 4, coping: drop >= EDGE, wood: baseOf(w, x, y) === 'wood' });
      return;
    }
    if (!isQuay(w, x, y)) return;
    const drops = SIDES.map((_s, d) => quayDrop(w, x, y, d));
    if (drops.every((v) => v < 0.01)) return;
    const color = colorAt(x, y);
    drops.forEach((drop, d) => {
      if (drop < 0.01) return;
      const [dx, dy] = SIDES[d]!;
      const taken = (i: number, j: number): boolean => w.isLand(i, j) && (w.viaductAt(i, j) !== null || w.structureAt(i, j) !== null);
      const stair = w.stairs.get(t);
      if (stair?.d === d) {
        // Pod schody pokračuje zeď až na dno, vedle zářezu zůstávají její kraje.
        const { half } = CUT_SIZE[stair.cut];
        const own = { out: [dx, dy] as const, color, id: t, d, wood: isWooden(roadAt(w, x, y)) };
        const h = w.corners(x, y)[0];
        const at = (u: number): { x: number; z: number } => ({ x: x + 0.5 + dx / 2 - dy * u, z: y + 0.5 + dy / 2 + dx * u });
        if (drop - (h - stair.foot) > 0.01) wall(m, { ...own, ...at(0), len: half * 2, h: stair.foot, drop: drop - (h - stair.foot), coping: false });
        if (half < 0.5) for (const s of [-1, 1]) wall(m, { ...own, ...at((s * (half + 0.5)) / 2), len: 0.5 - half, h, drop, coping: true, piles: 1 });
        return;
      }
      wall(m, { x: x + 0.5 + dx / 2, z: y + 0.5 + dy / 2, out: [dx, dy], len: 1, h: w.corners(x, y)[0], drop, color, id: t, d, coping: drop >= EDGE && !taken(x, y) && !taken(x + dx, y + dy), wood: isWooden(roadAt(w, x, y)) });
    });
  });
  return m;
}
