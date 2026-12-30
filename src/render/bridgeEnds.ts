import * as THREE from 'three';
import { hash, paint, type V3, wood } from './meshBuilder';
import { surfaceFor } from './surfaces';
import { FLAME } from './snow';
import { type Frame, bar, block, post, tone } from './viaductModel';
import { spanTile, tierHalf } from '../sim/viaducts';

/** Konec mostu, který nedosáhl na druhý břeh: molo, nebo rozestavěný most s lešením. */

const WOOD = wood('#8a6643');
const BEAM = wood('#5a3f2b');
const FRESH = wood('#b98d5c');
const ROPE = new THREE.Color('#c9b58a');
const IRON = new THREE.Color('#3f4348');

export interface EndPlace {
  /** Na posledním dílku nic nestojí, je místo na vybavení. */
  clear: boolean;
  /** Kraj po levé a pravé straně je bez domu. */
  sides: [boolean, boolean];
  /** Za koncem je volno, takže se tam vejdou kůly a lešení. */
  beyond: boolean;
}

export function looseEnd(f: Frame, place: EndPlace): void {
  const { v } = f;
  const { look, at } = v.end!;
  if (look === 'molo') pier(f, at, place); else unfinished(f, at, place);
}

/** Souřadnice od konce mostu: kladné vedou ven, záporné zpátky na most. */
const from = (f: Frame, at: 0 | 1) => (out: number): number => (at === 1 ? f.v.len + out : -out);
const beam = (f: Frame, a: number, b: number, o0: number, o1: number, y0: number, y1: number, c: THREE.Color): void => bar(f, Math.min(a, b), Math.max(a, b), o0, o1, y0, y0, y1, y1, c);

/** Zem kousek za koncem mostu. */
function bottom(f: Frame, s: number, o: number): number {
  const [x, , z] = f.at(s, o, 0);
  return f.w.ground(x, z);
}

function ladder(f: Frame, s: number, o: number, y0: number, y1: number): void {
  for (const e of [-0.05, 0.05]) post(f, s, o + e, y0, y1, 0.018, WOOD);
  for (let y = y1 - 0.05; y > y0; y -= 0.09) block(f, s, o, 0.014, 0.1, y - 0.014, y, WOOD);
}

function pier(f: Frame, at: 0 | 1, { clear, sides }: EndPlace): void {
  const { m, v, rule } = f;
  const s = from(f, at);
  const road = tierHalf(rule, v, 0);
  const h = f.deck(s(0));
  const wood = rule.material === 'wood';
  const c = wood ? WOOD : paint(new THREE.Color(rule.color), surfaceFor(rule.material));
  // Okrajový trám nebo kamenná obruba.
  beam(f, s(0.03), s(-0.05), -road, road, h - 0.09, h + 0.03, tone(c, 0.1, 1).multiplyScalar(wood ? 0.8 : 1.08));
  const thick = road > 0.3 ? 0.075 : 0.05;
  for (const [k, side] of [[0, -1], [1, 1]] as const) {
    if (!sides[k]) continue;
    // Úvazné kůly po stranách posledního dílku s ovinutým lanem.
    for (const back of [0.06, 0.62]) {
      const o = side * (road - thick / 2);
      post(f, s(-back), o, h - 0.05, h + 0.17, thick, tone(BEAM, 0.2, back, side));
      post(f, s(-back), o, h + 0.085, h + 0.125, thick + 0.02, ROPE);
    }
    const line = (t: number): V3 => f.at(s(-0.06 - 0.56 * t), side * (road - thick / 2 + 0.03), h + 0.1 - 0.13 * Math.sin(Math.PI * t));
    for (let i = 0; i < 5; i++) m.branch(line(i / 5), line((i + 1) / 5), 0.008, 0.008, ROPE, 3);
  }
  const free = road > 0.3 ? road * 0.45 : 0;
  ladder(f, s(0.045), free, Math.max(bottom(f, s(0.045), free), h - 1), h + 0.05);
  if (!clear) return;
  // Lucerna na konci mola a pár věcí k naložení.
  const o = -(road - 0.07);
  if (sides[0]) {
    post(f, s(-0.2), o, h, h + 0.62, 0.03, BEAM);
    block(f, s(-0.14), o, 0.14, 0.02, h + 0.6, h + 0.62, BEAM);
    block(f, s(-0.09), o, 0.05, 0.05, h + 0.51, h + 0.57, FLAME);
    block(f, s(-0.09), o, 0.062, 0.062, h + 0.57, h + 0.585, IRON);
  }
  if (road < 0.3 || !sides[1]) return;
  const e = road - 0.16;
  block(f, s(-0.34), e, 0.15, 0.15, h, h + 0.13, tone(FRESH, 0.2, 5), 0.2);
  block(f, s(-0.36), e, 0.11, 0.1, h + 0.13, h + 0.22, tone(FRESH, 0.2, 6), -0.3);
  const [x, , z] = f.at(s(-0.5), e + 0.02, 0);
  for (const [y0, y1, r] of [[0, 0.05, 0.05], [0.05, 0.12, 0.06], [0.12, 0.17, 0.05]] as const) m.prism(x, z, 8, r, r, h + y0, h + y1, () => tone(WOOD, 0.2, y0));
}

function unfinished(f: Frame, at: 0 | 1, { clear, sides, beyond }: EndPlace): void {
  const { m, v, rule } = f;
  const s = from(f, at);
  const road = tierHalf(rule, v, 0);
  const h = f.deck(s(0));
  const reach = beyond ? 1 : 0.45;
  if (rule.material === 'wood') {
    // Nosné trámy už přečnívají, prkna na nich ještě chybí. Další kůly stojí ve vodě.
    const legs = road - 0.045;
    for (const side of [-1, 1]) {
      const o = side * legs;
      beam(f, s(-0.1), s(reach * (side < 0 ? 0.98 : 0.6)), o - 0.035, o + 0.035, h - 0.12, h - 0.036, tone(FRESH, 0.2, side));
      if (!beyond) continue;
      const p = s(0.94);
      post(f, p, o, bottom(f, p, o) - 0.15, h - (side < 0 ? 0.12 : 0.3), 0.075, tone(BEAM, 0.2, side, 3));
    }
    for (const [out, turn] of [[0.09, 0.05], [0.24, -0.12]] as const) block(f, s(out), 0, 0.1, road * 2, h - 0.034, h - 0.002, tone(FRESH, 0.25, out), turn);
  } else {
    const base = paint(new THREE.Color(rule.color), surfaceFor(rule.material));
    const half = tierHalf(rule, v, 0);
    const foot = Math.min(bottom(f, s(0.3), -half), bottom(f, s(0.3), half));
    // Zazubené zdivo, na které se naváže příští oblouk; dole vystupuje méně.
    const course = 0.12;
    const top = Math.floor((h - 0.02) / course);
    for (let n = 0; n < 6; n++) {
      const y = (top - n) * course;
      if (y - course < foot) break;
      const parts = Math.max(2, Math.round(half * 5));
      for (let i = 0; i < parts; i++) {
        const out = (0.3 - n * 0.045) * (0.45 + 0.75 * hash(n, i, v.x, v.y));
        const o = -half + ((i + 0.5) * 2 * half) / parts;
        block(f, s(out / 2 - 0.02), o, out + 0.04, (2 * half) / parts - 0.008, y - course + 0.006, y, tone(base, 0.24, n, i, 4));
      }
    }
    if (beyond) {
      // Lešení: stojky, dvě podlážky a dřevěná skruž pod příští oblouk.
      const out = [0.42, 0.92];
      for (const a of out) for (const side of [-1, 1]) {
        const o = side * (half + 0.07);
        post(f, s(a), o, bottom(f, s(a), o) - 0.1, h + (a === out[0] ? 0.42 : 0.2), 0.04, tone(FRESH, 0.25, a, side));
      }
      for (const drop of [0.32, 0.95]) {
        const y = h - drop;
        if (y < foot + 0.2) continue;
        for (const a of out) block(f, s(a), 0, 0.035, half * 2 + 0.22, y - 0.035, y, BEAM);
        for (const side of [-1, 1]) for (let i = 0; i < 2; i++) beam(f, s(0.34), s(1 - 0.05 * i), side * half * 0.75 - 0.09 + i * 0.09, side * half * 0.75 - 0.01 + i * 0.09, y, y + 0.02, tone(FRESH, 0.3, drop, side, i));
      }
      for (const side of [-1, 1]) m.branch(f.at(s(0.42), side * (half + 0.07), Math.max(foot, h - 0.95)), f.at(s(0.92), side * (half + 0.07), h - 0.32), 0.016, 0.016, FRESH);
      for (const o of [-half * 0.6, 0, half * 0.6]) {
        const rib = (t: number): V3 => f.at(s(0.04 + 0.9 * (1 - Math.cos((t * Math.PI) / 2))), o, Math.max(foot, h - 0.95) + Math.min(0.8, h - 0.15 - foot) * Math.sin((t * Math.PI) / 2));
        for (let i = 0; i < 6; i++) m.branch(rib(i / 6), rib((i + 1) / 6), 0.022, 0.022, WOOD, 4);
      }
    }
  }
  if (!clear) return;
  // Zábrana, aby nikdo nespadl.
  for (const o of [-road * 0.75, road * 0.75]) for (const e of [-0.07, 0.07]) m.branch(f.at(s(-0.1 + e), o, h), f.at(s(-0.1 - e * 0.15), o, h + 0.24), 0.014, 0.014, WOOD, 4);
  block(f, s(-0.1), 0, 0.03, road * 1.8, h + 0.2, h + 0.24, tone(FRESH, 0.2, 8));
  if (road < 0.3) return;
  // Stavební materiál na jedné straně a jeřáb na druhé.
  if (sides[1]) {
    const o = road - 0.18;
    if (rule.material === 'wood') for (let i = 0; i < 5; i++) beam(f, s(-0.28), s(-0.85), o - 0.09 + (i % 3) * 0.06, o - 0.04 + (i % 3) * 0.06, h + (i > 2 ? 0.03 : 0), h + (i > 2 ? 0.055 : 0.025), tone(FRESH, 0.3, i, 2));
    else for (const [i, [a, b, y]] of ([[0.32, 0, 0], [0.47, 0.02, 0], [0.39, 0.01, 0.09], [0.62, -0.03, 0]] as const).entries()) block(f, s(-a), o + b, 0.13, 0.11, h + y, h + y + 0.09, tone(new THREE.Color(rule.color), 0.25, i, 6), 0.15 * (i - 1.5));
  }
  if (sides[0]) {
    const o = -(road - 0.12);
    const mast = f.at(s(-0.3), o, h + 0.85);
    const tip = f.at(s(0.38), o * 0.35, h + 1);
    post(f, s(-0.3), o, h, h + 0.88, 0.05, BEAM);
    m.branch(f.at(s(-0.3), o, h + 0.4), tip, 0.022, 0.018, BEAM);
    m.branch(mast, tip, 0.007, 0.007, ROPE, 3);
    m.branch(mast, f.at(s(-0.7), o, h + 0.02), 0.007, 0.007, ROPE, 3);
    m.branch(tip, [tip[0], h + 0.32, tip[2]], 0.007, 0.007, ROPE, 3);
    m.box(tip[0], tip[2], 0.12, 0.1, h + 0.22, h + 0.32, rule.material === 'wood' ? FRESH : new THREE.Color(rule.color), f.angle);
  }
}

/** Co stojí na posledním dílku a za ním; podle toho se vybavení konce vejde, nebo ne. */
export function endPlace(f: Pick<Frame, 'w' | 'v' | 'rule'>, occupied: (s: number) => boolean, housed: (s: number, side: number) => boolean): EndPlace {
  const { v, w, rule } = f;
  const last = v.end!.at === 1 ? v.len - 1 : 0;
  const next = Array.from({ length: rule.tiles }, (_, r) => spanTile(v, v.end!.at === 1 ? v.len : -1, r));
  return { clear: !occupied(last), sides: [!housed(last, -1), !housed(last, 1)], beyond: next.every(([x, y]) => w.isLand(x, y) && !w.structureAt(x, y) && !w.viaductAt(x, y)) };
}
