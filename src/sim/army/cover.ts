import { DIRS } from '../constants';
import { type Home, homeAt, type Spot } from '../homes';
import { SIDES, unitBase } from '../houses';
import { ruinTop } from '../ruins';
import { armsOn, innerShift } from '../innerWalk';
import { BATTLEMENT, hasWalk, isTower, isWaterGate, towerTop, walkHalf, walkHeight, crestMiddle, riseOf } from '../walls';
import type { World } from '../world';
import type { Cover } from './field';

/** Čím se dá na rovném kousku mapy krýt a co překáží střele. Křivá síť se ptá na svých malých mapkách. */

const norm = (x: number, y: number): [number, number] => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** Zábrany na ochozu, věži nebo bráně. */
function onWall(w: World, x: number, y: number): Cover[] {
  const s = w.structureAt(x, y);
  if (!s || s.type === 'house' || s.type === 'bridge' || !hasWalk(s) || s.ruined) return [];
  const { parapet } = w.rules.walls[s.kind]!;
  const crown = parapet === 'merlons' ? 'cimburi' : parapet === 'rail' ? 'zabradli' : null;
  if (isTower(s)) return crown ? [{ kind: crown }] : [];
  const thin = s.thick === 0 && s.type === 'wall';
  const kind = thin ? (s.loops ? 'strilna' : s.crenel ? 'tenka' : 'zabradli') : crown;
  if (!kind || (s.type === 'gate' && isWaterGate(s))) return [];
  // Ochoz za zdí je z města otevřený, kryje jen zeď.
  if (s.inner !== undefined) { const [a, b] = innerShift(w, x, y); return [{ kind, dir: norm(-a || (DIRS[s.inner]![0] * -1), -b || (DIRS[s.inner]![1] * -1)) }]; }
  const arms = armsOn(w, x, y).flatMap((on, d) => (on ? [d % 4] : []));
  const lines = [...new Set(arms.length > 0 ? arms : s.type === 'gate' ? [s.dir === 0 ? 0 : 2] : [])];
  if (lines.length === 0) return [{ kind }];
  return lines.flatMap((d) => { const [a, b] = norm(...(DIRS[d] as [number, number])); return [{ kind, dir: [-b, a] as [number, number] }, { kind, dir: [b, -a] as [number, number] }]; });
}
/** Zídka nebo cimbuří kolem ploché střechy, jen na stranách, kde střecha končí. */
function onRoof(w: World, x: number, y: number, px: number, py: number): Cover[] {
  const home = homeAt(w, x, y);
  const h = home?.roof.get(w.tile(x, y));
  if (!home || h === undefined) return [];
  const { house } = w.structureAt(x, y)!;
  const rule = w.rules.houses.styles[house!.style]!;
  const kind = rule.look === 'castle' || rule.rank === 'castle' ? 'cimburi' : 'strecha';
  return SIDES.flatMap(([dx, dy]): Cover[] => {
    const next = w.isLand(x + dx, y + dy) ? home.roof.get(w.tile(x + dx, y + dy)) : undefined;
    if (next !== undefined && next > h - 0.05) return [];
    const gap = 0.5 - rule.inset - (px - x - 0.5) * dx - (py - y - 0.5) * dy;
    return [{ kind, dir: [dx, dy], gap: Math.max(0.1, Math.min(gap, 0.5)) }];
  });
}
/** Zábrany člověka, který stojí v bodě px, py čtverce x, y v daném patře. */
export function coversAt(w: World, x: number, y: number, floor: number, px = x + 0.5, py = y + 0.5): Cover[] {
  return floor === 2 ? onRoof(w, x, y, px, py) : floor === 1 ? onWall(w, x, y) : [];
}
/** Zábrany na místě v domě: sloupy lodžie, zábradlí balkonu, atika. */
export function coversOfSpot(s: Pick<Spot, 'kind' | 'd'>): Cover[] {
  if (s.kind === 'strecha' || s.kind === 'ochoz') return [{ kind: 'strecha' }];
  return [{ kind: s.kind === 'balkon' ? 'zabradli' : 'sloup', dir: [...SIDES[s.d]!] as [number, number] }];
}

/** Výška domu bez krovu a s ním. */
function houseTop(w: World, x: number, y: number, home: Home | null): number {
  const { house, ruined } = w.structureAt(x, y)!;
  if (ruined) return Math.max(w.ground(x + 0.5, y + 0.5) + 0.5, unitBase(w, x, y) + ruinTop(w.rules, house!));
  const flat = home?.roof.get(w.tile(x, y));
  return flat !== undefined ? flat + 0.02 : unitBase(w, x, y) + house!.floors.length * w.rules.houses.styles[house!.style]!.floorHeight + 0.25;
}
/** Jak vysoko v bodě sahá terén nebo stavba. Hradba překáží jen tak široká, jak opravdu je, ne na celém čtverci. */
export function obstacleAt(w: World, px: number, py: number): number {
  const [x, y] = [Math.floor(px), Math.floor(py)];
  if (!w.isLand(x, y)) return -Infinity;
  const ground = w.ground(px, py);
  const s = w.structureAt(x, y);
  if (!s || s.type === 'bridge') return ground;
  if (s.type === 'house') return Math.max(ground, houseTop(w, x, y, homeAt(w, x, y)));
  if (s.ruined) return ground + 0.4;
  if (isTower(s)) return towerTop(w, x, y) + 0.1;
  const rule = w.rules.walls[s.kind]!;
  const [fx, fy] = [px - x - 0.5, py - y - 0.5];
  const half = Math.max(rule.widths[s.thick]! / 2, s.gallery ? Math.min(0.12, walkHalf(rule, s)) : 0);
  const away = armsOn(w, x, y).reduce((best, on, d) => {
    if (!on) return best;
    const [a, b] = DIRS[d]!;
    const t = Math.min(0.5, Math.max(0, (fx * a + fy * b) / (a * a + b * b)));
    return Math.min(best, Math.hypot(fx - a * t, fy - b * t));
  }, Math.hypot(fx, fy));
  if (s.type === 'wall' && away > half + 0.03) return ground;
  const top = s.type === 'gate' && hasWalk(s) ? walkHeight(w, x, y) : crestMiddle(w, x, y) + riseOf(rule, s.high);
  return Math.max(ground, top + (s.high === BATTLEMENT ? 0 : 0.08));
}
