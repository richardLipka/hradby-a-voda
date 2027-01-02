import { DIRS, LEVEL_H, MAX_WALK_STEP } from './constants';
import { footMiddle, gateSize, groupBase, hasWalk, isPassage, isTower, isWaterGate, links, towerFace, towerTop, walkHeight, walkReach } from './walls';
import { floorNear, houseHeight, houseStyle } from './houses';
import type { Structure, World } from './world';

/** Padací most přes jeden čtverec: size 0 ve výšce terénu, 1 ve výšce ochozu; dir 0 vede od západu na východ, 1 od severu na jih. */
export const BRIDGES = ['ve výšce terénu', 've výšce ochozu'] as const;

export interface BridgeEnd {
  /** Výška mostovky na tomhle konci. */
  h: number;
  /** Stavba, o kterou se most opírá. */
  solid: Structure | null;
  /** Kam až od hrany čtverce sahá mostovka (u stavby k její stěně, na svahu k břehu). */
  reach: number;
  /** Horní most: stavba tu ční nad mostovku nebo nad protější konec, takže se na ni dá zavěsit. */
  anchor?: boolean;
}
export interface Span { a: BridgeEnd; b: BridgeEnd }

/** Vede most s natočením dir ve směru d? */
export const along = (dir: number, d: number): boolean => d % 4 === dir * 2;

/** Soused ve směru d je most, který sem míří. */
export function bridgeAt(w: World, x: number, y: number, d: number, size: number): Structure | null {
  if (d % 2 === 1) return null;
  const [dx, dy] = DIRS[d]!;
  const s = w.structureAt(x + dx, y + dy);
  return s?.type === 'bridge' && s.size === size && along(s.dir, d) ? s : null;
}

/** Konec mostu ležícího za hranou čtverce x, y ve směru d. */
export function endToward(w: World, x: number, y: number, d: number, size: number): BridgeEnd | null {
  const s = bridgeAt(w, x, y, d, size);
  if (!s) return null;
  const [dx, dy] = DIRS[d]!;
  const span = spanOf(w, x + dx, y + dy, s.size, s.dir);
  return span && (d < 4 ? span.a : span.b);
}

/** Oba konce mostu, nebo null, když mu chybí opora nebo by byl moc strmý. a je západní či severní. */
export function spanOf(w: World, x: number, y: number, size: number, dir: number): Span | null {
  const d = dir * 2;
  const a = size === 1 ? upperEnd(w, x, y, d + 4) : groundEnd(w, x, y, d + 4);
  const b = size === 1 ? upperEnd(w, x, y, d) : groundEnd(w, x, y, d);
  if (!a || !b) return null;
  if (size === 1) {
    // Věž dveře přizpůsobí hradbě na druhém konci; dvě věže se sejdou na nižší z obou.
    // Dům má dveře jen v podlaze některého patra, druhý konec se mu přizpůsobí nebo most mírně stoupá.
    const at = (k: number): [number, number] => [x + DIRS[k]![0], y + DIRS[k]![1]];
    for (const [e, o, k] of [[a, b, d + 4], [b, a, d]] as const) if (isHouse(e.solid!)) e.h = floorNear(w, ...at(k), isTower(o.solid!) ? -Infinity : o.h);
    const ta = isTower(a.solid!);
    const tb = isTower(b.solid!);
    if (ta && tb) a.h = b.h = Math.min(a.h, b.h);
    else if (ta) a.h = b.h;
    else if (tb) b.h = a.h;
    // Aspoň na jedné straně musí být něco vyššího, na čem most visí.
    [[a, b, d + 4], [b, a, d]].forEach((p) => {
      const [e, other, k] = p as [BridgeEnd, BridgeEnd, number];
      const [nx, ny] = [x + DIRS[k]![0], y + DIRS[k]![1]];
      e.anchor = (isTower(e.solid!) ? towerTop(w, nx, ny) : isHouse(e.solid!) ? groupBase(w, nx, ny) + houseHeight(w, e.solid!) : e.h) >= other.h + 0.2;
    });
    // Z dřevěného ochozu nese most vlastní dřevěný rám.
    if (!a.anchor && !b.anchor) for (const e of [a, b]) e.anchor = e.solid!.gallery === true;
    if (!a.anchor && !b.anchor) return null;
  }
  return Math.abs(a.h - b.h) > MAX_WALK_STEP * LEVEL_H + 1e-9 ? null : { a, b };
}

const isHouse = (s: Structure): boolean => s.type === 'house';

function upperEnd(w: World, x: number, y: number, d: number): BridgeEnd | null {
  const [dx, dy] = DIRS[d]!;
  const nx = x + dx;
  const ny = y + dy;
  const s = w.structureAt(nx, ny);
  // Do domu vede horní most nejníž do prvního patra.
  if (s?.type === 'house') return s.ruined || s.house!.floors.length < 2 ? null : { h: walkHeightOfHouse(w, nx, ny), solid: s, reach: houseStyle(w, s).inset };
  if (!s || s.type === 'bridge' || !hasWalk(s) || (isWaterGate(s) && isPassage(s))) return null;
  const rule = w.rules.walls[s.kind]!;
  const wall = links(w, nx, ny).some((on, k) => { const o = w.structureAt(nx + DIRS[k]![0], ny + DIRS[k]![1]); return on && !isTower(o!) && hasWalk(o) && !(isWaterGate(o!) && isPassage(o!)); });
  const h = isTower(s) && !wall ? groupBase(w, nx, ny) + rule.heights[1] * LEVEL_H : walkHeight(w, nx, ny);
  const lengthwise = isPassage(s) && (s.dir === 0) === (dx !== 0);
  const face = isTower(s) ? towerFace(w, s, (d + 4) % 8) : lengthwise ? 0.5 : isPassage(s) ? Math.max(gateSize(rule, s).depth, s.gallery ? walkReach(w, nx, ny, (d + 4) % 8) : 0) : s.type === 'wall' ? walkReach(w, nx, ny, (d + 4) % 8) : walkReach(w, nx, ny, (d + 4) % 8);
  return { h, solid: s, reach: 0.5 - face };
}

const walkHeightOfHouse = (w: World, x: number, y: number): number => floorNear(w, x, y, -Infinity);

function groundEnd(w: World, x: number, y: number, d: number): BridgeEnd | null {
  const [dx, dy] = DIRS[d]!;
  const nx = x + dx;
  const ny = y + dy;
  const s = w.structureAt(nx, ny);
  if (s?.type === 'house' && !s.ruined) return { h: groupBase(w, nx, ny), solid: s, reach: houseStyle(w, s).inset };
  if (s && s.type !== 'house' && s.type !== 'bridge') {
    const rule = w.rules.walls[s.kind]!;
    const face = isTower(s) ? towerFace(w, s, (d + 4) % 8) : isPassage(s) ? gateSize(rule, s).depth : rule.widths[s.thick]! / 2;
    return { h: footMiddle(w, nx, ny), solid: s, reach: 0.5 - face };
  }
  if (w.viaductAt(nx, ny)) return null; // velký most má vlastní padací díl
  // Volný terén: mostovka se natáhne po svahu až tam, kde břeh dosáhne své výšky.
  const at = (t: number): number => w.ground(x + 0.5 + dx * (0.5 + t), y + 0.5 + dy * (0.5 + t));
  let h = -Infinity;
  for (let i = 0; i <= 10; i++) h = Math.max(h, at(i / 10));
  let reach = 0;
  while (reach < 1 && at(reach) < h - 0.02) reach += 0.1;
  return { h, solid: null, reach: Math.min(1, reach) };
}

/** Sklápí se kolem konce, kde je o co ho zavěsit: brána, věž, hradba. */
export function hingeAtA(s: Span): boolean {
  const weight = (e: BridgeEnd): number => (!e.solid ? 0 : (e.anchor ? 10 : 0) + (e.solid.type === 'gate' ? 3 : e.solid.type === 'tower' ? 2 : 1));
  return weight(s.a) >= weight(s.b);
}

/** Vede odtud most na zemi přes příkop k průjezdu brány? */
function toGate(w: World, x: number, y: number, dir: number): boolean {
  const span = spanOf(w, x, y, 0, dir);
  const gate = span && [span.a, span.b].some((e) => e.solid && isPassage(e.solid) && !isWaterGate(e.solid) && e.solid.dir !== dir);
  return gate === true && w.ground(x + 0.5, y + 0.5) < Math.min(span!.a.h, span!.b.h) - 0.1;
}
/** Výška a natočení mostu podle okolí: před bránou přes příkop na zemi, mezi dvěma ochozy nahoře, jinak na zemi. */
export function bridgeFit(w: World, x: number, y: number, dir?: number): { size: number; dir: number } {
  const dirs = dir === undefined ? [0, 1] : [dir];
  const low = dirs.find((d) => toGate(w, x, y, d));
  if (low !== undefined) return { size: 0, dir: low };
  const high = dirs.find((d) => spanOf(w, x, y, 1, d));
  if (high !== undefined) return { size: 1, dir: high };
  return { size: 0, dir: dir ?? bridgeDir(w, x, y, 0) };
}
/** Proč tu most stát nemůže. */
export function bridgeProblem(w: World, x: number, y: number, size: number, dir: number): string {
  if (spanOf(w, x, y, size, dir)) return 'Most sem nejde, místo je obsazené.';
  if (size === 0) return 'Sem se padací most nevejde. Oba konce musí ležet skoro stejně vysoko.';
  const low = [dir, 1 - dir].some((d) => spanOf(w, x, y, 0, d));
  return `Horní most potřebuje z obou stran ochoz nebo věž a aspoň na jedné straně něco, na čem bude viset: věž, bránu, vyšší hradbu nebo dřevěný ochoz s vlastním rámem.${low ? ' Na zemi by tu most stát mohl, vyber výšku „na zemi“ nebo „samo“.' : ''}`;
}

/** Natočení mostu podle okolí: nahoře mezi dvě opory, dole k bráně nebo od břehu k břehu. */
export function bridgeDir(w: World, x: number, y: number, size: number): number {
  if (size === 1) return spanOf(w, x, y, 1, 0) || !spanOf(w, x, y, 1, 1) ? 0 : 1;
  const score = (dir: number): number => {
    const span = spanOf(w, x, y, 0, dir);
    if (!span) return -Infinity;
    const end = (e: BridgeEnd): number => {
      const s = e.solid;
      if (!s) return 0;
      if (isPassage(s)) return s.dir !== dir ? 20 : -20;
      return isTower(s) || isHouse(s) ? 5 : -20;
    };
    return Math.min(span.a.h, span.b.h) + end(span.a) + end(span.b);
  };
  return score(1) > score(0) ? 1 : 0;
}
