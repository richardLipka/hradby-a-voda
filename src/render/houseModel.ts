import * as THREE from 'three';
import { type Exit, exitsOf, houseCovers, inBody, isMasonry, NO_PLASTER, type Lean, SIDES, soleOf } from '../sim/houses';
import type { HouseMaterialRule, HouseStyleRule } from '../sim/rules';
import { roadTouch } from '../sim/roads';
import { isMiddle } from '../sim/viaducts';
import type { World } from '../sim/world';
import { hash, type MeshBuilder } from './meshBuilder';
import { churchModel, kasbahBand } from './church';
import { arcade, balcony, bayAt, block, doorway, hallGlass, oriel, panel, plainDoor, PLINTH, type Seg, segOf, shifted, shop, sign, spot, STONE, tallWindow, TIMBER, tint, variantOf, windowKind, windows, type WindowStyle } from './houseParts';
import { gateway, grandWindow, outerCorner, plankWall, quoins, shedTrim, wayEnd, type WayStyle, wayTunnel } from './gates';
import { houseRoof, terraceDoor } from './houseRoof';
import { porchModel, recessed } from './porch';
import { housePlan, isFlat, materialAt, planKey } from './housePlan';

/**
 * Dům přes libovolný počet čtverců. Nic z jeho vzhledu se neukládá: obrys každého podlaží se odvodí ze sousedů,
 * okna sedí na pevných místech čtverce (proto jsou nad sebou a ve stejných rozestupech) a střechu skládá houseRoof.ts.
 */

const CHAR = new THREE.Color('#6a5b4c');
const SHUTTERS = ['#5b7a55', '#7a3f33', '#4f6a80', '#8a6a3c'].map((c) => new THREE.Color(c));
/** Jak velký díl zděných městských domů bez zvolené barvy má omítku; ostatní ukazují zdivo. */
const PLASTERED = 0.55;

const DESERT = new THREE.Color('#dcbf91');

/** Obrys podlaží k po čtvercích; inset je vzdálenost volné zdi od kraje čtverce. */
export function outline(w: World, tiles: [number, number][], k: number, inset: number): Seg[] {
  const out: Seg[] = [];
  const line = [0, inset, 1 - inset, 1];
  for (const [x, y] of tiles) {
    if (w.structureAt(x, y)!.house!.floors.length <= k) continue;
    const full = (a: number, b: number): boolean => houseCovers(w, x, y, a - 1, b - 1, k);
    const own = (d: number): boolean => { const [dx, dy] = SIDES[d]!; return w.structureAt(x + dx, y + dy)!.house!.unit === w.structureAt(x, y)!.house!.unit; };
    SIDES.forEach(([nx, ny], d) => {
      for (let depth = 0; depth < 3; depth++) {
        const cell = (i: number): [number, number] => (nx !== 0 ? [depth, i] : [i, depth]);
        const edge = depth + nx + ny === 3 || depth + nx + ny === -1;
        // Přes hranu čtverce pokračuje buď vlastní dům, nebo cizí dům v řadě.
        const wall = (i: number): boolean => {
          const [a, b] = cell(i);
          return full(a, b) && (edge ? !own(d) : !full(a + nx, b + ny));
        };
        for (let i = 0; i < 3; i++) {
          if (!wall(i)) continue;
          const from = i;
          while (i < 2 && wall(i + 1)) i++;
          const at = line[nx + ny > 0 ? depth + 1 : depth]!;
          const [u0, u1] = [line[from]!, line[i + 1]!];
          const flip = d === 0 || d === 3; // při pohledu zvenku jde osa mapy opačně
          const start = flip ? u1 : u0;
          const ends: [boolean, boolean] = [from > 0, i < 2];
          out.push({ x, y, d, a: nx !== 0 ? [x + at, y + start] : [x + start, y + at], len: u1 - u0, mid: flip ? u1 - 0.5 : 0.5 - u0, party: edge, ends: flip ? [ends[1], ends[0]] : ends });
        }
      }
    });
  }
  return out;
}

/** Všechno, co ovlivňuje vzhled domu; podle toho se pozná, že se má složit znovu. */
export const houseKey = planKey;

/** Dům opřený o hradbu: zadní zeď se posune až k ní a boční se k ní prodlouží. */
function leaning(segs: Seg[], lean: Lean, inset: number): Seg[] {
  const [dx, dy] = SIDES[lean.d]!;
  const sign = dx + dy;
  return segs.map((s) => {
    if (s.d === lean.d) { const p = spot(s, 0, 0, inset + lean.reach); return { ...s, a: [p[0], p[2]] }; }
    if (s.d % 2 === lean.d % 2) return s;
    const even = s.d % 2 === 0;
    const line = even ? s.a[0] : s.a[1];
    const start = even ? s.a[1] : s.a[0];
    const flip = s.d === 0 || s.d === 3;
    let [lo, hi] = flip ? [start - s.len, start] : [start, start + s.len];
    const tile = even ? s.y : s.x;
    if (sign > 0 && Math.abs(hi - (tile + 1 - inset)) < 1e-6) hi = tile + 1 + lean.reach;
    if (sign < 0 && Math.abs(lo - (tile + inset)) < 1e-6) lo = tile - lean.reach;
    return { ...segOf(s.x, s.y, s.d, line, lo, hi), party: s.party, ends: s.ends };
  });
}

/** Každé dřevěné a hrázděné patro vystupuje kousek nad ulici; na hradě ne. */
export function insetsOf(w: World, tiles: [number, number][], rule: HouseStyleRule, top: number): number[] {
  const light = (k: number): boolean => tiles.every(([x, y]) => w.structureAt(x, y)!.house!.floors.length <= k || !isMasonry(materialAt(w, x, y, k)));
  let i = rule.inset;
  return Array.from({ length: top }, (_, k) => {
    if (k > 0 && rule.rank !== 'castle' && rule.rank !== 'church' && light(k)) i = Math.max(0.08, i - 0.045);
    return i;
  });
}

/** Jak je ozdobené průčelí městského a pouštního domu. */
export type Facade = 'risalit' | 'oriel' | 'balcony' | null;
export function facadeOf(rule: HouseStyleRule, tiles: number, n: number, unit: number): Facade {
  if (n < 2 || rule.rank !== 'town') return null;
  const r = hash(unit, 81);
  if (tiles >= 2 && rule.look === 'town' && r < 0.45) return 'risalit';
  return r < 0.6 ? 'oriel' : r < 0.8 ? 'balcony' : null;
}

export function houseModel(m: MeshBuilder, w: World, tiles: [number, number][]): void {
  const plan = housePlan(w, tiles);
  const { rule, base, unit: seed, lean } = plan;
  const first = w.structureAt(...tiles[0]!)!;
  const desert = rule.look === 'desert';
  const { porch } = plan;
  const of = (k: number, inset: number): Seg[] => { const s = outline(w, tiles, k, inset); return lean ? leaning(s, lean, inset) : k === 0 && porch ? recessed(w, s, porch, inset) : s; };
  plinth(m, w, of(0, rule.inset - 0.02).filter((s) => !inBody(plan.body, s.x, s.y)), base, desert);
  if (first.ruined) { ruin(m, w, tiles, rule.inset, base); return; }
  const top = Math.max(...plan.parts.map((p) => p.n));
  const inset = insetsOf(w, tiles, rule, top);
  const h = rule.floorHeight;
  const shades = Object.values(w.rules.houses.plasters);
  const chosen = first.house!.plaster;
  const plaster = new THREE.Color((w.rules.houses.plasters[chosen ?? ''] ?? shades[Math.floor(hash(seed, 41) * shades.length)]!).color);
  /** Je zeď podlaží omítnutá? Kamenné přízemí zůstává vždycky z kvádrů. */
  const smooth = (mat: HouseMaterialRule, k: number): boolean => {
    if (!rule.plaster || chosen === NO_PLASTER || !isMasonry(mat) || (mat.style === 'stone' && k === 0)) return false;
    return chosen !== undefined || (!desert && rule.rank === 'town' && mat.style === 'brick' && hash(seed, 40) < PLASTERED);
  };
  const shutter = SHUTTERS[Math.floor(hash(seed, 42) * SHUTTERS.length)]!;
  const color = (mat: HouseMaterialRule, k = 0): THREE.Color => {
    if (smooth(mat, k)) return tint(plaster, 0.95 + 0.08 * hash(seed, 43));
    if (mat.style === 'frame' && chosen !== undefined && chosen !== NO_PLASTER) return plaster.clone();
    const c = mat.style === 'frame' ? (chosen === NO_PLASTER ? new THREE.Color(mat.color) : plaster.clone().lerp(new THREE.Color(mat.color), 0.35)) : tint(new THREE.Color(mat.color), 0.94 + 0.12 * hash(seed, 43));
    // V poušti mají zdi barvu písku a vápna.
    return desert && mat.style !== 'wood' ? c.lerp(tint(DESERT, 0.94 + 0.2 * hash(seed, 44)), mat.style === 'mud' ? 0.35 : 0.6) : c;
  };
  const roof = tint(new THREE.Color(desert ? '#7a5230' : rule.roof.colors[rule.rank === 'church' ? Math.floor(hash(seed, 8) * rule.roof.colors.length) : 0]!), 0.95);
  const inside = (x: number, y: number): boolean => inBody(plan.body, x, y);
  const segs = inset.map((i, k) => of(k, i).filter((s) => !inside(s.x, s.y)));
  const door = plan.door === null || inside(plan.door.x, plan.door.y) ? null : segs[0]!.find((s) => s.x === plan.door!.x && s.y === plan.door!.y && s.d === plan.door!.d && s.mid >= 0.2 && s.mid <= s.len - 0.2) ?? null;
  const outs = new Map<number, Exit[]>(rule.exits ? tiles.map(([x, y]) => [w.tile(x, y), exitsOf(w, x, y, plan.body)]) : []);
  const exitAt = (s: Seg): Exit | undefined => outs.get(w.tile(s.x, s.y))?.find((e) => e.d === s.d);
  const more = new Map(plan.more.map((e) => [segs[0]!.find((s) => s.x === e.x && s.y === e.y && s.d === e.d && s.mid >= 0.2 && s.mid <= s.len - 0.2), e]));
  // K úzké cestě vedou dveře v ose čtverce, krám by je odsunul stranou.
  const straight = door !== null && roadTouch(w, door.x + SIDES[door.d]![0], door.y + SIDES[door.d]![1], door.d) > 1;
  const covered = (s: Seg): boolean => porch !== null && s.d === porch.d && porch.tiles.has(w.tile(s.x, s.y));
  let facade = door && !plan.court(door.x, door.y, door.d) && !plan.sacred && !plan.partAt(door.x, door.y)!.tower ? facadeOf(rule, tiles.length, plan.partAt(door.x, door.y)!.n, seed) : null;
  // V průchodu podloubí by rizalit překážel.
  if (facade === 'risalit' && covered(door!)) facade = 'oriel';
  if (plan.grand) facade = null;
  if (porch) for (const s of outline(w, tiles, 0, rule.inset)) if (covered(s)) porchModel(m, w, s, base, h, color(materialAt(w, s.x, s.y, 0)), hash(seed, 83) < 0.35);
  const terraces = new Set<unknown>();
  /** Nárožní kameny: podle volby hráče, jinak u části větších zděných domů. */
  const corners = first.house!.quoins ?? (!desert && !plan.shed && !plan.sacred && (rule.rank === 'town' || rule.rank === 'castle') && (tiles.length > 1 || top > 2) && hash(seed, 86) < 0.45);
  /** Kde ústí průjezd na nádvoří. */
  const mouths = new Map(plan.ways.flatMap((v) => { const [a, b] = [v.tiles[0]!, v.tiles[v.tiles.length - 1]!]; return [[segs[0]!.find((s) => s.x === a[0] && s.y === a[1] && s.d === v.out), v], [segs[0]!.find((s) => s.x === b[0] && s.y === b[1] && s.d === (v.out + 2) % 4), v]] as const; }));
  const wayLook = (c: THREE.Color): WayStyle => ({ color: c, shape: desert ? 'keel' : hash(seed, 88) < 0.4 ? 'pointed' : 'round', wood: tint(TIMBER, 1.25) });
  /** Dům na mostě: ke které zdi vede prostředkem mostu cesta. */
  const span = w.viaductAt(...tiles[0]!);
  const toRoad = (s: Seg): boolean => { const [i, j] = [s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]]; return span !== null && w.isLand(i, j) && w.viaductAt(i, j) === span && isMiddle(w.spanRule(span), span, i, j); };
  /** Na mostě se obchoduje: krámky má většina domů a po celé délce. */
  const market = span !== null && rule.rank === 'town' && hash(seed, 61) < 0.85;
  for (const v of plan.ways) {
    const [a, b] = [...mouths].filter(([s, o]) => s && o === v).map(([s]) => s!);
    if (a && b) wayTunnel(m, a, b, v, h, wayLook(color(materialAt(w, a.x, a.y, 0))));
  }
  /** Velké městské domy a hrady mají často místo dveří vrata. */
  const big = !plan.shed && door !== null && plan.door!.kind === undefined && !plan.sacred && isMasonry(materialAt(w, door.x, door.y, 0)) && door.len > 0.6 && !plan.partAt(door.x, door.y)!.tower
    && plan.ways.length === 0 && tiles.length >= (rule.rank === 'castle' ? 8 : rule.rank === 'town' ? 4 : Infinity) && hash(seed, 87) < 0.6;
  /** Okna přes dvě podlaží: v kostele a v paláci. */
  const tall = (x: number, y: number): boolean => {
    const p = plan.partAt(x, y)!;
    if (p.n < 3 || p.tower || rule.rank === 'church' || ![1, 2].every((k) => isMasonry(materialAt(w, x, y, k)))) return false;
    return p.nave || plan.grand;
  };

  for (let k = 0; k < top; k++) {
    const y0 = base + k * h;
    for (const s of segs[k]!) {
      const part = plan.partAt(s.x, s.y)!;
      const mat = materialAt(w, s.x, s.y, k);
      const masonry = isMasonry(mat);
      const c = color(mat, k);
      const flat = smooth(mat, k);
      const against = lean !== null && s.d === lean.d;
      if (plan.shed) {
        plankWall(m, s, y0, y0 + h, c, seed);
        if (s.party || against) continue;
        const own = s === door ? plan.door! : more.get(s);
        if (!own) shedTrim(m, s, y0, y0 + h, seed);
        else if (own.kind === undefined || own.kind === 'vrata') gateway(m, w, s, rule, mat, base, s.mid);
        else doorway(m, w, s, rule, mat, base, 0, true, own.kind === 'dvirka');
        continue;
      }
      const way = k === 0 ? mouths.get(s) : undefined;
      if (way) {
        const out = s.d === way.out;
        wayEnd(m, s, base, h, out ? way.outer : way.inner, out, wayLook(c), (part) => face(m, part, mat, c, y0, y0 + h, hash(part.x, part.y, part.d, part.a[0] + part.a[1]), 0, desert, flat));
      } else
      face(m, s, mat, c, y0, y0 + h, hash(s.x, s.y, s.d, k), k > 0 ? 0.024 : 0, desert, flat);
      if (s.party || (against && y0 + h < lean.top + 0.3)) continue;
      if (corners && masonry) for (const left of [true, false]) if (outerCorner(segs[k]!, s, left)) quoins(m, s, left, y0 + (k === 0 ? 0.05 : 0), h - (k === part.n - 1 ? 0.08 : k === 0 ? 0.05 : 0), desert ? tint(c, 1.15) : mat.style === 'stone' && !flat ? tint(STONE, 1.1) : STONE);
      if (way) continue;
      if (desert && rule.rank === 'castle' && k === part.n - 1 && masonry) kasbahBand(m, s, y0 + h, c);
      const exit = exitAt(s);
      if (exit) {
        // Dveře na ochoz; pod plošinou ani za hradbou okna nejsou.
        const here = exit.h >= y0 - 0.03 && exit.h < y0 + h - 0.03;
        if (here) plainDoor(m, s, s.mid, Math.max(exit.h, y0 + 0.002), masonry, desert);
        if (here || y0 < exit.h + 0.36) continue;
      }
      if (k > 0 && inset[k]! < inset[k - 1]! - 1e-6) jetty(m, s, y0, inset[k - 1]! - inset[k]!);
      const [dx, dy] = SIDES[s.d]!;
      const next = plan.partAt(s.x + dx, s.y + dy);
      // Okno by se dívalo do střechy nižší části domu; na terasu z něj vedou dveře.
      if (next && next.n === k && (!isFlat(next.shape) || next.shape === 'dome' || next.shape === 'cupolas')) continue;
      const kind = windowKind(rule, mat, k, part.n, seed);
      const look: WindowStyle = { rule, kind, variant: variantOf(seed, k), shutter };
      const bridge = against ? -1 : plan.bridge(s.x, s.y, s.d);
      // Hrad nemá arkády v přízemí. Vyšší patra než třetí arkádové už jsou jen zeď s okny.
      const from = rule.rank === 'castle' && !desert ? 1 : 0;
      const yard = !against && rule.arcades && !part.tower && plan.court(s.x, s.y, s.d) && k < from + ARCADES;
      if (yard && s.len > 0.45 && k >= from) {
        const [u0, u1] = yardSpan(w, s, inset[k]!);
        arcade(m, w, s, u0, u1, y0, h, { masonry, shape: desert ? (hash(seed, 82) < 0.5 ? 'horseshoe' : 'keel') : hash(seed, 82) < 0.35 ? 'pointed' : 'round', color: c, ground: k === 0, hanging: from === 1 && k === 1, last: k === Math.min(part.n, from + ARCADES) - 1, roof });
        if (k > 0 && (s.x + s.y) % 2 === 0) plainDoor(m, s, s.mid, y0, masonry, desert);
      }
      const wish = k > 0 ? w.structureAt(s.x, s.y)!.house!.doors?.find((e) => e.d === s.d && e.k === k)?.kind : undefined;
      if (wish && wish !== 'zadne' && s.len > 0.45) {
        // Dveře v patře vedou na balkon, nákladová vrata pod trám s kladkou.
        if (wish === 'vrata') gateway(m, w, s, rule, mat, y0 + 0.01, s.mid, true);
        else { if (!yard && !(next && next.n === k)) balcony(m, s, y0, masonry, desert); else plainDoor(m, s, s.mid, y0, masonry, desert); }
        windows(m, s, look, y0, true, false, [s.mid - 0.29, s.mid + 0.29]);
        continue;
      }
      if (bridge === k && (k > 0 || s !== door) && s.len > 0.45) { doorway(m, w, s, rule, mat, y0, 0, false); if (!part.tower) windows(m, s, look, y0, true); continue; }
      if (k === 0 && more.has(s)) {
        const { back, kind: made } = more.get(s)!;
        if (made === 'vrata') { gateway(m, w, s, rule, mat, base, s.mid); continue; }
        // Dvířka za arkádou stojí proti jejímu oblouku, ne za sloupkem.
        const at = back && yard && k >= from && s.len > 0.45 ? bayAt(...yardSpan(w, s, inset[0]!), s.mid) - s.mid : 0;
        doorway(m, w, s, rule, mat, base, at, true, back);
        windows(m, s, look, y0, true);
        continue;
      }
      if (s === door && (plan.door!.kind === 'vrata' || (big && !yard))) { gateway(m, w, s, rule, mat, base, s.mid); continue; }
      if (s === door) {
        const wide = facade === 'risalit' && s.len > 0.64;
        const f = wide ? bulge(m, w, s, mat, c, y0, h, true, desert, part.n === 1, flat) : s;
        const selling = market && toRoad(s) ? s.len > 0.62 : rule.rank === 'town' && !part.tower && !plan.sacred && part.n > 1 && s.len > 0.62 && bridge !== 0 && !straight && hash(seed, 61) < 0.6;
        doorway(m, w, f, rule, mat, base, selling ? -0.2 : 0, true, plan.door!.kind === 'dvirka');
        if (selling) { shop(m, f, f.mid + 0.14, base, masonry, seed, !covered(s)); if (f.len > 0.3 && !covered(s)) sign(m, f, f.mid - 0.05, base + 0.56, seed); } else windows(m, f, look, y0, true, part.tower);
        continue;
      }
      if (k === 0 && market && s.len > 0.4 && toRoad(s)) {
        // Vedle dveří pokračují další výklady, každý s jiným zbožím.
        const at = s.len > 0.85 ? [-0.23, 0.23] : [0];
        for (const [i, u] of at.entries()) shop(m, s, s.mid + u, base, masonry, Math.floor(hash(seed, s.x, s.y, i) * 1e6), !covered(s));
        continue;
      }
      if (next && next.n === k && !terraces.has(next) && s.len > 0.45) { terraces.add(next); terraceDoor(m, s, y0, masonry, desert); windows(m, s, look, y0, true); continue; }
      const above = door && k > 0 && s.x === door.x && s.y === door.y && s.d === door.d && s.len > 0.45 && !yard;
      if (above && facade === 'risalit' && s.len > 0.64) { windows(m, bulge(m, w, s, mat, c, y0, h, false, desert, k === part.n - 1, flat), look, y0, false); continue; }
      if (above && facade === 'oriel') {
        if (k === 1) { const mine = part.n - 1; oriel(m, s, y0, h, Math.min(2, mine), look, c, roof); }
        if (k <= 2) { windows(m, s, look, y0, true, false, [s.mid - 0.29, s.mid + 0.29]); continue; }
      }
      if (above && facade === 'balcony' && k === 1) { balcony(m, s, y0, masonry, desert); windows(m, s, look, y0, true); continue; }
      if (k > 0 && k < 3 && tall(s.x, s.y) && !yard && !(next && next.n >= k) && bridge <= 0 && (part.nave || !plan.within(s.x, s.y, s.d)) && ![1, 2].some((e) => w.structureAt(s.x, s.y)!.house!.doors?.some((o) => o.d === s.d && o.k === e && o.kind !== 'zadne'))) {
        if (k === 1) {
          for (const u of part.nave ? [s.mid] : [s.mid - 0.25, s.mid + 0.25]) if (u > 0.12 && u < s.len - 0.12) if (rule.look === 'town' && hash(seed, 89) < 0.6) grandWindow(m, s, u, y0 + 0.14, y0 + 2 * h - 0.22, hallGlass(s, y0), look.variant); else tallWindow(m, s, u, part.nave ? 0.22 : 0.15, y0 + 0.16, y0 + 2 * h - 0.14, look.variant, desert);
        }
        continue;
      }
      // Zvonice má nahoře vysoká okna.
      if (rule.rank === 'church' && part.tower && k >= 2) { if (k === part.n - 1 || k % 2 === 1) tallWindow(m, s, s.len / 2, 0.24, y0 + 0.12, y0 + h - 0.1, look.variant, desert); continue; }
      windows(m, s, look, y0, false, part.tower);
    }
  }
  if (plan.body) {
    const b = plan.body;
    // Věže a křídla mají ke kostelu vlastní zeď, protože boční lodě jsou nižší než ona.
    for (const [x, y] of tiles) for (const [d, [dx, dy]] of SIDES.entries()) {
      if (inside(x, y) || !inside(x + dx, y + dy)) continue;
      const n = Math.min(plan.partAt(x, y)!.n, b.n);
      const side = (e: number): boolean => { const o = plan.partAt(x + (dx === 0 ? e : 0), y + (dy === 0 ? e : 0)); return o !== undefined && o.n >= n; };
      const at = (dx !== 0 ? y : x);
      const s = segOf(x, y, d, (dx !== 0 ? x : y) + (dx + dy > 0 ? 1 : 0), at + (side(-1) ? 0 : rule.inset), at + 1 - (side(1) ? 0 : rule.inset));
      const c = color(materialAt(w, x, y, n - 1));
      panel(m, s, 0, s.len, base, base + n * h, 0, c);
      if (plan.partAt(x, y)!.n > n) block(m, s, 0, s.len, -rule.inset - 0.01, 0, base + n * h - 0.02, base + n * h + 0.02, tint(c, 1.1));
    }
    churchModel(m, w, plan, color(materialAt(w, b.x0, b.y0, b.n - 1)), (x, y) => outs.get(w.tile(x, y)) ?? [], tiles);
    // Ručně umístěné vchody do boku lodi; v průčelí a závěru je kreslí kostel sám.
    for (const e of [...(plan.door ? [plan.door] : []), ...plan.more]) {
      if (!e.kind || !inside(e.x, e.y) || e.d % 2 === b.along) continue;
      const [dx, dy] = SIDES[e.d]!;
      const s = segOf(e.x, e.y, e.d, (dx !== 0 ? e.x : e.y) + (dx + dy > 0 ? 1 - rule.inset : rule.inset), dx !== 0 ? e.y : e.x, (dx !== 0 ? e.y : e.x) + 1);
      const mat = materialAt(w, e.x, e.y, 0);
      const front = shifted(s, s.mid - 0.24, s.mid + 0.24, 0.05);
      block(m, s, s.mid - 0.24, s.mid + 0.24, -0.02, 0.048, soleOf(w, e.x, e.y), base + 0.74, STONE);
      if (e.kind === 'vrata') gateway(m, w, front, rule, mat, base, front.mid); else doorway(m, w, front, rule, mat, base, 0, true, e.kind === 'dvirka');
    }
    if (rule.arcades) for (const s of outline(w, tiles, 0, 0)) {
      // Křížová chodba vede i podél zdi kostela.
      if (!inside(s.x, s.y) || s.party || !plan.court(s.x, s.y, s.d)) continue;
      arcade(m, w, { ...s, ...segOf(s.x, s.y, s.d, s.d % 2 === 0 ? s.a[0] : s.a[1], s.d % 2 === 0 ? s.y : s.x, (s.d % 2 === 0 ? s.y : s.x) + 1) }, 0, 1, base, h, { masonry: true, shape: desert ? 'horseshoe' : 'pointed', color: color(materialAt(w, s.x, s.y, 0)), ground: true, hanging: false, last: true, roof });
    }
  }
  if (plan.sacred && rule.rank !== 'church' && !desert) for (const p of plan.parts) if (p.nave) for (const s of segs[0]!) if (!s.party && plan.partAt(s.x, s.y) === p) buttress(m, w, s, base, p.n * h, STONE);
  const material = (x: number, y: number): { color: THREE.Color; masonry: boolean } => {
    const k = plan.partAt(x, y)!.n - 1;
    const mat = materialAt(w, x, y, k);
    return { color: color(mat, k), masonry: isMasonry(mat) };
  };
  houseRoof(m, w, plan, inset, material);
}

/** Nejvíc pater arkád nad sebou. */
export const ARCADES = 3;

/** Arkády v koutě dvora sahají až k sousednímu křídlu. */
function yardSpan(w: World, s: Seg, inset: number): [number, number] {
  const [nx, ny] = SIDES[s.d]!;
  const [cx, cy] = [s.x + nx, s.y + ny];
  const beside = (side: number): number => (w.structureAt(cx + ny * side, cy - nx * side)?.type === 'house' ? inset : 0);
  return [s.ends[0] ? 0 : -beside(-1), s.len + (s.ends[1] ? 0 : beside(1))];
}

/** Spodek patra, které přečnívá, a krátké trámy pod ním. */
function jetty(m: MeshBuilder, s: Seg, y0: number, j: number): void {
  m.quad(spot(s, 0, y0, -j), spot(s, s.len, y0, -j), spot(s, s.len, y0), spot(s, 0, y0), tint(TIMBER, 0.8));
  panel(m, s, 0, s.len, y0, y0 + 0.05, 0.02, TIMBER);
  const n = Math.max(1, Math.round(s.len / 0.2));
  for (let i = 0; i < n; i++) { const u = ((i + 0.5) * s.len) / n; block(m, s, u - 0.014, u + 0.014, -j, 0.012, y0 - 0.032, y0, TIMBER); }
}

/** Rizalit: střed průčelí předstupuje, na nárožích má kvádry. Vrátí jeho líc. */
function bulge(m: MeshBuilder, w: World, s: Seg, mat: HouseMaterialRule, c: THREE.Color, y0: number, high: number, ground: boolean, desert: boolean, last: boolean, smooth: boolean): Seg {
  const D = 0.055;
  const h = last ? high - 0.085 : high; // nejvyšší patro skončí pod okapem
  const half = Math.min(0.37, s.mid - 0.005, s.len - s.mid - 0.005);
  const [u0, u1] = [s.mid - half, s.mid + half];
  block(m, s, u0, u1, 0, D - 0.002, y0, y0 + h - 0.022, c);
  if (ground) block(m, s, u0 - 0.015, u1 + 0.015, 0, D + 0.015, soleOf(w, s.x, s.y), y0 + 0.05, PLINTH);
  const f = shifted(s, u0, u1, D);
  face(m, f, mat, c, y0, y0 + h, hash(s.x, s.y, 7), 0, desert, smooth);
  if (isMasonry(mat)) for (let i = 0; i < 6; i++) for (const left of [true, false]) {
    const l = i % 2 ? 0.045 : 0.07;
    panel(m, f, left ? 0 : f.len - l, left ? l : f.len, y0 + (i * h) / 6 + 0.006, y0 + ((i + 1) * h) / 6 - 0.012, 0.01, STONE);
  }
  return f;
}

/** Opěrné pilíře mezi okny kostela. */
function buttress(m: MeshBuilder, w: World, s: Seg, base: number, high: number, c: THREE.Color): void {
  const low = soleOf(w, s.x, s.y);
  const at = [s.ends[0] ? 0.045 : 0, ...(s.ends[1] ? [s.len - 0.045] : [])];
  if (s.len < 0.45) return;
  for (const u of at) {
    block(m, s, u - 0.045, u + 0.045, 0, 0.13, low, base + high * 0.5, tint(c, 0.85));
    block(m, s, u - 0.045, u + 0.045, 0, 0.08, base + high * 0.5, base + high * 0.82, tint(c, 0.9));
  }
}

function plinth(m: MeshBuilder, w: World, segs: Seg[], base: number, desert: boolean): void {
  const c = desert ? new THREE.Color('#a98d66') : PLINTH;
  const top = base + 0.05;
  for (const s of segs) {
    const low = soleOf(w, s.x, s.y);
    for (let y = top, i = 0; y > low; y -= 0.2, i++) panel(m, s, 0, s.len, Math.max(low, y - 0.2), y, 0, tint(c, 0.88 + 0.2 * hash(s.x, s.y, i)));
    if (!s.party) m.quad(spot(s, 0, top), spot(s, s.len, top), spot(s, s.len, top, -0.022), spot(s, 0, top, -0.022), c);
  }
}

/** Zeď jednoho podlaží na jednom čtverci. */
function face(m: MeshBuilder, s: Seg, mat: HouseMaterialRule, c: THREE.Color, y0: number, y1: number, seed: number, below: number, desert: boolean, smooth = false): void {
  const h = y1 - y0;
  if (mat.style === 'wood') {
    const n = 5;
    for (let i = 0; i < n; i++) panel(m, s, 0, s.len, y0 + (h * i) / n, y0 + (h * (i + 1)) / n, 0, tint(c, (i % 2 ? 0.93 : 1.05) - 0.04 * hash(i, y0)));
  } else panel(m, s, 0, s.len, y0, y1, 0, c);
  if (s.party) return;
  // Trámy a římsa vystupují před zeď, kde už je střecha níž; o kousek nižší jí neprorazí.
  const top = y1 - 0.022;
  if (smooth) {
    // Omítka: římsa, světlejší šambrána u podlahy a pár oprýskaných míst.
    panel(m, s, 0, s.len, y1 - 0.055, top, 0.012, tint(c, 1.14));
    if (!desert) for (const [end, u] of [[s.ends[0], 0], [s.ends[1], s.len - 0.05]] as const) if (end) panel(m, s, u, u + 0.05, y0, top, 0.007, tint(c, 1.1));
    for (let i = 0; i < 2; i++) { const u = hash(seed, i, 1) * (s.len - 0.12); if (u > 0 && hash(seed, i, 4) < 0.35) panel(m, s, u, u + 0.09, y0 + 0.05 + hash(seed, i, 2) * 0.12, y0 + 0.1 + hash(seed, i, 2) * 0.14, 0.004, tint(c, 0.88)); }
    return;
  }
  if (mat.style === 'mud') {
    // Hladká hlína, z ní vyčnívají konce stropních trámů.
    for (let i = 0; i < Math.round(s.len * 3); i++) { const u = hash(seed, i, 1) * (s.len - 0.16); if (u > 0) panel(m, s, u, u + 0.16, y0 + 0.08 + hash(seed, i, 2) * (h - 0.25), y0 + 0.12 + hash(seed, i, 2) * (h - 0.25), 0.005, tint(c, hash(seed, i, 3) > 0.5 ? 1.05 : 0.95)); }
    const n = Math.max(1, Math.round(s.len / 0.18));
    if (s.len > 0.3) for (let i = 0; i < n; i++) { const u = ((i + 0.5) * s.len) / n; block(m, s, u - 0.012, u + 0.012, 0, 0.045, y1 - 0.09, y1 - 0.066, TIMBER); }
    return;
  }
  if (desert && mat.style === 'stone') for (let i = 0; i < 3; i++) panel(m, s, 0, s.len, y0 + (h * (2 * i + 0.5)) / 6, y0 + (h * (2 * i + 1.5)) / 6, 0.004, tint(c, 0.86));
  if (mat.style === 'stone' || mat.style === 'brick') {
    const size = mat.style === 'stone' ? [0.13, 0.075] as const : [0.075, 0.035] as const;
    for (let i = 0; i < Math.round(s.len * (mat.style === 'stone' ? 6 : 8)); i++) {
      const u = hash(seed, i, 1) * (s.len - size[0]);
      const y = y0 + 0.05 + Math.floor(hash(seed, i, 2) * Math.floor((h - 0.1) / size[1])) * size[1];
      if (u > 0) panel(m, s, u, u + size[0], y, y + size[1] * 0.85, 0.006, tint(c, hash(seed, i, 3) > 0.5 ? 1.1 : 0.88));
    }
    panel(m, s, 0, s.len, y1 - 0.055, top, 0.012, tint(c, 1.12));
    return;
  }
  const post = (u: number): void => panel(m, s, Math.max(0, u - 0.02), Math.min(s.len, u + 0.02), y0, top, 0.01, TIMBER);
  if (s.ends[0]) post(0.02);
  if (s.ends[1]) post(s.len - 0.02);
  if (mat.style === 'wood') return;
  panel(m, s, 0, s.len, y0 - below, y0 + 0.04, 0.012, TIMBER);
  panel(m, s, 0, s.len, y1 - 0.06, top, 0.012, TIMBER);
  if (!s.ends[0]) post(0);
  if (!s.ends[1]) post(s.len);
}

/** Trosky: ohořelé zbytky zdí po obvodu a suť uvnitř. */
function ruin(m: MeshBuilder, w: World, tiles: [number, number][], inset: number, base: number): void {
  const high = w.rules.buildings.house.ruinHeight;
  for (const s of outline(w, tiles, 0, inset)) {
    const n = Math.max(1, Math.round(s.len / 0.17));
    const [nx] = SIDES[s.d]!;
    for (let i = 0; i < n; i++) {
      const r = hash(s.x, s.y, s.d, i, s.len);
      if (r < 0.2) continue;
      const p = spot(s, ((i + 0.5) * s.len) / n, 0, -0.03);
      const mat = w.rules.houses.materials[w.structureAt(s.x, s.y)!.house!.floors[0]!]!;
      m.box(p[0], p[2], nx !== 0 ? 0.06 : s.len / n, nx !== 0 ? s.len / n : 0.06, base, base + high * (0.5 + 1.6 * r), CHAR.clone().lerp(new THREE.Color(mat.color), 0.35 * r));
    }
  }
  for (const [x, y] of tiles) {
    m.box(x + 0.5, y + 0.5, 1 - 2 * inset, 1 - 2 * inset, base, base + 0.055, tint(CHAR, 0.8));
    for (let i = 0; i < 3; i++) {
      const f = hash(x, y, i, 5) * 6;
      const [px, pz] = [x + 0.35 + 0.15 * i, y + 0.35 + 0.3 * hash(x, y, i, 6)];
      m.branch([px, base + 0.05, pz], [px + Math.cos(f) * 0.2, base + 0.2, pz + Math.sin(f) * 0.2], 0.02, 0.018, TIMBER);
      m.blob(x + 0.3 + 0.4 * hash(x, y, i, 1), base + 0.06, y + 0.3 + 0.4 * hash(x, y, i, 2), 0.09, 0.06, 0.08, 0.25, i, PLINTH, 0);
    }
  }
}

