import * as THREE from 'three';
import { LEVEL_H, SUB } from '../sim/constants';
import { frontage, isPaved, isWooden, roadAt, roadFills, roadLinks } from '../sim/roads';
import { mosaicPeriod } from '../sim/mosaic';
import { SIDES } from '../sim/houses';
import { bevelHeight, isQuay } from '../sim/quays';
import { isTower } from '../sim/walls';
import { ROAD_LOOKS, type RoadRule } from '../sim/rules';
import { cutRect } from '../sim/stairs';
import type { World } from '../sim/world';
import type { V3 } from './meshBuilder';

/**
 * Cesty leží těsně nad terénem jako tenká vrstva ze stejných dílků, jaké má terén. Tvar i vzor kreslí shader:
 * z ramen čtverce spočítá vzdálenost od osy cesty, takže jsou okraje i zatáčky hladké a trojúhelníků je málo.
 */

/** O kolik leží povrch cesty nad zemí. */
export const ROAD_LIFT = 0.012;

/** Dílky terénu jednoho čtverce: rovinný je jeden, zkroucený se dělí jako voda, uříznutý zdí po půlkách buněk. */
export function tileCells(world: World, x: number, y: number, emit: (a: V3, b: V3, d: V3, e: V3, i: number, j: number) => void, least = 1): boolean {
  const stair = world.stairs.get(world.tile(x, y));
  if (stair) {
    // Kolem výřezu se schody zbývá z dlažby nejvýš po jednom pruhu z každé strany.
    if (stair.cut === 'gap') return false;
    const h = world.bareGround(x + 0.5, y + 0.5);
    const [x0, y0, x1, y1] = cutRect(stair);
    for (const [a, b, c, d] of [[0, 0, 1, y0], [0, y1, 1, 1], [0, y0, x0, y1], [x1, y0, 1, y1]] as const) if (c - a > 1e-6 && d - b > 1e-6) emit([x + a, h, y + b], [x + c, h, y + b], [x + c, h, y + d], [x + a, h, y + d], 0, 0);
    return false;
  }
  const k = world.corners(x, y);
  const cut = world.isCut(x, y) && Math.max(...k) > Math.min(...k);
  const n = cut ? SUB * 2 : Math.abs(k[0] + k[2] - k[1] - k[3]) < 1e-9 ? least : SUB;
  const s = 1 / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x0 = x + i * s; const x1 = x0 + s; const z0 = y + j * s; const z1 = z0 + s;
      const h = (px: number, pz: number): number => {
        const fx = px - x; const fy = pz - y;
        if (cut && world.isSlanted(x, y)) return world.groundBeside(x, y, fx, fy, (i + 0.5) * s, (j + 0.5) * s);
        if (cut) return world.groundPart(x, y, fx, fy, i >= SUB, j >= SUB);
        return (k[0] * (1 - fx) + k[1] * fx) * (1 - fy) + (k[3] * (1 - fx) + k[2] * fx) * fy;
      };
      emit([x0, h(x0, z0), z0], [x1, h(x1, z0), z0], [x1, h(x1, z1), z1], [x0, h(x0, z1), z1], i, j);
    }
  }
  return cut;
}

/** Dlažba dojde až ke zdi domu: okraj čtverce s domem převezme dlažbu z té strany, na které leží. */
function pavedBeside(world: World, x: number, y: number, fx: number, fy: number): { r: RoadRule; t: number; arms: number } | null {
  const sides: [number, number][] = [[Math.sign(fx), 0], [0, Math.sign(fy)]];
  if (Math.abs(fy) > Math.abs(fx) + 1e-6) sides.reverse();
  const corner = Math.abs(Math.abs(fx) - Math.abs(fy)) < 1e-6;
  for (const [dx, dy] of corner ? [...sides, [Math.sign(fx), Math.sign(fy)] as const] : sides.slice(0, 1)) {
    if (dx === 0 && dy === 0) continue;
    const r = roadAt(world, x + dx, y + dy);
    if (r && isPaved(r)) return { r, t: world.tile(x + dx, y + dy), arms: r.look !== 'mosaic' || (dx !== 0 && dy !== 0) ? 0 : hem(world, x + dx, y + dy) & (dx === 0 ? 0b0101 : 0b1010) };
  }
  return null;
}

/** Rohy čtverce, přes které šikmá cesta přesahuje z vedlejších čtverců: soused, směr jeho ramene a pořadí rohu (JV, JZ, SZ, SV). */
const CORNERS = [[1, 0, 3], [-1, 0, 1], [0, -1, 3], [0, -1, 1]] as const;

/** Strany mozaiky, kde končí nebo na ni navazuje jiný vzor: tam dostane kamenný lem. U zdi domu ne, pod ni dlažba pokračuje. */
function hem(world: World, x: number, y: number): number {
  let sides = 0;
  const own = world.inlay[world.tile(x, y)];
  SIDES.forEach(([dx, dy], d) => {
    const [i, j] = [x + dx, y + dy];
    if (world.isLand(i, j) && !world.viaductAt(i, j) && world.structureAt(i, j)?.type === 'house') return;
    if (roadAt(world, i, j)?.look !== 'mosaic' || world.inlay[world.tile(i, j)] !== own) sides |= 1 << d;
  });
  return sides;
}

/** only = které čtverce se kreslí; bez něj všechny. */
export function roadGeometry(world: World, only?: (x: number, y: number) => boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const way: number[] = [];
  const tile: number[] = [];
  const inlay: number[] = [];
  const periods = world.mosaics.map(mosaicPeriod);
  const c = new THREE.Color();
  const add = (r: RoadRule, x: number, y: number, arms: number, corners: number, [a, b, d, e]: V3[], from = world.tile(x, y)): void => {
    const k = world.corners(x, y);
    c.set(r.color).multiplyScalar(1 - 0.03 * Math.round((Math.max(...k) - Math.min(...k)) / LEVEL_H));
    const laid = r.look === 'mosaic' ? world.inlay[from]! : 0;
    const [pw, ph] = periods[laid]!;
    for (const p of [a!, e!, d!, a!, d!, b!]) {
      pos.push(p[0], p[1] + ROAD_LIFT, p[2]);
      col.push(c.r, c.g, c.b);
      way.push(ROAD_LOOKS.indexOf(r.look), arms, corners, r.half ?? -1);
      tile.push(x, y);
      // Hvězda leží uprostřed čtverce.
      inlay.push((p[0] - 0.5) / pw, (p[2] - 0.5) / ph, laid);
    }
  };
  const front = frontage(world);
  const full = (look: string): RoadRule | undefined => Object.values(world.rules.roads).find((r) => r.look === look);
  const [stone, deck] = [full('slabs'), full('deck')];
  /** Čím je vydlážděný zbytek čtverce kolem úzké cesty na nábřeží. */
  const under = (r: RoadRule): RoadRule | undefined => (isWooden(r) ? deck : stone);
  for (let y = 1; y < world.h - 1; y++) {
    for (let x = 1; x < world.w - 1; x++) {
      if (only && !only(x, y)) continue;
      const s = world.viaductAt(x, y) ? null : world.structureAt(x, y);
      const t = world.tile(x, y);
      // Ke dveřím a k průčelí řadového domu cesta pokračuje i na čtverci stavby, až pod její zeď.
      const meets = s && (s.type === 'house' || isTower(s)) ? SIDES.map(([dx, dy], d) => (front.doors.has(t * 4 + d) || front.rows.has(t * 4 + d) ? roadAt(world, x + dx, y + dy) : null)) : [];
      if (s?.type === 'house' || meets.some((r) => r !== null)) {
        tileCells(world, x, y, (a, b, d, e) => {
          const [fx, fy] = [(a[0] + d[0]) / 2 - x - 0.5, (a[2] + d[2]) / 2 - y - 0.5];
          const paved = s!.type === 'house' ? pavedBeside(world, x, y, fx, fy) : null;
          if (paved) { add(paved.r, x, y, paved.arms, 0, [a, b, d, e], paved.t); return; }
          const side = Math.abs(fx) > Math.abs(fy) ? (fx > 0 ? 0 : 2) : fy > 0 ? 1 : 3;
          const r = meets[side];
          if (r && r.half !== null) add(r, x, y, front.rows.has(t * 4 + side) ? 0 : 1 << (side * 2), front.rows.has(t * 4 + side) ? 16 << side : 0, [a, b, d, e]);
        }, SUB);
        continue;
      }
      const bevel = world.bevels[t]!;
      if (bevel) {
        // Trojúhelník šikmého nábřeží pokračuje v dlažbě sousedů; šikmá cesta přes něj jen přesahuje rohem.
        const h = bevelHeight(world, x, y);
        const at = (c: number): V3 => [x + (c % 4 === 1 || c % 4 === 2 ? 1 : 0), h, y + (c % 4 >= 2 ? 1 : 0)];
        const [a, b, e] = [at(bevel - 1), at(bevel), at(bevel + 2)];
        const half: V3[] = [a, b, [x + 0.5, h, y + 0.5], e];
        const n = SIDES[(bevel + 1) % 4]!;
        const own = roadAt(world, x + n[0], y + n[1]);
        if (own && own.half === null) add(own, x, y, 0, 0, half, world.tile(x + n[0], y + n[1]));
        else if (own) {
          const slabs = under(own);
          if (slabs) add(slabs, x, y, 0, 0, half);
          let over = 0;
          CORNERS.forEach(([dx, dy, d], i) => { if (roadLinks(world, x + dx, y + dy)[d]) over |= 1 << i; });
          if (over) add(own, x, y, 0, over, half);
        }
      }
      let r = roadAt(world, x, y);
      let [arms, corners] = [0, 0];
      if (r) {
        roadLinks(world, x, y).forEach((on, d) => { if (on) arms |= 1 << d; });
        corners = roadFills(world, x, y) << 4;
        // Rameno k užší cestě je úzké jako ona; leží pod širší cestou, která přes něj vede.
        const { half } = r;
        if (half) for (const [d, [dx, dy]] of SIDES.entries()) {
          const o = (arms & (1 << (d * 2))) !== 0 ? roadAt(world, x + dx, y + dy) : null;
          if (!o?.half || o.half > half - 0.03 || (arms & ~(1 << (d * 2))) === 0) continue;
          arms &= ~(1 << (d * 2));
          tileCells(world, x, y, (a, b, e, g) => add(o, x, y, 1 << (d * 2), 0, [a, b, e, g]));
        }
      }
      else if (!bevel) CORNERS.forEach(([dx, dy, d], i) => {
        if (!roadLinks(world, x + dx, y + dy)[d]) return;
        corners |= 1 << i;
        r ??= roadAt(world, x + dx, y + dy);
      });
      if (!r) continue;
      const rule = r;
      if (rule.look === 'mosaic') arms = hem(world, x, y);
      // Nábřeží je vydlážděné celé, úzká cesta po něm vede nahoře.
      const slabs = under(rule);
      if (slabs && rule.half !== null && isQuay(world, x, y)) tileCells(world, x, y, (a, b, d, e) => add(slabs, x, y, 0, 0, [a, b, d, e]));
      tileCells(world, x, y, (a, b, d, e) => add(rule, x, y, arms, corners, [a, b, d, e]));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aWay', new THREE.Float32BufferAttribute(way, 4));
  g.setAttribute('aTile', new THREE.Float32BufferAttribute(tile, 2));
  g.setAttribute('aMosaic', new THREE.Float32BufferAttribute(inlay, 3));
  g.computeVertexNormals();
  return g;
}

export const ROAD_VERTEX = { head: 'attribute vec4 aWay;\nattribute vec2 aTile;\nattribute vec3 aMosaic;\nvarying vec3 vMosaic;\nflat varying vec4 vWay;\nflat varying vec2 vTile;\nvarying vec2 vGround;', body: 'vWay = aWay;\nvTile = aTile;\nvMosaic = aMosaic;\nvGround = position.xz;' };

export const ROAD_FRAGMENT = {
  head: /* glsl */ `
    uniform mediump sampler2DArray uMosaic;
    varying vec3 vMosaic;
    flat varying vec4 vWay;
    flat varying vec2 vTile;
    varying vec2 vGround;
    float roadHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float roadNoise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(roadHash(i), roadHash(i + vec2(1.0, 0.0)), f.x), mix(roadHash(i + vec2(0.0, 1.0)), roadHash(i + 1.0), f.x), f.y);
    }
    vec2 roadDir(int i) { float t = float(i) * 0.78539816; return vec2(cos(t), sin(t)); }
    // Spára mezi kameny: 0 ve spáře, 1 na kameni.
    float roadJoint(vec2 f, vec2 size, float gap, float px) {
      vec2 d = min(f, 1.0 - f) * size;
      return smoothstep(gap - px * 0.5, gap + px * 0.5 + 0.002, min(d.x, d.y));
    }`,
  body: /* glsl */ `{
    vec2 q = vGround - vTile - 0.5;
    int look = int(vWay.x + 0.5); int arms = int(vWay.y + 0.5); int corners = int(vWay.z + 0.5); int fills = corners / 16; corners = corners % 16;
    float px = 0.5 * (fwidth(vGround.x) + fwidth(vGround.y));
    float width = vWay.w; float side = 0.0; float along = 0.0; float away = 1e3;
    float grain = roadNoise(vGround * 9.0); float broad = roadNoise(vGround * 2.3 + 7.0);
    if (width > 0.0) {
      for (int i = 0; i < 4; i++) {
        // Pravý úhel se projede obloukem.
        if (arms == ((1 << (2 * i)) | (1 << ((2 * i + 2) % 8)))) {
          vec2 a = roadDir(2 * i); vec2 b = roadDir(2 * i + 2); vec2 r = q - 0.5 * (a + b);
          side = length(r) - 0.5; away = abs(side);
          along = atan(abs(dot(r, a)), abs(dot(r, b))) / 1.5707963 * 7.0 / 9.0;
        }
      }
      if (away > 100.0) {
        away = corners == 0 ? length(q) : 1e3;
        along = q.x; side = q.y;
        for (int i = 0; i < 8; i++) {
          if ((arms & (1 << i)) == 0) continue;
          vec2 d = roadDir(i); vec2 e = roadDir(i % 4);
          float s = e.x * q.y - e.y * q.x;
          if (dot(q, d) > 0.0 && abs(s) <= away) { away = abs(s); side = s; along = dot(vGround, e); }
        }
        for (int i = 0; i < 4; i++) {
          if ((corners & (1 << i)) == 0) continue;
          float s = dot(q, roadDir(2 * i + 1)) - 0.70710678;
          if (abs(s) < away) { away = abs(s); side = s; along = dot(vGround, roadDir((2 * i + 3) % 4)); }
        }
      }
    }
    // Podél řadových domů ulice sahá od své osy až ke zdi.
    for (int i = 0; i < 4; i++) {
      if ((fills & (1 << i)) == 0) continue;
      vec2 d = roadDir(2 * i); vec2 e = roadDir((2 * i + 2) % 4);
      if (dot(q, d) > 0.0 || arms == 0) { away = min(away, 0.35 * width); side = dot(q, d); along = dot(vGround, e); }
    }
    vec3 base = diffuseColor.rgb;
    float solid = 1.0;
    if (look <= 1) {
      float w = width + (grain - 0.5) * 0.09;
      solid = 1.0 - smoothstep(w - 0.05, w + 0.03, away);
      base *= 0.82 + 0.3 * grain;
      if (look == 1) {
        // Dvě vyjeté koleje, mezi nimi zbytek trávy.
        float rut = 1.0 - smoothstep(0.03, 0.065, abs(away - width * 0.6) + (grain - 0.5) * 0.02);
        base *= 1.0 - 0.32 * rut;
        solid *= mix(0.42 + 0.35 * broad, 1.0, max(rut, smoothstep(0.02, 0.10, away)));
      }
    } else if (look == 2) {
      float n = floor(along * 9.0); float f = fract(along * 9.0);
      float w = width + (roadHash(vec2(n, 3.0)) - 0.5) * 0.05;
      solid = 1.0 - smoothstep(w - px, w + px, away);
      float fade = 1.0 - smoothstep(0.03, 0.09, px);
      base *= mix(1.0, (0.82 + 0.34 * roadHash(vec2(n, 1.0))) * mix(0.42, 1.0, smoothstep(0.0, 0.09, min(f, 1.0 - f))) * (0.94 + 0.12 * roadNoise(vec2(along * 60.0, side * 6.0))), fade);
      base *= 1.0 - 0.3 * fade * (1.0 - smoothstep(0.010, 0.018, abs(away - width * 0.72))) * step(0.35, f) * step(f, 0.65);
    } else if (look == 3) {
      float w = width;
      solid = 1.0 - smoothstep(w - px, w + px, away);
      bool curb = away > w - 0.045;
      vec2 cell = curb ? vec2(along * 18.0, 0.5) : vec2(along * 9.0, side * 18.0);
      cell.x += curb ? 0.0 : 0.5 * mod(floor(cell.y), 2.0);
      float stone = curb ? min(roadJoint(fract(cell), vec2(1.0 / 18.0, 1.0), 0.004, px), smoothstep(0.0, 0.007, away - w + 0.045)) : roadJoint(fract(cell), vec2(1.0 / 9.0, 1.0 / 18.0), 0.004, px);
      base *= mix(1.0, mix(0.55, 0.84 + 0.32 * roadHash(floor(cell) + (curb ? 40.0 : 0.0)), stone), 1.0 - smoothstep(0.02, 0.05, px));
    } else if (look == 4) {
      float row = floor(along * 5.0);
      float cols = 2.0 + floor(roadHash(vec2(row, 5.0)) * 1.99);
      float w = width + (roadHash(vec2(row, 6.0)) - 0.5) * 0.05;
      solid = 1.0 - smoothstep(w - px, w + px, away);
      vec2 cell = vec2(along * 5.0, (side / w * 0.5 + 0.5) * cols + 0.18 * (roadHash(vec2(row, 7.0)) - 0.5) * step(away, w * 0.7));
      float stone = roadJoint(fract(cell), vec2(0.2, 2.0 * w / cols), 0.009, px);
      base *= mix(1.0, mix(0.5, 0.86 + 0.26 * roadHash(floor(cell)), stone) * (0.95 + 0.1 * grain), 1.0 - smoothstep(0.05, 0.14, px));
    } else if (look == 5) {
      float pool = smoothstep(0.66, 0.74, broad + 0.12 * (grain - 0.5));
      base *= 0.72 + 0.3 * grain + 0.25 * broad;
      base = mix(base, vec3(0.13, 0.12, 0.10), 0.6 * pool);
    } else if (look == 6) {
      vec2 g = vGround * 11.0; vec2 cell = floor(g); float near = 9.0; float next = 9.0; vec2 id = cell;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 c = cell + vec2(float(i), float(j));
        float d = length(c + 0.5 + 0.5 * (vec2(roadHash(c), roadHash(c + 31.0)) - 0.5) - g);
        if (d < near) { next = near; near = d; id = c; } else next = min(next, d);
      }
      float stone = smoothstep(0.05, 0.22 + px * 6.0, next - near);
      base *= mix(1.0, mix(0.48, 0.84 + 0.34 * roadHash(id + 9.0), stone) * (1.08 - 0.2 * near), 1.0 - smoothstep(0.02, 0.06, px));
      base *= 0.95 + 0.1 * broad;
    } else if (look == 8) {
      vec3 inlay = texture(uMosaic, vec3(vMosaic.xy, floor(vMosaic.z + 0.5))).rgb * (0.94 + 0.1 * grain);
      // Lem na okraji: pruh kamene a tenká tmavá linka.
      float ex = min((arms & 1) != 0 ? 0.5 - q.x : 1.0, (arms & 4) != 0 ? q.x + 0.5 : 1.0);
      float ey = min((arms & 2) != 0 ? 0.5 - q.y : 1.0, (arms & 8) != 0 ? q.y + 0.5 : 1.0);
      float edge = min(ex, ey);
      float run = fract((ex < ey ? vGround.y : vGround.x) * 4.0);
      float gap = smoothstep(0.004, 0.008 + px, min(run, 1.0 - run) * 0.25);
      base *= (0.93 + 0.12 * grain) * mix(0.7, 1.0, gap);
      base = mix(base, base * 0.35, smoothstep(0.075 - px, 0.075, edge));
      base = mix(base, inlay, smoothstep(0.088, 0.088 + px, edge));
    } else if (look == 9) {
      // Prkna přes celý čtverec, konce střídavě posunuté a přibité hřeby.
      float row = floor(vGround.y * 7.0); float f = fract(vGround.y * 7.0);
      float run = vGround.x * 0.5 + roadHash(vec2(row, 4.0)); float g = fract(run);
      float fade = 1.0 - smoothstep(0.04, 0.12, px);
      float gap = min(smoothstep(0.0, 0.09, min(f, 1.0 - f)), smoothstep(0.0, 0.006 + px * 0.5, min(g, 1.0 - g)));
      base *= mix(1.0, (0.8 + 0.34 * roadHash(vec2(row, floor(run) + 1.0))) * mix(0.42, 1.0, gap) * (0.92 + 0.16 * roadNoise(vec2(vGround.x * 5.0, vGround.y * 60.0))), fade);
      base *= 1.0 - 0.35 * fade * (1.0 - smoothstep(0.010, 0.018, length(vec2((min(g, 1.0 - g) - 0.025) * 2.0, (abs(f - 0.5) - 0.24) / 7.0))));
    } else {
      float row = floor(vGround.y * 4.0);
      vec2 cell = vec2(vGround.x * 3.0 + 0.5 * mod(row, 2.0) + 0.3 * roadHash(vec2(row, 2.0)), vGround.y * 4.0);
      float stone = roadJoint(fract(cell), vec2(1.0 / 3.0, 0.25), 0.007, px);
      base *= mix(1.0, mix(0.58, 0.9 + 0.2 * roadHash(floor(cell)), stone), 1.0 - smoothstep(0.06, 0.16, px));
      base *= 0.96 + 0.08 * grain;
    }
    if (solid < 0.01) discard;
    diffuseColor.rgb = base;
    diffuseColor.a = solid;
  }`,
};
