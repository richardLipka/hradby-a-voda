import { CENTER, clutterProblem, itemRule, openGround, SLOTS } from './clutter';
import { SIDES } from './houses';
import { roadAt } from './roads';
import type { ClutterRule, Land, Rules } from './rules';
import type { World } from './world';

/**
 * Tábor: zástavba z plátna. Stany jsou v mapě uložené jako vybavení uprostřed čtverce, ale staví se nástrojem Dům.
 * Kolem nich samo přibývá táborové vybavení; je to obyčejné vybavení, takže jde mazat po kusech, a se zbouraným stanem zmizí.
 */
export type Camp = 'gotika' | 'arab';
export const CAMPS: Record<Camp, { name: string; land: Land; first: string }> = {
  gotika: { name: 'Gotický tábor', land: 'evropa', first: 'stan_gotika' },
  arab: { name: 'Islámský tábor', land: 'poust', first: 'stan_arab' },
};
export const tentsOf = (rules: Rules, camp: Camp): [string, ClutterRule][] => Object.entries(rules.clutter.items).filter(([, r]) => r.tent && r.lands.includes(CAMPS[camp].land));
/** Kam až dosáhne úklid nebo přidání vybavení jediným kliknutím. */
const CLICK = 2;
export const isGear = (w: World, kind: string): boolean => itemRule(w, kind)?.camp !== undefined;

/** Stan na čtverci: druh a místo. */
export function tentAt(w: World, t: number): { kind: string; slot: number } | null {
  if (w.clutter.size > 0) for (let s = CENTER; s < SLOTS; s++) { const kind = w.clutter.get(t * SLOTS + s); if (kind && itemRule(w, kind)?.tent) return { kind, slot: s }; }
  return null;
}
/** Kterým směrem (pořadí SIDES) se natočený stan prodlužuje: dlouhý dopředu, přístřešek do strany. */
export const runOf = (rule: ClutterRule, slot: number): number => (slot - CENTER + (rule.tent === 'line' ? 1 : 0)) % 4;
/** Navazuje stan na souseda na straně d? */
export const tentsMeet = (rule: ClutterRule, slot: number, other: number, d: number): boolean => rule.tent === 'any' || (slot === other && runOf(rule, slot) % 2 === d % 2);

const next = (w: World, t: number, d: number): number => { const [x, y] = [(t % w.w) + SIDES[d]![0], Math.floor(t / w.w) + SIDES[d]![1]]; return w.isLand(x, y) ? w.tile(x, y) : -1; };

/** Natočení nových stanů: podél vybrané plochy, jediný stan se připojí k sousedovi téhož druhu. */
export function slotFor(w: World, tiles: readonly number[], kind: string): number {
  const rule = itemRule(w, kind)!;
  if (rule.tent === 'any' || tiles.length === 0) return CENTER;
  if (tiles.length === 1) for (let d = 0; d < 4; d++) { const n = next(w, tiles[0]!, d); const o = n < 0 ? null : tentAt(w, n); if (o?.kind === kind && runOf(rule, o.slot) % 2 === d % 2) return o.slot; }
  const [xs, ys] = [tiles.map((t) => t % w.w), tiles.map((t) => Math.floor(t / w.w))];
  const wide = Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys);
  // Dlouhý stan míří vchodem na jih nebo na východ, přístřešek je otevřený na jih nebo na západ.
  return rule.tent === 'line' ? (wide ? CENTER + 3 : CENTER) : wide || tiles.length === 1 ? CENTER : CENTER + 1;
}
/** Proč na čtverci stan stát nemůže; null = může. */
export function pitchProblem(w: World, t: number, kind: string, slot: number): string | null {
  const old = tentAt(w, t);
  if (old?.kind === kind && old.slot === slot) return 'Tenhle stan tu už stojí.';
  const no = clutterProblem(w, kind, t % w.w, Math.floor(t / w.w), slot);
  if (no) return no;
  for (let s = CENTER; s < SLOTS; s++) { const k = w.clutter.get(t * SLOTS + s); if (k && !isGear(w, k) && !itemRule(w, k)?.tent) return 'Uprostřed už něco stojí.'; }
  return null;
}
/** Postaví stany. turn = natočení po čtvrtinách, null = samo. Vrací důvod, když se nepostavil žádný. */
export function pitch(w: World, tiles: readonly number[], kind: string, turn: number | null, gear: boolean): string | null {
  const rule = itemRule(w, kind);
  if (!rule?.tent) return 'Takový stan neznám.';
  const slot = turn === null ? slotFor(w, tiles, kind) : rule.tent === 'any' ? CENTER : CENTER + (turn % 4);
  let why: string | null = null;
  const fresh: number[] = [];
  let changed = false;
  for (const t of tiles) {
    const no = pitchProblem(w, t, kind, slot);
    if (no) { why = no; continue; }
    const old = tentAt(w, t);
    // Táborové vybavení stanu ustoupí, ostatní věci ne.
    const here = [...Array(SLOTS).keys()].flatMap((s) => { const k = w.clutter.get(t * SLOTS + s); return k ? [{ s, k }] : []; });
    for (const { s, k } of here) if (s >= CENTER || isGear(w, k)) w.clutter.delete(t * SLOTS + s);
    w.clutter.set(t * SLOTS + slot, kind);
    changed = true;
    if (!old) fresh.push(t);
  }
  if (!changed) return why ?? 'Tady stan stát nemůže.';
  if (gear) dress(w, fresh, rule.lands.length === 1 ? rule.lands[0]! : null);
  w.rev.clutter++;
  return null;
}
/** Otočí jediný stan na čtverci o čtvrtinu. */
export function turnTent(w: World, t: number): string | null {
  const old = tentAt(w, t);
  if (!old) return 'Tady žádný stan není.';
  if (itemRule(w, old.kind)!.tent === 'any') return 'Tenhle stan má vchod sám podle cesty.';
  w.clutter.delete(t * SLOTS + old.slot);
  w.clutter.set(t * SLOTS + CENTER + ((old.slot - CENTER + 1) % 4), old.kind);
  w.rev.clutter++;
  return null;
}
/** Zbourá stany a uklidí vybavení, které u žádného dalšího stanu nestojí. */
export function strike(w: World, tiles: readonly number[]): string | null {
  const gone = tiles.filter((t) => { const o = tentAt(w, t); return o !== null && w.clutter.delete(t * SLOTS + o.slot); });
  if (gone.length === 0) return 'Tady žádný stan není.';
  for (const t of reach(w, gone, 2, true)) tidyTile(w, t, (s) => !(s < CENTER ? tentNear(w, t, 1) : tentNear(w, t, 2)));
  w.rev.clutter++;
  return null;
}
/** Uklidí táborové vybavení, stany nechá stát. Jediný čtverec platí i s okolím. */
export function tidy(w: World, tiles: readonly number[]): string | null {
  if (tiles.length === 1) tiles = reach(w, tiles, CLICK);
  const n = tiles.reduce((sum, t) => sum + tidyTile(w, t, () => true), 0);
  if (n === 0) return 'Žádné táborové vybavení tu není.';
  w.rev.clutter++;
  return null;
}
/** Přidá vybavení kolem stanů na vybraných čtvercích a do volných míst mezi nimi. */
export function equip(w: World, tiles: readonly number[], land: Land | null): string | null {
  if (tiles.length === 1) tiles = reach(w, tiles, CLICK);
  const n = w.clutter.size;
  const tents = new Set(tiles.filter((t) => tentAt(w, t)));
  for (const t of tiles) for (let d = 0; d < 4; d++) { const o = next(w, t, d); if (o >= 0 && tentAt(w, o)) tents.add(o); }
  if (tents.size === 0) return 'Vybavení přibývá jen kolem stanů, nejdřív nějaký postav.';
  dress(w, [...tents].sort((a, b) => a - b), land, new Set(tiles));
  if (w.clutter.size === n) return 'Kolem stanů už není volné místo.';
  w.rev.clutter++;
  return null;
}

function tidyTile(w: World, t: number, gone: (slot: number) => boolean): number {
  let n = 0;
  for (let s = 0; s < SLOTS; s++) { const k = w.clutter.get(t * SLOTS + s); if (k && isGear(w, k) && gone(s)) { w.clutter.delete(t * SLOTS + s); n++; } }
  return n;
}
/** Čtverce do vzdálenosti r od vybraných; steps = počítají se kroky přes strany, jinak i přes roh. */
function reach(w: World, tiles: readonly number[], r: number, steps = false): number[] {
  const out = new Set<number>();
  for (const t of tiles) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (steps && Math.abs(i) + Math.abs(j) > r) continue; const [x, y] = [(t % w.w) + i, Math.floor(t / w.w) + j]; if (w.isLand(x, y)) out.add(w.tile(x, y)); }
  return [...out].sort((a, b) => a - b);
}
const tentNear = (w: World, t: number, r: number): boolean => reach(w, [t], r, true).some((o) => tentAt(w, o) !== null);

/** Rozestaví vybavení kolem nových stanů. only = jen na tyhle čtverce. */
function dress(w: World, tents: readonly number[], land: Land | null, only: ReadonlySet<number> | null = null): void {
  const { rng } = w;
  const chance = (p: number): boolean => rng.range(0, 1) < p;
  const centre = (t: number): string | null => { for (let s = CENTER; s < SLOTS; s++) { const k = w.clutter.get(t * SLOTS + s); if (k) return k; } return null; };
  const free = (t: number): boolean => { const [x, y] = [t % w.w, Math.floor(t / w.w)]; return (!only || only.has(t)) && !tentAt(w, t) && openGround(w, x, y) && !roadAt(w, x, y) && !w.fields[t] && w.depthAt(x + 0.5, y + 0.5) <= 0; };
  const around = (t: number, r: number): string[] => reach(w, [t], r).flatMap((o) => { const k = centre(o); return k ? [k] : []; });
  const choose = (place: 'side' | 'center', l: Land, ok: (k: string, r: ClutterRule) => boolean): string | null => {
    const list = Object.entries(w.rules.clutter.items).filter(([k, r]) => r.camp && r.place === place && (r.camp[l] ?? 0) > 0 && ok(k, r));
    let pick = rng.range(0, 1) * list.reduce((n, [, r]) => n + r.camp![l]!, 0);
    for (const [k, r] of list) { pick -= r.camp![l]!; if (pick <= 0) return k; }
    return null;
  };
  const landOf = (t: number): Land => { const k = tentAt(w, t); const own = k ? itemRule(w, k.kind)!.lands : []; return own.length === 1 ? own[0]! : land ?? campAround(w, t); };
  const order = [...tents];
  for (let i = order.length - 1; i > 0; i--) { const j = rng.int(i + 1); [order[i], order[j]] = [order[j]!, order[i]!]; }
  for (const t of order) {
    const l = landOf(t);
    const me = tentAt(w, t)!;
    const rule = itemRule(w, me.kind)!;
    for (let d = 0; d < 4; d++) {
      const n = next(w, t, d);
      if (n < 0 || !free(n)) continue;
      // Před vchodem zůstane volno.
      const door = rule.tent === 'any' ? d === 1 : rule.tent === 'line' ? runOf(rule, me.slot) % 2 === d % 2 : (me.slot - CENTER + 1) % 4 === d;
      const slot = (d + 2) % 4;
      const busy = [0, 1, 2, 3].filter((s) => w.clutter.has(n * SLOTS + s)).length;
      if (!door && busy < 2 && !w.clutter.has(n * SLOTS + slot) && chance(0.55)) { const k = choose('side', l, () => true); if (k && !clutterProblem(w, k, n % w.w, Math.floor(n / w.w), slot)) w.clutter.set(n * SLOTS + slot, k); }
      // Do prostoru mezi stany oheň, a kde už je, něco dalšího.
      const far = next(w, n, d);
      for (const c of [n, far]) {
        if (c < 0 || !free(c) || centre(c) || (c === n && door) || !chance(0.4) || around(c, 1).some((k) => isGear(w, k))) continue;
        const near = around(c, 3);
        const fire = near.some((k) => itemRule(w, k)?.hot);
        const k = choose('center', l, (id, r) => (fire ? !r.hot : r.hot === true) && !near.includes(id));
        if (k && !clutterProblem(w, k, c % w.w, Math.floor(c / w.w), CENTER)) w.clutter.set(c * SLOTS + CENTER + rng.int(4), k);
      }
    }
  }
}
/** Z jakého tábora je okolí: u společných stanů rozhodnou ty ostatní. */
function campAround(w: World, t: number): Land {
  for (const o of reach(w, [t], 4)) { const k = tentAt(w, o); const l = k ? itemRule(w, k.kind)!.lands : []; if (l.length === 1) return l[0]!; }
  return 'evropa';
}
