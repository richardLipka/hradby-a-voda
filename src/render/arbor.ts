import { ARBOR, arborVine, BARE_ARBOR, SIDES, VINES } from '../sim/houses';
import type { Draw } from './clutterParts';
import { tint } from './houseParts';
import { hash, type MeshBuilder, type V3, wood } from './meshBuilder';
import { sprout } from './vines';

/**
 * Proutěné loubí: tunel z ohnutých prutů, kterým se dá projít. Sousední čtverce na sebe navazují rovně, obloukem do zatáčky
 * i křížením, takže se z něj dají skládat chodby a zahradní bludiště. Po prutech roste popínavka.
 */
const ROD = wood('#8d6b45');
const WEAVE = wood('#a78457');
const STEM = wood('#6b4f38');
/** Poloměr klenby, výška rovných stěn a délka prutu od země k zemi. */
const R = 0.35;
const WALL = 0.36;
const LONG = 2 * WALL + Math.PI * R;
/** Kde je prut ve vzdálenosti l od levé paty: napříč, výška a kolmice ven. */
function rib(l: number): { v: number; y: number; nv: number; ny: number } {
  if (l <= WALL) return { v: -R, y: l, nv: -1, ny: 0 };
  if (l >= LONG - WALL) return { v: R, y: LONG - l, nv: 1, ny: 0 };
  const f = (l - WALL) / R;
  return { v: -Math.cos(f) * R, y: WALL + Math.sin(f) * R, nv: -Math.cos(f), ny: Math.sin(f) };
}

/** Kus tunelu: bod na ose a směr napříč pro t od 0 do 1, a co už zakrývá jiný kus. */
interface Arm { len: number; at: (t: number) => { x: number; z: number; ax: number; az: number }; hidden?: (x: number, y: number, z: number) => boolean }
/** Je bod uvnitř tunelu, který vede podél x (along) nebo podél z? */
const within = (along: boolean) => (x: number, y: number, z: number): boolean => { const v = Math.abs(along ? z : x); return v < R - 0.01 && y < WALL + Math.sqrt(R * R - v * v) - 0.01; };

function armsOf(joins: readonly boolean[], axis: number): Arm[] {
  const straight = (along: boolean, hidden?: Arm['hidden']): Arm => ({ len: 1, at: (t) => (along ? { x: t - 0.5, z: 0, ax: 0, az: 1 } : { x: 0, z: t - 0.5, ax: -1, az: 0 }), ...(hidden ? { hidden } : {}) });
  const on = [0, 1, 2, 3].filter((d) => joins[d]);
  if (on.length === 0) return [straight(axis === 1)];
  if (on.length === 1 || (on.length === 2 && (on[0]! + on[1]!) % 2 === 0)) return [straight(on[0]! % 2 === 0)];
  if (on.length === 2) {
    // Zatáčka: střed oblouku je roh čtverce mezi oběma stranami.
    const [p, q] = [SIDES[on[0]!]!, SIDES[on[1]!]!];
    const [cx, cz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    return [{ len: 0.8, at: (t) => {
      const f = (t * Math.PI) / 2;
      // Začíná se na straně p, tedy od rohu směrem proti q.
      const [dx, dz] = [-q[0] * Math.cos(f) - p[0] * Math.sin(f), -q[1] * Math.cos(f) - p[1] * Math.sin(f)];
      return { x: cx + dx / 2, z: cz + dz / 2, ax: dx, az: dz };
    } }];
  }
  if (on.length === 4) return [straight(true, within(false)), straight(false, within(true))];
  // Odbočka: průběžný tunel a rameno, které do něj ústí.
  const side = on.find((d) => !joins[(d + 2) % 4])!;
  const through = side % 2 === 1;
  const [dx, dz] = SIDES[side]!;
  const mouth = within(!through);
  return [straight(through, (x, y, z) => (x * dx + z * dz) > 0 && mouth(x, y, z)),
    { len: 0.5, at: (t) => ({ x: (dx * t) / 2, z: (dz * t) / 2, ax: through ? 1 : 0, az: through ? 0 : 1 }), hidden: within(through) }];
}

function arbor(m: MeshBuilder, kind: string, { seed, season, pool, axis = 0 }: Parameters<Draw>[1]): void {
  const vine = arborVine(kind);
  for (const [a, arm] of armsOf(pool?.joins ?? [], axis).entries()) {
    const point = (t: number, l: number, off = 0): V3 => { const o = arm.at(t); const q = rib(l); const v = q.v + q.nv * off; return [o.x + o.ax * v, q.y + q.ny * off, o.z + o.az * v]; };
    const shown = (t: number, l: number): boolean => { const o = arm.at(t); const q = rib(l); return !arm.hidden?.(o.x + o.ax * q.v, q.y, o.z + o.az * q.v); };
    const rod = (from: [number, number], to: [number, number], r: number, off: number, color: typeof ROD): void => { if (shown(...from) && shown(...to)) m.branch(point(...from, off), point(...to, off), r, r, color, 3); };
    const BENDS = 14;
    const hoops = Math.round(arm.len * 6);
    for (let h = 0; h <= hoops; h++) {
      const t = Math.min(0.99, Math.max(0.01, h / hoops));
      const thick = h === 0 || h === hoops ? 0.0125 : 0.0085;
      for (let i = 0; i < BENDS; i++) rod([t, (i * LONG) / BENDS], [t, ((i + 1) * LONG) / BENDS], thick, 0, tint(ROD, 0.9 + 0.2 * hash(seed, h, a)));
      for (const l of [0, LONG]) if (shown(t, l)) { const [x, , z] = point(t, l); m.branch([x, -0.08, z], [x, 0.01, z], thick, thick, ROD, 3); }
    }
    // Podélné pruty se proplétají kolem oblouků, u země hustěji.
    const lines = [0.07, 0.14, 0.24, 0.38, 0.56, 0.76, LONG / 2];
    for (const [i, l] of [...lines, ...lines.slice(0, -1).map((v) => LONG - v)].entries()) for (let h = 0; h < hoops; h++) {
      const wave = (k: number): number => ((k + i) % 2 === 0 ? 0.011 : -0.011);
      if (shown(h / hoops, l) && shown((h + 1) / hoops, l)) m.branch(point(h / hoops, l, wave(h)), point((h + 1) / hoops, l, wave(h + 1)), 0.0062, 0.0062, tint(WEAVE, 0.86 + 0.28 * hash(seed, i, h)), 3);
    }
    if (!vine) continue;
    m.mark(vine);
    // Kmínky vyrůstají u paty na obou stranách a šikmo obtáčejí klenbu.
    for (const side of [0, 1]) for (const k of arm.len < 0.6 ? [0.5] : [0.22, 0.72]) {
      const turn = (hash(seed, a, side, k) - 0.5) * 0.9;
      const end = LONG * (0.42 + 0.1 * hash(seed, side, k, 2));
      const path = (i: number): [number, number] => { const l = (end * i) / 9; return [Math.min(0.98, Math.max(0.02, k + turn * (i / 9) + 0.04 * Math.sin(i * 1.7 + seed))), side ? LONG - l : l]; };
      for (let i = 0; i < 9; i++) if (shown(...path(i)) && shown(...path(i + 1))) m.branch(point(...path(i), 0.014), point(...path(i + 1), 0.014), 0.014 - i * 0.0011, 0.0129 - i * 0.0011, STEM, 4);
    }
    const size = 0.066;
    const [across, up] = [Math.round(arm.len / size), Math.round(LONG / size)];
    for (let j = 0; j < up; j++) for (let i = 0; i < across; i++) {
      const [t, l] = [(i + 0.5) / across, ((j + 0.5) * LONG) / up];
      if (!shown(t, l)) continue;
      const n = a * 5000 + j * across + i;
      // Zvenku listy, zevnitř prosvítají pruty; na levé straně roste prut vzhůru, na pravé dolů.
      const flip = l < LONG / 2 ? 1 : -1;
      const clamp = (v: number): number => Math.min(0.995, Math.max(0.005, v));
      sprout(m, vine, season, seed, n, size, vine === 'ruze' ? 1.25 : 1, (da, dh, off) => point(clamp(t + (flip * da) / arm.len), Math.min(LONG, Math.max(0, l + flip * dh)), off), rib(l).y > 0.3, true);
    }
  }
}

export const ARBORS: Record<string, Draw> = Object.fromEntries([BARE_ARBOR, ...Object.keys(VINES).map((v) => ARBOR + v)].map((kind): [string, Draw] => [kind, (m, o) => arbor(m, kind, o)]));
