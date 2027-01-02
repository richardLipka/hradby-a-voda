import { DIRS } from './constants';
import { pierAt } from './edges';
import { armsOn, INNER_MID, innerShift, innerSide, laneSide } from './innerWalk';
import { hasWalk, isTower } from './walls';
import type { World } from './world';

/** Místo, kde na ochozu stojí jeden člověk; look je směr, kterým se dívá, když je jasný. */
export interface Post { x: number; y: number; look?: [number, number] }

/** Rozestup od středu čtverce podél zdi a napříč. */
const ALONG = 0.22;
const PAIR = [0.28, 0.14] as const;
/** Rozestup v řadách po třech na zemi a na ploché střeše, kde kraj zabírá zídka. */
const ROWS = { ground: 0.3, roof: 0.22 } as const;
/** Na zemi, na ochozu nebo mostě, na ploché střeše. */
export type Floor = 0 | 1 | 2;

const unit = (d: number): [number, number] => { const [a, b] = DIRS[(d + 16) % 8]!; const l = Math.hypot(a, b); return [a / l, b / l]; };

/**
 * Místa jednoho čtverce. Na zemi a na ploché střeše jich je devět ve třech řadách; první je uprostřed, aby jediný člověk stál tam.
 * Na užším ochozu tři podél zdi, na ochozu pro povoz šest, tři u každého kraje, na malé věži čtyři kolem poklopu a na velké tři na každém
 * jejím čtverci. Null = tady se místa nepočítají (průchod domem nebo bránou, most).
 */
export function postsAt(w: World, x: number, y: number, floor: Floor = 1): Post[] | null {
  if (floor !== 1) return rows(w, x, y, floor);
  const s = w.structureAt(x, y);
  if (!s || s.type === 'house' || s.type === 'bridge' || !hasWalk(s)) return null;
  const at = (dx: number, dy: number, look?: [number, number]): Post => ({ x: x + 0.5 + dx, y: y + 0.5 + dy, ...(look ? { look } : {}) });
  if (isTower(s)) {
    if (s.type !== 'tower' || s.size !== 2) return [at(0.15, -0.08), at(-0.08, 0.15), at(-0.15, -0.06), at(0.13, 0.15)];
    // Ke středu velké věže, aby nikdo nestál v cimbuří.
    const [cx, cy] = [s.at[0] === 0 ? 1 : -1, s.at[1] === 0 ? 1 : -1];
    return [at(0, cy * 0.3, [-cx, 0]), at(cx * 0.3, 0, [0, -cy]), at(cx * 0.06, cy * 0.06, [-cx, 0])];
  }
  const on = armsOn(w, x, y);
  const arms = on.flatMap((v, d) => (v ? [d] : []));
  if (s.thick === 2) {
    const [ax, ay] = unit(arms[0] ?? 0);
    return [-1, 1].flatMap((side) => [-1, 1, 0].map((k) => at(ax * PAIR[0] * k - ay * PAIR[1] * side, ay * PAIR[0] * k + ax * PAIR[1] * side, [-ay * side || 0, ax * side || 0])));
  }
  const [px, py] = innerShift(w, x, y);
  if (arms.length === 0) {
    const [ax, ay] = unit((s.inner ?? 2) + 2);
    return [-1, 1].map((k) => at(px + ax * 0.12 * k, py + ay * 0.12 * k));
  }
  // Dvě ramena, která svírají největší úhel; na každém jeden člověk.
  const turn = (a: number, b: number): number => Math.min((a - b + 8) % 8, (b - a + 8) % 8);
  let pair: [number, number] = [arms[0]!, arms[0]!];
  for (const a of arms) for (const b of arms) if (a < b && turn(a, b) > turn(...pair)) pair = [a, b];
  const step = (d: number, far: number): Post => {
    const side = s.type === 'gate' ? laneSide(w, x, y, d) : innerSide(w, x, y, d, on);
    const [nx, ny] = unit(d + 2 * side);
    const [gx, gy] = [DIRS[d]![0] + (side ? nx * INNER_MID : 0) - px, DIRS[d]![1] + (side ? ny * INNER_MID : 0) - py];
    const l = Math.hypot(gx, gy);
    return at(px + (gx / l) * far, py + (gy / l) * far, side ? [-nx || 0, -ny || 0] : undefined);
  };
  // Na konci hradby stojí oba na straně, kam zeď vede.
  return pair[0] === pair[1] ? [step(pair[0], 0), step(pair[0], 0.32)] : [step(pair[0], ALONG), step(pair[1], ALONG), step(pair[0], 0)];
}

/** Tři řady po třech; vynechá místa ve kmeni stromu, ve vodě a za hranou nábřeží. */
function rows(w: World, x: number, y: number, floor: Floor): Post[] | null {
  const t = w.tile(x, y);
  if (floor === 0 && (w.structureAt(x, y) || w.deckAt(x + 0.5, y + 0.5) !== null)) return null;
  const gap = floor === 0 ? ROWS.ground : ROWS.roof;
  const h = w.ground(x + 0.5, y + 0.5);
  const wet = w.depthAt(x + 0.5, y + 0.5);
  // Na prknech mola nezáleží na dně pod nimi.
  const pier = floor === 0 && pierAt(w, x, y) !== null;
  const good = (px: number, py: number): boolean => Math.abs(w.ground(px, py) - h) < 0.45 && w.depthAt(px, py) <= Math.max(0.1, wet)
    && w.trees[t]!.every((o) => Math.hypot(x + 0.5 + o.ox - px, y + 0.5 + o.oy - py) > 0.12);
  return ORDER.map(([a, b]): Post => ({ x: x + 0.5 + a * gap, y: y + 0.5 + b * gap })).filter((p, i) => i === 0 || floor !== 0 || pier || good(p.x, p.y));
}
const ORDER = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const;

/** Kolik míst na čtverci zabere jeden člověk; kůň jich potřebuje víc a stroj všechna. */
export const takes = (u: { mounted?: boolean; engine?: unknown; ship?: unknown }): number => (u.ship ? 0 : u.engine ? 9 : u.mounted ? 2.25 : 1);
/** Vejde se do uzlu s daným počtem míst ještě někdo, když už je v něm zabráno used míst? */
export const fits = (posts: number, used: number, mine: number): boolean => used === 0 ? posts > 0 : used + mine <= posts;
/** Vybere volné místo: určené, jinak nejbližší. Vyhne se místu, kde by se překrýval se soupeřem, a kůň nebo vedle koně i místu moc blízko. V klidu koně začínají v rozích, aby se jich vešlo víc; v boji (calm = false) každý zůstane co nejblíž tomu, kam došel. */
export function choosePost(posts: readonly (readonly [number, number])[], me: readonly [number, number], room: number, wish: number | undefined, others: readonly { at: readonly [number, number]; room: number; /** Místo vlastního člověka; null = soupeř. */ post: number | null | undefined }[], calm = true): number | undefined {
  const taken = new Set(others.map((o) => o.post));
  const mid = [0, 1].map((k) => posts.reduce((n, p) => n + p[k]!, 0) / Math.max(1, posts.length));
  const price = (i: number): number => {
    const p = posts[i]!;
    const tight = others.some((o) => { const at = typeof o.post === 'number' ? posts[o.post] ?? o.at : o.at; return Math.hypot(at[0] - p[0], at[1] - p[1]) < (o.post === null ? 0.2 : Math.max(room, o.room)); });
    return Math.hypot(p[0] - me[0], p[1] - me[1]) - (i === wish ? 9 : 0) + (tight ? 5 : 0) - (room > 0 && calm ? 6 * Math.hypot(p[0] - mid[0]!, p[1] - mid[1]!) : 0);
  };
  return posts.map((_, i) => ({ i, c: price(i) })).filter(({ i }) => !taken.has(i)).sort((a, b) => a.c - b.c || a.i - b.i)[0]?.i;
}
