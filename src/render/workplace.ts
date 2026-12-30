import * as THREE from 'three';
import { cutAt, housesMeet, SIDES } from '../sim/houses';
import type { World } from '../sim/world';
import { workWall } from './craftModels';
import type { HousePlan } from '../sim/housePlan';
import { archAt, archPlate, block, panel, type Seg, shifted, spot, STONE, TIMBER, tint } from './houseParts';
import { doorSide } from './loggia';
import type { MeshBuilder, V3 } from './meshBuilder';
import { bays } from './porch';

/** Kde v přízemí pracuje řemeslník, když má dům lodžii nebo podloubí: pod střechou místo venku před domem. */
export type Workplace =
  /** Zeď uvnitř přízemní lodžie na čtverci x, y; out je strana, kterou se lodžie otevírá ven. */
  | { kind: 'lodzie'; wall: Seg; x: number; y: number; out: number }
  /** Výklenek ve zdi za podloubím, aby průchod zůstal volný. */
  | { kind: 'podloubi'; wall: Seg };

/** Polovina šířky výklenku a jeho hloubka. */
const HALF = 0.23;
const DEEP = 0.34;

/** Podlaha lodžie v přízemí nad podlahou domu, stejná jako v cutRoom. */
export const LOGGIA_FLOOR = 0.05;

/** segs jsou zdi přízemí, passage zdi za podloubím, kde smí být výklenek; room je potřebná délka zdi. */
export function workplaceOf(w: World, plan: HousePlan, segs: Seg[], passage: Seg[], room: number): Workplace | null {
  let best: Workplace | null = null;
  let top = -Infinity;
  const inner = segs.filter((s) => s.cut).map((wall) => {
    const [x, y] = [wall.x + SIDES[wall.d]![0], wall.y + SIDES[wall.d]![1]];
    return { wall, x, y, door: doorSide(w, x, y, 0) === (wall.d + 2) % 4 };
  });
  for (const { wall, x, y, door } of inner) {
    if (wall.len < room) continue;
    // Dílna smí zabrat zeď s dveřmi, jen když se do domu dostane i jinudy.
    if (door && !plan.door && !inner.some((o) => o.door && o.wall !== wall)) continue;
    const outs = [0, 1, 2, 3].filter((d) => !housesMeet(w, x, y, SIDES[d]![0], SIDES[d]![1], 0) && w.isLand(x + SIDES[d]![0], y + SIDES[d]![1]) && !w.structureAt(x + SIDES[d]![0], y + SIDES[d]![1]));
    if (outs.length === 0) continue;
    const facing = outs.includes(wall.d);
    // Proti otvoru je dílna nejlíp vidět; v přízemí věže i dvora poslouží každá zeď.
    const score = (facing ? 2 : 0) - (door ? 1 : 0) + (plan.door && outs.includes(plan.door.d) ? 0.5 : 0) - (wall.d === 3 ? 0.2 : 0);
    if (score > top) { top = score; best = { kind: 'lodzie', wall, x, y, out: facing ? wall.d : outs.includes(plan.door?.d ?? -1) ? plan.door!.d : outs[0]! }; }
  }
  if (best) return best;
  const wall = workWall(w, plan, passage.filter((s) => s.len >= 2 * HALF + 0.1));
  return wall && { kind: 'podloubi', wall };
}

/** Zeď lodžie jako pracoviště: vybavení stojí na její podlaze, ne na terénu pod domem. */
export const loggiaWall = (s: Seg, base: number): Seg => ({ ...s, floor: base + LOGGIA_FLOOR });

/** Otevřený výklenek pro dílnu; draw dokreslí zeď vedle něj. Vrací jeho zadní stěnu, u které se pracuje. */
export function workNook(m: MeshBuilder, s: Seg, base: number, h: number, c: THREE.Color, pointed: boolean, draw: (part: Seg) => void): Seg {
  // Výklenek je proti oblouku, ne za pilířem.
  const u = Math.max(HALF + 0.04, s.len / 2 / bays(s.len));
  const [u0, u1] = [u - HALF, u + HALF];
  const shape = pointed ? 'pointed' : 'round';
  const top = base + Math.min(h - 0.07, 0.66);
  const spring = top - archAt(shape, 0) * 2 * HALF;
  const floor = base + 0.014;
  for (const [a, b, left] of [[0, u0, true], [u1, s.len, false]] as const) draw({ ...shifted(s, a, b, 0), ends: left ? [s.ends[0], false] : [false, s.ends[1]] });
  archPlate(m, s, u0, u1, spring, base + h, -0.06, 0, shape, c);
  for (const [a, b] of [[u0 - 0.035, u0], [u1, u1 + 0.035]] as const) {
    block(m, s, a, b, 0, 0.012, base, spring, tint(STONE, 1.05));
    block(m, s, a - 0.006, b + 0.006, 0, 0.018, spring - 0.025, spring, STONE);
  }
  const back = { ...shifted(s, u0, u1, -DEEP), floor };
  const both = (a: V3, b: V3, d: V3, e: V3, col: THREE.Color): void => { m.quad(a, b, d, e, col); m.quad(e, d, b, a, col); };
  panel(m, back, 0, back.len, floor, top, 0, tint(c, 0.92));
  for (const v of [u0, u1]) both(spot(s, v, floor), spot(s, v, floor, -DEEP), spot(s, v, top, -DEEP), spot(s, v, top), tint(c, 0.84));
  both(spot(s, u0, top), spot(s, u1, top), spot(s, u1, top, -DEEP), spot(s, u0, top, -DEEP), tint(TIMBER, 1.1));
  both(spot(s, u0, floor), spot(s, u1, floor), spot(s, u1, floor, -DEEP), spot(s, u0, floor, -DEEP), tint(STONE, 0.86));
  return back;
}

/** Zeď patra nad lodžií s dílnou, na kterou patří vývěsní štít. */
export const signWall = (w: World, place: Workplace, upper: Seg[]): Seg | undefined => (place.kind === 'lodzie' && !cutAt(w, place.x, place.y, 1) ? upper.find((s) => s.x === place.x && s.y === place.y && s.d === place.out && !s.party && s.len > 0.45) : undefined);
