import { SIDES } from './houses';
import { BIG_R, crestMiddle, gateSize, hasRoof, hasWalk, isPassage, isTower, isWaterGate, links, riseOf, TOWER_R, towerTop, walkHalf, walkReach } from './walls';
import { innerToward, laneSide } from './innerWalk';
import { climbProblem } from './climbs';
import { roofClimbProblem } from './roofClimbs';
import type { World } from './world';

/** Místa pro ohně na hradbách: u zábradlí ochozu, na bráně a na plošině věže. Místo d je strana čtverce v pořadí SIDES. */

/** Proč na stranu d ochozu věc nepatří, nebo null. Bez druhu se myslí oheň. */
export function rampartProblem(w: World, x: number, y: number, d: number, kind?: string): string | null {
  if (kind !== undefined && w.rules.clutter.items[kind]?.roof) return roofClimbProblem(w, x, y, d);
  if (kind !== undefined && w.rules.clutter.items[kind]?.climb) return climbProblem(w, x, y, d);
  const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
  if (!s || s.type === 'house' || s.type === 'bridge') return 'Tohle patří na hradbu, bránu nebo věž.';
  if (s.ruined) return 'Na troskách se hlídka nedrží.';
  if (isPassage(s) && isWaterGate(s)) return 'Na vrata vodní brány oheň nepatří.';
  if (!hasWalk(s)) return 'Tenká zeď nemá ochoz, na kterém by hlídka stála.';
  if (s.type !== 'wall' && hasRoof(w.rules.walls[s.kind]!, s) && (isTower(s) || s.size > 0)) return 'Pod střechu oheň nepatří. V nabídce stavby ji můžeš zrušit.';
  if (isTower(s)) return null;
  if (s.type === 'wall' && s.inner !== undefined && !innerToward(w, x, y, d * 2)) return 'Ochoz je za zdí z druhé strany.';
  if (s.type === 'gate' && s.gallery && laneSide(w, x, y, (d * 2 + 6) % 8) < 0) return 'Ochoz je za zdí z druhé strany.';
  const across = isPassage(s) ? (d % 2 === 0) === (s.dir === 0) : links(w, x, y)[d * 2];
  return across ? 'Tudy ochoz pokračuje, oheň by stál v cestě.' : null;
}

/** Kde oheň stojí a v jaké výšce; platí jen tam, kde rampartProblem vrátí null. */
export function rampartSpot(w: World, x: number, y: number, d: number): { x: number; z: number; h: number } {
  const s = w.structureAt(x, y)!;
  const rule = w.rules.walls[s.kind]!;
  const [dx, dy] = SIDES[d]!;
  const at = (off: number, h: number, mx = x + 0.5, mz = y + 0.5): { x: number; z: number; h: number } => ({ x: mx + dx * off, z: mz + dy * off, h });
  if (isTower(s)) {
    if (s.type === 'tower' && s.size === 2) {
      // Na velké věži má každý čtverec svou čtvrtinu plošiny.
      const [cx, cz] = [x - s.at[0] + 1, y - s.at[1] + 1];
      const q = BIG_R * 0.42;
      return at(0.13, towerTop(w, x, y), cx + (s.at[0] ? q : -q), cz + (s.at[1] ? q : -q));
    }
    return at(TOWER_R - 0.15, towerTop(w, x, y));
  }
  if (isPassage(s)) { const g = gateSize(rule, s); return at((s.gallery ? walkReach(w, x, y, d * 2) : g.depth) - 0.11, crestMiddle(w, x, y) + g.top); }
  return at((s.type === 'wall' || s.gallery ? walkReach(w, x, y, d * 2) : walkHalf(rule, s)) - 0.1, crestMiddle(w, x, y) + riseOf(rule, s.high));
}

/** Volná strana ochozu, která je nejblíž bodu (u, v) od středu čtverce; když žádná není, tak prostě nejbližší. */
export function rampartSide(w: World, x: number, y: number, u: number, v: number, kind?: string): number {
  const order = [0, 1, 2, 3].sort((a, b) => SIDES[b]![0] * u + SIDES[b]![1] * v - SIDES[a]![0] * u - SIDES[a]![1] * v);
  return order.find((d) => rampartProblem(w, x, y, d, kind) === null) ?? order[0]!;
}

/** Skupina, kterou náhodné vybavení rozestaví po hradbách. */
export const RAMPARTS = 'hradby';
/** Na kolikátém čtverci ochozu je další pochodeň. */
const EVERY = 3;
/** Rozestaví po ochozech v oblasti pochodně v pravidelných rozestupech a na věže a brány koše se šípy. */
export function lightRamparts(w: World, area: { x0: number; y0: number; x1: number; y1: number }, density: number): number {
  const items = Object.entries(w.rules.clutter.items).filter(([, r]) => r.rampart && !r.climb);
  const [basket, torch] = [items.find(([k]) => k.startsWith('kos'))?.[0], items.find(([k]) => k.startsWith('pochoden'))?.[0]];
  if (!basket || !torch) return 0;
  const step = Math.max(2, Math.round(EVERY / Math.max(0.3, density * 1.6)));
  let n = 0;
  for (let y = area.y0; y <= area.y1; y++) for (let x = area.x0; x <= area.x1; x++) {
    const t = w.tile(x, y);
    const s = w.isLand(x, y) ? w.structureAt(x, y) : null;
    if (!s || [0, 1, 2, 3].some((d) => w.clutter.has(t * 8 + d))) continue;
    const wall = s.type === 'wall';
    if (wall && (x + y) % step !== 0) continue;
    if (!wall && (s.at[0] !== 0 || s.at[1] !== 0) && isTower(s)) continue;
    const free = [0, 1, 2, 3].filter((d) => rampartProblem(w, x, y, d) === null);
    if (free.length === 0) continue;
    // Koš míří ven, tedy na stranu, kde není za hradbou dům.
    const built = (d: number): number => { let k = 0; for (let i = 1; i <= 6; i++) { const [a, b] = [x + SIDES[d]![0] * i, y + SIDES[d]![1] * i]; if (w.isLand(a, b) && w.structureAt(a, b)?.type === 'house') k += 7 - i; } return k; };
    const [out] = [...free].sort((a, b) => built(a) - built(b) || a - b);
    w.clutter.set(t * 8 + out!, wall && (x + y) % (step * 3) !== 0 ? torch : basket);
    n++;
  }
  return n;
}
