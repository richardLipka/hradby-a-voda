import * as THREE from 'three';
import { FRAME, STONE, TILE, tint } from './houseParts';
import { alt, basin, c, type Draw, jet, type Pool, WATER } from './clutterParts';
import type { MeshBuilder, V3 } from './meshBuilder';

/**
 * Nádrže přes libovolný počet čtverců. Každý čtverec kreslí svůj kus: hladina přechází k sousedům, obruba je jen po obvodu
 * a uprostřed celé nádrže stojí jedna ozdoba, tím větší, čím je nádrž větší.
 */
const ALONE: Pool = { joins: [false, false, false, false], corners: [false, false, false, false], center: { x: 0, z: 0, size: 1 } };
const [OUT, IN] = [0.46, 0.375];
const LAPIS = c('#2b4f8c');
const GOLD = c('#d9ac45');

/** Bod na straně d (pořadí SIDES): o od středu ven, u podél. */
const at = (d: number, o: number, u: number, y: number): V3 => (d === 0 ? [o, y, u] : d === 1 ? [-u, y, o] : d === 2 ? [-o, y, -u] : [u, y, -o]);
/** Kvádr podél strany d. */
function strip(m: MeshBuilder, d: number, o0: number, o1: number, u0: number, u1: number, y0: number, y1: number, col: THREE.Color): void {
  const p = at(d, (o0 + o1) / 2, (u0 + u1) / 2, 0);
  const [a, b] = [o1 - o0, u1 - u0];
  m.box(p[0], p[2], d % 2 === 0 ? a : b, d % 2 === 0 ? b : a, y0, y1, col);
}
/** Ploška na vnější stěně obruby. */
const plate = (m: MeshBuilder, d: number, o: number, u0: number, u1: number, y0: number, y1: number, col: THREE.Color): void => m.quad(at(d, o, u1, y0), at(d, o, u0, y0), at(d, o, u0, y1), at(d, o, u1, y1), col);

interface Style { high: number; wall: THREE.Color; cap: THREE.Color; side(d: number, u0: number, u1: number): void; corner(x: number, z: number): void }
function pool(m: MeshBuilder, p: Pool, s: Style): void {
  const edge = (d: number): number => (p.joins[d] ? 0.5 : IN);
  const y = s.high * 0.74;
  m.quad([-edge(2), y, edge(1)], [edge(0), y, edge(1)], [edge(0), y, -edge(3)], [-edge(2), y, -edge(3)], WATER);
  for (let d = 0; d < 4; d++) {
    // u roste po směru hodin, takže za koncem +u leží strana d + 1.
    const [before, after] = [(d + 3) % 4, (d + 1) % 4];
    if (!p.joins[d]) {
      const [u0, u1] = [p.joins[before] ? -0.5 : -OUT, p.joins[after] ? 0.5 : OUT];
      strip(m, d, IN, OUT, u0, u1, -0.15, s.high, s.wall);
      strip(m, d, IN - 0.012, OUT + 0.018, u0 - (p.joins[before] ? 0 : 0.018), u1 + (p.joins[after] ? 0 : 0.018), s.high, s.high + 0.022, s.cap);
      s.side(d, u0, u1);
      if (!p.joins[after]) { const q = at(d, (IN + OUT) / 2, (IN + OUT) / 2, 0); s.corner(q[0], q[2]); }
    } else if (p.joins[after] && !p.corners[d]) {
      // Vnitřní roh: nádrž tu uhýbá, sloupek uzavře obrubu obou sousedů.
      strip(m, d, IN, 0.5, IN, 0.5, -0.15, s.high, s.wall);
      strip(m, d, IN - 0.012, 0.5, IN - 0.012, 0.5, s.high, s.high + 0.022, s.cap);
    }
  }
}

export const POOLS: Record<string, Draw> = {
  nadrz_gotika(m, o) {
    const p = o.pool ?? ALONE;
    const high = 0.22;
    pool(m, p, {
      high, wall: STONE, cap: tint(STONE, 1.12),
      side(d, u0, u1) {
        // Slepé lomené oblouky a sokl.
        strip(m, d, OUT, OUT + 0.02, u0, u1, -0.15, 0.035, tint(STONE, 0.85));
        const n = 5;
        for (let i = 0; i < n; i++) {
          const [a, b] = [u0 + ((u1 - u0) * (i + 0.16)) / n, u0 + ((u1 - u0) * (i + 0.84)) / n];
          plate(m, d, OUT + 0.003, a, b, 0.05, 0.13, tint(STONE, 0.66));
          m.tri(at(d, OUT + 0.003, b, 0.13), at(d, OUT + 0.003, a, 0.13), at(d, OUT + 0.003, (a + b) / 2, 0.195), tint(STONE, 0.66));
        }
      },
      corner(x, z) {
        m.box(x, z, 0.115, 0.115, -0.15, high + 0.05, STONE);
        m.prism(x, z, 4, 0.075, 0, high + 0.05, high + 0.22, (i) => alt(tint(STONE, 0.95), i), Math.PI / 4);
        m.blob(x, high + 0.225, z, 0.018, 0.018, 0.018, 0, 1, tint(STONE, 1.1), -1);
      },
    });
    if (!p.center) return;
    const { x, z, size: k } = p.center;
    // Fiála: hranol s oblouky, chrliče a věžička s kytkou.
    const [w, h] = [0.075 * k, 0.42 * (0.55 + 0.45 * k)];
    m.prism(x, z, 8, w * 2.1, w * 1.9, 0, high * 0.9, (i) => alt(STONE, i, 0.05));
    m.prism(x, z, 8, w, w, high * 0.9, h, (i) => alt(STONE, i, 0.05));
    for (let i = 0; i < 8; i++) { const f = ((i + 0.5) / 8) * Math.PI * 2; m.branch([x + Math.cos(f) * w * 0.95, high * 1.1, z + Math.sin(f) * w * 0.95], [x + Math.cos(f) * w * 0.95, h * 0.88, z + Math.sin(f) * w * 0.95], w * 0.14, w * 0.14, tint(STONE, 0.65), 3); }
    m.prism(x, z, 8, w * 1.05, w * 1.45, h, h + 0.03 * k, () => tint(STONE, 1.12));
    m.prism(x, z, 8, w * 1.15, 0, h + 0.03 * k, h + 0.4 * k * 0.8, (i) => alt(tint(STONE, 0.92), i));
    for (let i = 0; i < 4; i++) {
      const f = (i / 4) * Math.PI * 2;
      const [cx, cz] = [Math.cos(f), Math.sin(f)];
      m.prism(x + cx * w * 1.25, z + cz * w * 1.25, 4, w * 0.3, 0, h + 0.03 * k, h + 0.16 * k, () => tint(STONE, 1.05), Math.PI / 4);
      const mouth: V3 = [x + cx * w * 2, h * 0.8, z + cz * w * 2];
      m.branch([x + cx * w, h * 0.78, z + cz * w], mouth, 0.02 * k, 0.013 * k, tint(STONE, 0.8), 5);
      jet(m, mouth, [x + cx * w * 3.2, high * 0.76, z + cz * w * 3.2], 0.02);
    }
  },
  bazen_islam(m, o) {
    const p = o.pool ?? ALONE;
    const high = 0.12;
    pool(m, p, {
      high, wall: TILE, cap: FRAME,
      side(d, u0, u1) {
        // Pás kachlů s hvězdicovým vzorem a uvnitř druhý, lapisový.
        const n = Math.round((u1 - u0) / 0.115);
        const step = (u1 - u0) / n;
        for (let i = 0; i < n; i++) {
          const mid = u0 + (i + 0.5) * step;
          plate(m, d, OUT + 0.003, u0 + i * step, u0 + (i + 1) * step, 0.005, high - 0.008, i % 2 ? TILE : LAPIS);
          for (const a of [true, false]) {
            const q = (t: number): V3 => { const f = t * Math.PI / 2 + (a ? 0 : Math.PI / 4); return at(d, OUT + 0.006 + (a ? 0 : 0.002), mid + Math.cos(f) * 0.044, 0.058 + Math.sin(f) * 0.044); };
            m.quad(q(3), q(2), q(1), q(0), i % 2 ? FRAME : GOLD);
          }
        }
        strip(m, d, IN - 0.05, IN, u0 > -0.5 ? -IN : u0, u1 < 0.5 ? IN : u1, high * 0.74, high * 0.74 + 0.006, LAPIS);
      },
      corner(x, z) { m.prism(x, z, 8, 0.062, 0.062, -0.1, high + 0.04, (i) => (i % 2 ? TILE : FRAME)); m.prism(x, z, 8, 0.066, 0.01, high + 0.04, high + 0.07, () => GOLD); },
    });
    // Vodotrysky z obruby šikmo do středu.
    for (let d = 0; d < 4; d++) if (!p.joins[d] && p.joins.some(Boolean)) jet(m, at(d, IN, 0, high), at(d, 0.12, 0, high * 0.76), 0.13);
    if (!p.center) return;
    const { x, z, size: k } = p.center;
    // Osmicípá hvězda na hladině a v ní mísa na sloupku.
    const n = 16;
    const star = (i: number, r: number, y: number): V3 => { const f = (i / n) * Math.PI * 2; const q = r * (i % 2 ? 0.76 : 1); return [x + Math.cos(f) * q, y, z + Math.sin(f) * q]; };
    const [r, top] = [0.2 * k, high + 0.01];
    for (let i = 0; i < n; i++) {
      m.quad(star(i + 1, r, 0), star(i, r, 0), star(i, r, top), star(i + 1, r, top), i % 4 < 2 ? LAPIS : TILE);
      m.quad(star(i, r * 0.8, top), star(i + 1, r * 0.8, top), star(i + 1, r, top), star(i, r, top), FRAME);
      m.tri([x, top - 0.012, z], star(i + 1, r * 0.8, top - 0.012), star(i, r * 0.8, top - 0.012), WATER);
    }
    m.prism(x, z, 8, 0.045 * k, 0.03 * k, 0, 0.2 + 0.12 * k, (i) => (i % 2 ? FRAME : TILE));
    basin(m, 12, 0.11 * k, 0.04 * k, FRAME, 0, x, z, 0.2 + 0.12 * k);
    for (let i = 0; i < 8; i++) { const f = ((i + 0.5) / 8) * Math.PI * 2; jet(m, [x + Math.cos(f) * 0.095 * k, 0.21 + 0.15 * k, z + Math.sin(f) * 0.095 * k], [x + Math.cos(f) * 0.27 * k, high * 0.76, z + Math.sin(f) * 0.27 * k], 0.03 * k); }
    m.branch([x, 0.2 + 0.14 * k, z], [x, 0.24 + 0.24 * k, z], 0.013 * k, 0.006, c('#a9d6ea'), 4);
  },
};

