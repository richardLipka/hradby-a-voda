import type { Seg } from './houseParts';
import { ARCADE_DEPTH, spot } from './houseParts';
import { SIDES } from '../sim/houses';

/**
 * Jak arkáda končí na obou stranách svého kusu zdi (0 vlevo, 1 vpravo při pohledu zvenku), souřadnice jdou podél zdi.
 * Ve vnitřním rohu se přední hrana zastaví o sousední arkádu a na vypuklém rohu ho obejde; obě se potkají na úhlopříčce.
 */
export interface ArcadeEnds {
  /** Kam sahá podlaha a střecha u zdi, kam na předním okraji a kam sloupky se zábradlím; ve vnitřním rohu mají obě arkády společný sloupek. */
  back: [number, number];
  edge: [number, number];
  front: [number, number];
  /** Arkáda tu končí ve vzduchu a potřebuje zábradlí i z boku. */
  open: [boolean, boolean];
  /** Vedle je jiná výška, šikmá stříška tu proto má bok. */
  cap: [boolean, boolean];
}
/** Druh konce: rovně dál, o kolik přesahuje zeď, zda se potkává s arkádou za rohem. */
export interface End { kind: 'flat' | 'inner' | 'outer' | 'wall' | 'open'; /** O kolik zeď pokračuje za kusem. */ ext: number; cap: boolean }

/** Tloušťka sloupku. */
const POST = 0.04;
export function endsFrom(len: number, left: End, right: End): ArcadeEnds {
  const edge = (e: End): number => e.ext + (e.kind === 'outer' ? ARCADE_DEPTH : e.kind === 'inner' ? -ARCADE_DEPTH : 0);
  const front = (e: End): number => edge(e) + (e.kind === 'inner' ? POST : 0);
  return {
    back: [-left.ext, len + right.ext], edge: [-edge(left), len + edge(right)], front: [-front(left), len + front(right)],
    open: [left.kind === 'open', right.kind === 'open'], cap: [left.cap || left.kind === 'open', right.cap || right.kind === 'open'],
  };
}

/** Kratší kus zdi než tohle arkádu sám nemá; patří k sousednímu čtverci za rohem. */
export const ARCADE_MIN = 0.45;

/**
 * Najde, co je za koncem kusu zdi. level(o) vrací výšku, ve které arkáda kusu o v tomhle podlaží končí, nebo null, když žádnou nemá.
 * Null na výstupu: zeď domu tu nepokračuje, stojí tu jiný dům nebo kostel.
 */
export function endOf(all: Seg[], s: Seg, right: boolean, level: (o: Seg) => number | null): End | null {
  const near = (a: number[], b: number[]): boolean => Math.abs(a[0]! - b[0]!) + Math.abs(a[2]! - b[2]!) < 1e-3;
  const after = (o: Seg): Seg | undefined => { const p = spot(o, right ? o.len : 0, 0); return all.find((q) => q !== o && !q.party && q.d % 2 === o.d % 2 && q.d === o.d && near(spot(q, right ? 0 : q.len, 0), p)) ?? all.find((q) => q !== o && !q.party && q.d % 2 !== o.d % 2 && near(spot(q, right ? 0 : q.len, 0), p)); };
  const mine = level(s);
  let ext = 0;
  let cur = s;
  for (let i = 0; i < 4; i++) {
    const next = after(cur);
    if (!next) return null;
    if (next.d === s.d) {
      const there = level(next);
      if (there !== null) return { kind: 'flat', ext, cap: there !== mine };
      if (next.len > ARCADE_MIN) return { kind: 'open', ext, cap: true };
      ext += next.len;
      cur = next;
      continue;
    }
    let other: Seg | undefined = next;
    while (other && other.d === next.d && other.len <= ARCADE_MIN) other = after(other);
    // Za rohem je jen krátký kousek zdi a dál pokračuje jiný dům.
    if (!other) return null;
    const there = other.d === next.d ? level(other) : null;
    const [nx, nz] = SIDES[s.d]!;
    const [tx, tz] = right ? [nz, -nx] : [-nz, nx];
    const convex = SIDES[next.d]![0] === tx && SIDES[next.d]![1] === tz;
    if (there === null) return { kind: convex ? 'open' : 'wall', ext, cap: false };
    return { kind: convex ? 'outer' : 'inner', ext, cap: there !== mine };
  }
  return null;
}
