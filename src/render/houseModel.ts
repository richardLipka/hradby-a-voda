import * as THREE from 'three';
import { noDoor, openingAt, type WindowShape } from '../sim/houses';
import { ARCADES, arcadeFrom, facadeOf, insetsOf } from '../sim/housePlan';
import { isGone, courtyards, cutAt, type Exit, exitsOf, houseCovers, housesMeet, houseStyle, inBody, isHouseTower, isMasonry, isShed, stuffOf, unitBase, unitTiles, NO_PLASTER, type Lean, SIDES, spotSeed, soleOf, stepOf } from '../sim/houses';
import type { HouseMaterialRule } from '../sim/rules';
import { roadAt, roadTouch } from '../sim/roads';
import { isMiddle } from '../sim/viaducts';
import type { World } from '../sim/world';
import { hash, MeshBuilder, paint, Surface, surfaceOf } from './meshBuilder';
import { ruinModel, standingWorld } from './ruinModel';
import { surfaceFor } from './surfaces';
import { churchModel, kasbahBand } from './church';
import { chapelColor, chapelKind, chapelWall, chapelWindow } from './chapel';
import { sahelColor, sahelTrim, sahelWindow, toron } from './sahel';
import { pickDetails } from '../sim/details';
import { wallDetails } from './details';
import { arcade, ARCADE_DEPTH, arcadePlate, balcony, bayAt, block, coverOf, doorway, FOUNDATION, hallGlass, oriel, panel, plainDoor, PLINTH, type LoopKind, type Seg, segOf, shifted, shop, sign, spot, STONE, tallWindow, TIMBER, tint, variantOf, windowKind, type WindowKind, fitted, windows, type WindowStyle } from './houseParts';
import { gateway, grandWindow, outerCorner, plankWall, quoins, shedTrim, wayEnd, type WayStyle, wayTunnel } from './gates';
import { dressWall, groundDress, STANDING, groundLook, groundWall, groundWindow } from './groundFloor';
import { houseRoof, terraceDoor, wallGable } from './houseRoof';
import { porchModel, recessed } from './porch';
import { barnWall, clothPoles, craftYard, dryLoft, hayloft, loadCrane, millBody, shopSign, townWork, turret, waterGate, waterHall, workWall } from './craftModels';
import { loggiaWall, signWall, workNook, workplaceOf } from './workplace';
import { waterStyle } from '../sim/crafts';
import { type ArcadeEnds, ARCADE_MIN, type End, endOf, endsFrom } from './arcades';
import { cutFront, cutRoom, doorSide, extrasOf, lookOf } from './loggia';
import { frontKey, waterfront } from '../sim/waterfront';
import { housePlan, isFlat, materialAt, planKey } from '../sim/housePlan';
import { roofClimbKind, roofClimbProblem } from '../sim/roofClimbs';
import { roofClimbModel } from './climbModel';
import { vinesOn } from './vines';

/** Okna z nabídky nástroje a jejich podoba v houseParts. */
const OWN_WINDOWS: Record<Exclude<WindowShape, 'velke' | 'kovana' | 'hruba' | 'masrabija'>, WindowKind | LoopKind> = {
  okenice: 'shutters', kridla: 'double', vysoke_bile: 'sash', male: 'small', oblouk: 'arch', kriz: 'cross', sdruzene: 'paired', gotika: 'gothic', bifora: 'bifora',
  podkova: 'horseshoe', ajimez: 'ajimez', mriz: 'lattice', strilna: 'slit', strilna_kriz: 'crosslet', strilna_klic: 'keyhole',
};

/**
 * Dům přes libovolný počet čtverců. Nic z jeho vzhledu se neukládá: obrys každého podlaží se odvodí ze sousedů,
 * okna sedí na pevných místech čtverce (proto jsou nad sebou a ve stejných rozestupech) a střechu skládá houseRoof.ts.
 */

const SHUTTERS = ['#5b7a55', '#7a3f33', '#4f6a80', '#8a6a3c'].map((c) => new THREE.Color(c));
/** Jak velký díl zděných městských domů bez zvolené barvy má omítku; ostatní ukazují zdivo. */
const PLASTERED = 0.55;

/** Cihla severských domů: od okrové po skoro černou. */
const BRICKS = ['#a4513c', '#8a4030', '#b56b47', '#6e3a30', '#96603f'].map((c) => new THREE.Color(c));
const DESERT = new THREE.Color('#dcbf91');

/** Obrys podlaží k po čtvercích; inset je vzdálenost volné zdi od kraje čtverce. S open vrací místo zdí otevřené strany vyříznutých bloků. */
export function outline(w: World, tiles: [number, number][], k: number, inset: number, open = false): Seg[] {
  const out: Seg[] = [];
  const line = [0, inset, 1 - inset, 1];
  for (const [x, y] of tiles) {
    if (w.structureAt(x, y)!.house!.floors.length <= k || (cutAt(w, x, y, k) !== null) !== open) continue;
    const own0 = w.structureAt(x, y)!.house!.proto;
    const full = (a: number, b: number): boolean => houseCovers(w, x, y, a - 1, b - 1, k);
    const own = (d: number): boolean => { const [dx, dy] = SIDES[d]!; return w.structureAt(x + dx, y + dy)!.house!.unit === w.structureAt(x, y)!.house!.unit; };
    SIDES.forEach(([nx, ny], d) => {
      for (let depth = 0; depth < 3; depth++) {
        const cell = (i: number): [number, number] => (nx !== 0 ? [depth, i] : [i, depth]);
        const edge = depth + nx + ny === 3 || depth + nx + ny === -1;
        // Přes hranu čtverce pokračuje buď vlastní dům, nebo cizí dům v řadě.
        const wall = (i: number): boolean => {
          const [a, b] = cell(i);
          return full(a, b) && (edge ? !own(d) || (!open && cutAt(w, x + nx, y + ny, k) !== null) : !full(a + nx, b + ny));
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
          out.push({ x, y, d, ...(own0 ? { seed: spotSeed(w, x, y, d) } : {}), a: nx !== 0 ? [x + at, y + start] : [x + start, y + at], len: u1 - u0, mid: flip ? u1 - 0.5 : 0.5 - u0, party: edge && !own(d), ...(edge && own(d) ? { cut: true } : {}), ends: flip ? [ends[1], ends[0]] : ends });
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
    return { ...segOf(s.x, s.y, s.d, line, lo, hi), party: s.party, ends: s.ends, ...(s.seed ? { seed: s.seed } : {}) };
  });
}

/** S walls zapíše i zdi domu po podlažích; potřebuje je ruina. */
export function houseModel(m: MeshBuilder, w: World, tiles: [number, number][], walls?: Seg[][]): void {
  const plan = housePlan(w, tiles);
  const { rule, base, unit: seed, lean, north } = plan;
  const church = rule.rank === 'church';
  const venetian = waterStyle(w, tiles) === 'benatky';
  const first = w.structureAt(...tiles[0]!)!;
  const desert = rule.look === 'desert';
  const { porch } = plan;
  const of = (k: number, inset: number): Seg[] => { const s = outline(w, tiles, k, inset); return lean ? leaning(s, lean, inset) : k === 0 && porch ? recessed(w, s, porch, inset) : s; };
  /** Otevřené strany vyříznutých bloků. */
  const holes = (k: number, inset: number): Seg[] => { const s = outline(w, tiles, k, inset, true); return lean ? leaning(s, lean, inset) : s; };
  plinth(m, w, [...of(0, rule.inset - 0.02), ...holes(0, rule.inset - 0.02)].filter((s) => !s.cut).filter((s) => !inBody(plan.body, s.x, s.y)), base, desert);
  if (first.ruined) {
    const whole = new MeshBuilder();
    whole.bare = true;
    const sides: Seg[][] = [];
    houseModel(whole, standingWorld(w), tiles, sides);
    ruinModel(m, w, tiles, whole, sides);
    return;
  }
  const top = Math.max(...plan.parts.map((p) => p.n));
  const inset = insetsOf(w, tiles, rule, top);
  const h = rule.floorHeight;
  walls?.push(...inset.map((i, k) => of(k, i)));
  const shades = Object.values(w.rules.houses.plasters);
  const chosen = first.house!.plaster;
  const plaster = new THREE.Color((w.rules.houses.plasters[chosen ?? ''] ?? shades[Math.floor(hash(seed, 41) * shades.length)]!).color);
  /** Je zeď podlaží omítnutá? Kamenné přízemí zůstává vždycky z kvádrů. */
  const smooth = (mat: HouseMaterialRule, k: number): boolean => {
    if (!rule.plaster || chosen === NO_PLASTER || !isMasonry(mat) || (mat.style === 'stone' && k === 0)) return false;
    return chosen !== undefined || (!desert && !north && rule.rank === 'town' && mat.style === 'brick' && hash(seed, 40) < PLASTERED);
  };
  const shutter = SHUTTERS[Math.floor(hash(seed, 42) * SHUTTERS.length)]!;
  /** Kaple a hliněná mešita mají svou barvu zdí, viz chapel.ts a sahel.ts. */
  const color = (mat: HouseMaterialRule, k = 0): THREE.Color => {
    const stuff = church ? stuffOf(mat) : 'stone';
    const c = plain(mat, k);
    return stuff === 'stone' ? c : !desert ? chapelColor(stuff, seed, c) : stuff === 'mud' ? sahelColor(seed, c) : c;
  };
  const plain = (mat: HouseMaterialRule, k: number): THREE.Color => paint(shade(mat, k), smooth(mat, k) || mat.style === 'frame' || mat.style === 'mud' ? Surface.Plaster : mat.style === 'wood' ? Surface.WoodWall : surfaceFor(mat.style));
  const shade = (mat: HouseMaterialRule, k: number): THREE.Color => {
    if (smooth(mat, k)) return tint(plaster, 0.95 + 0.08 * hash(seed, 43));
    if (mat.style === 'frame' && chosen !== undefined && chosen !== NO_PLASTER) return plaster.clone();
    const c = mat.style === 'frame' ? (chosen === NO_PLASTER ? new THREE.Color(mat.color) : plaster.clone().lerp(new THREE.Color(mat.color), 0.35)) : tint(new THREE.Color(mat.color), 0.94 + 0.12 * hash(seed, 43));
    if (north && mat.style === 'brick') return tint(BRICKS[Math.floor(hash(seed, 109) * BRICKS.length)]!, 0.94 + 0.12 * hash(seed, 43));
    // V poušti mají zdi barvu písku a vápna.
    return desert && mat.style !== 'wood' ? c.lerp(tint(DESERT, 0.94 + 0.2 * hash(seed, 44)), mat.style === 'mud' ? 0.35 : 0.6) : c;
  };
  const roof = tint(desert ? new THREE.Color('#7a5230') : coverOf(w, ...tiles[0]!, rule, plan.shed).color, 0.95);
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
  if (plan.grand || (door && w.structureAt(door.x, door.y)!.house!.cuts)) facade = null;
  if (porch) for (const s of outline(w, tiles, 0, rule.inset)) if (covered(s)) porchModel(m, w, s, base, h, color(materialAt(w, s.x, s.y, 0)), hash(seed, 83) < 0.35);
  const terraces = new Set<unknown>();
  /** Nárožní kameny: podle volby hráče, jinak u části větších zděných domů. */
  const corners = first.house!.quoins ?? (north || !desert && !plan.shed && !plan.sacred && (rule.rank === 'town' || rule.rank === 'castle') && (tiles.length > 1 || top > 2) && hash(seed, 86) < 0.45);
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
    if (p.n < 3 || p.tower || cutAt(w, x, y, 1) || cutAt(w, x, y, 2) || rule.rank === 'church' || ![1, 2].every((k) => isMasonry(materialAt(w, x, y, k)))) return false;
    return p.nave || plan.grand;
  };

  /** Kolik čtverců má rovná zeď, na které kus leží. */
  const runOf = (all: Seg[], s: Seg): number => {
    const across = s.d % 2 === 0 ? 0 : 1;
    const same = (n: number): boolean => { const [x, y] = across === 0 ? [s.x, s.y + n] : [s.x + n, s.y]; return all.some((o) => o.d === s.d && !o.party && o.x === x && o.y === y && Math.abs(o.a[across] - s.a[across]) < 1e-3); };
    let n = 1;
    for (const step of [-1, 1]) for (let i = step; same(i); i += step) n++;
    return n;
  };
  /** Kopie domu z řady má okna tam, kde je měla v řadě, i když teď stojí sama. */
  const inRow = (s: Seg, left: boolean): boolean => w.structureAt(s.x, s.y)!.house!.proto?.fixed?.row?.includes((s.d + (left ? 1 : 3)) % 4) ?? false;
  /**
   * Okna na nárožním čtverci: u samého rohu žádné není. Krátká zeď má na nároží jedno uprostřed, dlouhá, kde vedle stojí
   * řada stejných oken, žádné. Vrací null, když čtverec na nároží není a platí obvyklé rozestupy.
   */
  const cornered = (k: number, s: Seg): { places: number[]; free: (u: number) => boolean } | null => {
    const [left, right] = [outerCorner(segs[k]!, s, true) && !inRow(s, true), outerCorner(segs[k]!, s, false) && !inRow(s, false)];
    if (!left && !right) return null;
    const n = runOf(segs[k]!, s);
    const bare = left !== right && (n >= 4 || (n === 3 && tiles.length >= 6));
    return { places: bare ? [] : [left && right ? s.len / 2 : s.mid], free: (u) => (u < s.mid ? !left : !right) };
  };
  /** Obyčejná okna čtverce; vedle dveří zbude jen to, které není u rohu. */
  const glaze = (k: number, s: Seg, look: WindowStyle, y0: number, beside: boolean, single = false, at?: number[]): number[] => {
    const c = single ? null : cornered(k, s);
    const step = rule.look === 'village' ? 0.2 : 0.25;
    const usual = at ?? (single ? (beside ? [] : [s.len / 2]) : [s.mid - step, s.mid + step]);
    const places = !c ? (inRow(s, true) || inRow(s, false) ? fitted(s, look, usual) : usual) : beside || at ? usual.filter(c.free) : c.places;
    windows(m, s, look, y0, beside, false, places);
    return places;
  };
  /** Vlastní prvky zástavby a materiálu (details.ts) na hotové zdi; places jsou středy oken, null = u nároží a v pásu pod římsou jen to, co okna nepotřebuje. */
  const decorate = (k: number, s: Seg, c: THREE.Color, mat: HouseMaterialRule, places: number[] | null, entry = false): void => {
    if (plan.shed || plan.craft === 'vetrny_mlyn') return;
    const ids = pickDetails(w.structureAt(s.x, s.y)!.house!, mat.style);
    if (ids.length === 0) return;
    const part = plan.partAt(s.x, s.y)!;
    const y0 = base + k * h;
    const y1 = y0 + h;
    const village = rule.look === 'village';
    const [lo, hi, hw] = [y0 + (village ? 0.24 : 0.2), y0 + (village ? 0.43 : 0.49), village ? 0.08 : 0.085];
    const own = (places ?? []).filter((u) => u > hw + 0.028 && u < s.len - hw - 0.028);
    // Volná pole jsou mezi okny, u jediného okna po obou stranách.
    const room = (u: number): number => Math.min(u - 0.03, s.len - u - 0.03, ...own.map((v) => Math.abs(v - u) - hw - 0.015));
    const fields = places === null || entry ? [] : own.length === 0 ? [s.len / 2] : own.length === 1 ? [own[0]! - 0.28, own[0]! + 0.28] : [(own[0]! + own[1]!) / 2];
    const kasbah = desert && rule.rank === 'castle' && k === part.n - 1;
    const b1 = y1 - (mat.style === 'mud' && !smooth(mat, k) ? 0.095 : 0.06);
    // Do úzké chodby arkády nesmí nic vyčnívat; zůstane jen pás pod stropem.
    const narrow = walkAt(k, s) !== null;
    wallDetails(ids, {
      m, s, c, seed, k, y0, y1, low: soleOf(w, s.x, s.y), first: k === 0, last: k === part.n - 1, b1, b0: Math.min(b1 - 0.05, kasbah ? y1 - 0.125 : hi + 0.012),
      panes: narrow ? [] : own.map((u) => [u, hw, lo, hi] as const), spots: narrow ? [] : fields.map((u) => [u, room(u)] as const).filter(([, r]) => r > 0.05),
      gap: entry ? [s.mid - 0.22, s.mid + 0.22] : null, corners: [false, !narrow && outerCorner(segs[k]!, s, false)],
    });
  };
  /** Zazdil hráč zeď i s okny? */
  const blind = (s: Seg, k: number): boolean => w.structureAt(s.x, s.y)!.house!.doors?.some((e) => e.d === s.d && e.k === k && e.kind === 'slepa') ?? false;
  /** Okna, která si na zeď vybral hráč; bez tvaru je vybere dům jako jinde. */
  const chosenWindows = (s: Seg, shape: string | undefined, look: WindowStyle, y0: number, solid: boolean): void => {
    const places = s.len > 0.72 ? [s.mid - 0.22, s.mid + 0.22] : [s.len / 2];
    if (shape === 'velke') { const w0 = Math.min(0.3, s.len - 0.1); if (w0 > 0.12) tallWindow(m, s, s.len / 2, w0, y0 + 0.1, y0 + h - 0.07, look.variant, desert); return; }
    if (shape === 'kovana' || shape === 'hruba' || shape === 'masrabija') { for (const u of places) if (u > 0.15 && u < s.len - 0.15) groundWindow(m, s, shape === 'kovana' ? 'mriz' : shape, look.variant, u, y0, shutter, solid); return; }
    windows(m, s, { ...look, kind: OWN_WINDOWS[shape as keyof typeof OWN_WINDOWS] ?? look.kind }, y0, false, false, places);
  };
  const shoreAt = (s: Seg, kind: 'kolo' | 'molo' | 'lavka'): boolean => w.structureAt(s.x, s.y)!.house!.shore?.some((e) => e.d === s.d && e.kind === kind) ?? false;
  const yardCraft = rule.rank === 'village' && plan.craft !== null && !plan.shed && !['stodola', 'vodni_mlyn', 'vetrny_mlyn'].includes(plan.craft);
  const barn = plan.craft === 'stodola';
  /** Řemeslník ve městě pracuje před domem u ulice, v úzkém domě se dělí o čtverec s dveřmi. */
  const crafty = rule.rank === 'town' && plan.craft !== null && !plan.shed;
  const free = segs[0]!.filter((s) => !plan.court(s.x, s.y, s.d) && !mouths.get(s) && !more.has(s) && (!door || s.d === door.d));
  /** Pod střechou se pracuje raději: v přízemní lodžii, nebo ve výklenku za podloubím. */
  const place = crafty || yardCraft ? workplaceOf(w, plan, segs[0]!, crafty ? free.filter(covered) : [], crafty ? 0.45 : 0.7) : null;
  const yardWall = yardCraft && !place ? workWall(w, plan, segs[0]!) : null;
  const benchWall = crafty && !place ? workWall(w, plan, free.filter((s) => !covered(s))) : null;
  if (place) m.mark(`dilna_${place.kind}`);
  if (crafty && !place && !benchWall && facade === 'risalit') facade = 'oriel';
  const fronts = waterfront(w, tiles);
  /** Hrad nemá arkády v přízemí. Vyšší patra než třetí arkádové už jsou jen zeď s okny. */
  const from = arcadeFrom(rule);
  const shape = plan.body && plan.body.stuff !== 'stone' && !desert ? 'round' : desert ? (hash(seed, 82) < 0.5 ? 'horseshoe' : 'keel') : hash(seed, 82) < 0.35 ? 'pointed' : 'round';
  /** Kde u zdi v podlaží k vede arkáda a po které podlaží sahá; null = nikde. */
  const walkAt = (k: number, s: Seg): { kind: 'yard' | 'water'; last: number } | null => {
    const part = plan.partAt(s.x, s.y)!;
    if (plan.shed || s.party || s.cut || s.len <= ARCADE_MIN || (k === 0 && mouths.get(s)) || (lean !== null && s.d === lean.d)) return null;
    const exit = exitAt(s);
    const y0 = base + k * h;
    if (exit && ((exit.h >= y0 - 0.03 && exit.h < y0 + h - 0.03) || y0 < exit.h + 0.36)) return null;
    const next = plan.partAt(s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]);
    if (next && next.n === k && (!isFlat(next.shape) || next.shape === 'dome' || next.shape === 'cupolas')) return null;
    if (rule.arcades && !part.tower && plan.court(s.x, s.y, s.d)) return k >= from && k < from + ARCADES ? { kind: 'yard', last: Math.min(part.n, from + ARCADES) - 1 } : null;
    const front = fronts.get(frontKey(s.x, s.y, s.d));
    return front && k < front.arcade ? { kind: 'water', last: front.arcade - 1 } : null;
  };
  const gaps = inset.map((i, k) => holes(k, i).filter((s) => !inside(s.x, s.y)));
  const around = segs.map((list, k) => [...list.filter((s) => !s.cut), ...gaps[k]!]);
  const walkEnds = (k: number, s: Seg): ArcadeEnds => {
    const mine = walkAt(k, s)!;
    const level = (o: Seg): number | null => { const a = walkAt(k, o); return a?.kind === mine.kind ? a.last : null; };
    const end = (right: boolean): End => endOf(around[k]!, s, right, level) ?? foreignEnd(w, plan, s, right, k, mine.last);
    return endsFrom(s.len, end(false), end(true));
  };

  /** Obklad přízemí: jen když je celé z jednoho materiálu a nestojí ve vodě ani za podloubím. */
  const ground0 = tiles.map(([x, y]) => materialAt(w, x, y, 0));
  const dress = plan.sacred || plan.shed || venetian || north || porch || ground0.some((g) => g !== ground0[0]) ? null : groundDress(rule, ground0[0]!, top, seed);
  // Co z modelu je jen holá zeď; všemu ostatnímu se popínavky vyhnou.
  const vined = tiles.some(([x, y]) => w.structureAt(x, y)!.house!.vines);
  const bareWall: [number, number][] = [[0, m.size]];
  /** Vede před zdí schodiště na vyšší střechu? Pak v ní není okno ani dveře na terasu. */
  const climbed = (s: Seg, k: number): boolean => { const [i, j] = [s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]]; return w.isLand(i, j) && plan.partAt(i, j)?.n === k && roofClimbKind(w, i, j, (s.d + 2) % 4) !== null; };
  for (let k = 0; k < top; k++) {
    const y0 = base + k * h;
    for (const s of segs[k]!) {
      const start = m.size;
      const own = s.cut || s.party ? null : openingAt(w, s.x, s.y, s.d, k);
      if (own?.shape && own.kind !== 'okno') s.shape = own.shape;
      const part = plan.partAt(s.x, s.y)!;
      const mat = materialAt(w, s.x, s.y, k);
      const masonry = isMasonry(mat);
      const c = color(mat, k);
      const flat = smooth(mat, k);
      const against = lean !== null && s.d === lean.d;
      if (plan.shed || part.annex) {
        plankWall(m, s, y0, y0 + h, c, seed);
        bareWall.push([start, m.size]);
        if (s.party || against) continue;
        const entry = s === door ? plan.door! : more.get(s);
        if (own?.kind === 'okno') chosenWindows(s, own.shape, { rule, kind: windowKind(rule, mat, 1, 2, seed), variant: variantOf(seed, k), shutter }, y0, masonry);
        else if (!entry) shedTrim(m, s, y0, y0 + h, seed);
        else if (entry.kind === undefined || entry.kind === 'vrata') gateway(m, w, s, rule, mat, base, s.mid);
        else doorway(m, w, s, rule, mat, base, 0, true, entry.kind === 'dvirka');
        continue;
      }
      const way = k === 0 ? mouths.get(s) : undefined;
      if (way) {
        const out = s.d === way.out;
        wayEnd(m, s, base, h, out ? way.outer : way.inner, out, wayLook(c), (part) => face(m, part, mat, c, y0, y0 + h, hash(part.x, part.y, part.d, part.a[0] + part.a[1]), 0, desert, flat));
      } else if (k === 0 && place?.kind === 'podloubi' && s === place.wall) {
        const back = workNook(m, s, base, h, c, hash(seed, 83) < 0.35, (part) => face(m, part, mat, c, y0, y0 + h, hash(part.x, part.y, part.d, part.a[0] + part.a[1]), 0, desert, flat));
        townWork(m, w, plan, back, back.mid, plan.craft!);
        continue;
      } else
      if (church && !desert && part.tower && !s.party && stuffOf(mat) !== 'stone') chapelWall(m, s, y0, y0 + h, stuffOf(mat) as 'wood', k > 0 && mat.style === 'mud' ? 1 : chapelKind(seed), c, Math.floor(hash(s.x, s.y, s.d, k) * 1000), y0);
      else face(m, s, mat, c, y0, y0 + h, hash(...spotSeed(w, s.x, s.y, s.d), k), k > 0 ? 0.024 : 0, desert, flat);
      if (s.party || (against && y0 + h < lean.top + 0.3)) continue;
      if (climbed(s, k)) continue;
      if (k === 0 && dress && !way && !s.cut && !part.tower) dressWall(m, s, dress, base, h, c, Math.floor(hash(seed, ...spotSeed(w, s.x, s.y, s.d)) * 1000), desert, seed);
      if (!way) bareWall.push([start, m.size]);
      if (s.cut) {
        // Zadní zeď lodžie: dveře naproti otvoru, jinde okno.
        const [i, j] = [s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]];
        if (s.len < 0.45) continue;
        if (k === 0 && place?.kind === 'lodzie' && s === place.wall) {
          const wall = loggiaWall(s, base);
          if (crafty) townWork(m, w, plan, wall, wall.mid, plan.craft!); else craftYard(m, w, plan, wall, plan.craft!, roof);
          continue;
        }
        if (doorSide(w, i, j, k) === (s.d + 2) % 4) plainDoor(m, s, s.mid, y0 + (k === 0 ? 0.05 : 0), masonry, desert);
        else windows(m, s, { rule, kind: windowKind(rule, mat, Math.max(1, k), Math.max(2, part.n), seed), variant: variantOf(seed, k), shutter }, y0, false, true);
        continue;
      }
      if ((corners || (part.free >= 0 && !desert && first.house!.quoins !== false)) && masonry) for (const left of [true, false]) if (outerCorner(segs[k]!, s, left)) quoins(m, s, left, y0 + (k === 0 ? 0.05 : 0), h - (k === part.n - 1 ? 0.08 : k === 0 ? 0.05 : 0), desert ? tint(c, 1.15) : mat.style === 'stone' && !flat ? tint(STONE, 1.1) : STONE);
      if (way) continue;
      if (desert && rule.rank === 'castle' && k === part.n - 1 && masonry) kasbahBand(m, s, y0 + h, c);
      if (desert && mat.style === 'mud' && !part.tower && k === part.n - 1) sahelTrim(m, s, y0, y0 + h, k === 0 ? base - 0.05 : y0 + h - 0.3, outerCorner(segs[k]!, s, true), false, c);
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
      // Ani do střechy sousedního domu v řadě, pod kterým věž pokračuje.
      if (part.free > 0 && k === part.free && w.isLand(s.x + dx, s.y + dy) && !next && housesMeet(w, s.x, s.y, dx, dy, k - 1)) continue;
      const kind = part.free >= 0 && k > 0 && k >= part.free ? (k === part.n - 1 || part.n > 3 ? (desert ? 'ajimez' : 'bifora') : desert ? 'horseshoe' : 'arch') : north && k > 0 ? 'sash' : windowKind(rule, mat, k, part.n, seed);
      if (north && k > 0) block(m, s, 0, s.len, 0, 0.016, y0 - 0.014, y0 + 0.014, STONE);
      const look: WindowStyle = { rule, kind, variant: variantOf(seed, k), shutter };
      const bridge = against ? -1 : plan.bridge(s.x, s.y, s.d);
      const yard = !against && rule.arcades && !part.tower && plan.court(s.x, s.y, s.d) && k < from + ARCADES;
      const walk = walkAt(k, s);
      if (walk) arcade(m, w, s, walkEnds(k, s), y0, h, { masonry, shape, color: c, ground: k === 0, hanging: walk.kind === 'yard' && from === 1 && k === 1, last: k === walk.last, roof });
      if (walk?.kind === 'yard') {
        if (k > 0 && (s.x + s.y) % 2 === 0) plainDoor(m, s, s.mid, y0, masonry, desert);
      }
      const front = against || yard ? undefined : fronts.get(frontKey(s.x, s.y, s.d));
      const gate = front !== undefined && shoreAt(s, 'molo');
      if (own?.kind === 'okno' && !(k === 0 && shoreAt(s, 'kolo'))) {
        if (k === 0 && front && walk?.kind === 'water') waterWalk(m, w, s, walkEnds(0, s), base, c, false);
        chosenWindows(s, own.shape, own.shape ? look : { ...look, kind: windowKind(rule, mat, Math.max(1, k), Math.max(2, part.n), seed) }, y0, masonry);
        continue;
      }
      if (blind(s, k)) { if (k === 0 && front && walk?.kind === 'water') waterWalk(m, w, s, walkEnds(0, s), base, c, false); continue; }
      if (front && walk?.kind === 'water') {
        // Arkáda nad vodou stojí na pilířích ze dna, nad ní může být ještě lodžie.
        if (k === 0) waterWalk(m, w, s, walkEnds(0, s), base, c, gate); else if (gate) { plainDoor(m, s, s.mid, y0, masonry, desert); glaze(k, s, look, y0, true); continue; }
      }
      const wish = k > 0 ? w.structureAt(s.x, s.y)!.house!.doors?.find((e) => e.d === s.d && e.k === k)?.kind : undefined;
      if (wish && !noDoor(wish) && s.len > 0.45) {
        // Dveře v patře vedou na balkon, nákladová vrata pod trám s kladkou.
        if (wish === 'vrata') gateway(m, w, s, rule, mat, y0 + 0.01, s.mid, true);
        else { if (!yard && !(next && next.n === k)) balcony(m, s, y0, masonry, desert); else plainDoor(m, s, s.mid, y0, masonry, desert); }
        glaze(k, s, look, y0, true, false, [s.mid - 0.29, s.mid + 0.29]);
        continue;
      }
      if (barn && k === 0) {
        // Vrata jsou proti sobě, aby vůz projel skrz.
        const through = door !== null && s.d === (door.d + 2) % 4 && (s.d % 2 === 0 ? s.y === door.y : s.x === door.x);
        const made = more.get(s);
        if ((s === door && plan.door!.kind !== 'dvirka') || through || (made && made.kind !== 'dvirka')) { gateway(m, w, s, rule, mat, base, s.mid); if (s === door) hayloft(m, w, s, base, h); } else if (s === door || made) doorway(m, w, s, rule, mat, base, 0, true, true); else barnWall(m, s, y0, h, seed);
        continue;
      }
      if (k === 0 && shoreAt(s, 'kolo')) continue;
      if (k === 0 && shoreAt(s, 'lavka') && s.len > 0.45) { plainDoor(m, s, s.mid, y0, masonry, desert); continue; }
      if (k > 0 && k === part.n - 1 && plan.craft === 'kozeluh') { dryLoft(m, s, y0, h, seed); continue; }
      if (k > 0 && k === part.n - 1 && plan.craft === 'barvir' && s.len > 0.5 && (s.d === (door?.d ?? 1) || s.d === ((door?.d ?? 1) + 2) % 4)) { clothPoles(m, s, y0, h, seed); continue; }
      if (s === benchWall && k === 0) { townWork(m, w, plan, s, s.mid, plan.craft!); continue; }
      if (s === yardWall && k === 0) { craftYard(m, w, plan, s, plan.craft!, roof); continue; }
      if (k === 0 && shoreAt(s, 'molo') && s.len > 0.45) { waterGate(m, s, y0, h, masonry, desert); continue; }
      if (front && k > 0 && s.len > 0.6 && !(next && next.n === k) && !(k < 3 && tall(s.x, s.y))) {
        const beside = [s.mid - 0.29, s.mid + 0.29];
        if (k === front.crane) { loadCrane(m, s, y0, h, seed); glaze(k, s, look, y0, true, false, beside); continue; }
        if (front.oriel > 0 && k >= front.oriel && k <= front.oriel + 1 && k !== front.crane) { if (k === front.oriel) oriel(m, s, y0, h, cutAt(w, s.x, s.y, k + 1) || blind(s, k + 1) ? 1 : Math.min(2, part.n - k, front.crane > k ? front.crane - k : 2), look, c, roof); glaze(k, s, look, y0, true, false, beside); continue; }
        if (front.balcony(k) && !(gate && k === 1)) { balcony(m, s, y0, masonry, desert); glaze(k, s, look, y0, true, false, beside); continue; }
      }
      if (k === 1 && shoreAt(s, 'molo') && s.len > 0.6 && venetian && !yard && !plan.grand && !(next && next.n === k)) { waterHall(m, s, y0, h); continue; }
      if (k === 1 && shoreAt(s, 'molo') && s.len > 0.45 && desert && !venetian && !yard && !(next && next.n === k)) { oriel(m, s, y0, h, 1, look, c, roof); glaze(k, s, look, y0, true, false, [s.mid - 0.29, s.mid + 0.29]); continue; }
      if (bridge === k && (k > 0 || s !== door) && s.len > 0.45) { doorway(m, w, s, rule, mat, y0, 0, false); if (!part.tower) glaze(k, s, look, y0, true); continue; }
      if (k === 0 && more.has(s)) {
        const { back, kind: made } = more.get(s)!;
        if (made === 'vrata') { gateway(m, w, s, rule, mat, base, s.mid); continue; }
        // Dvířka za arkádou stojí proti jejímu oblouku, ne za sloupkem.
        const at = back && walk?.kind === 'yard' ? bayAt(...walkEnds(0, s).front, s.mid) - s.mid : 0;
        doorway(m, w, s, rule, mat, base, at, true, back);
        glaze(k, s, look, y0, true);
        continue;
      }
      if (s === door && (plan.door!.kind === 'vrata' || (big && !yard) || (plan.door!.kind === undefined && (plan.craft === 'kolar' || plan.craft === 'bednar')))) { gateway(m, w, s, rule, mat, base, s.mid); continue; }
      if (s === door) {
        const wide = facade === 'risalit' && s.len > 0.64;
        const f = wide ? bulge(m, w, s, mat, c, y0, h, true, desert, part.n === 1, flat) : s;
        const selling = crafty ? false : market && toRoad(s) ? s.len > 0.62 : rule.rank === 'town' && !part.tower && !plan.sacred && part.n > 1 && s.len > 0.62 && bridge !== 0 && !straight && hash(seed, 61) < 0.6;
        const working = crafty && !place && !benchWall && !covered(s) && f === s && s.len > 0.62 && bridge !== 0 && !straight;
        if (working) { doorway(m, w, f, rule, mat, base, -0.22, true, plan.door!.kind === 'dvirka'); townWork(m, w, plan, s, s.mid + 0.13, plan.craft!); continue; }
        doorway(m, w, f, rule, mat, base, selling ? -0.2 : 0, true, plan.door!.kind === 'dvirka');
        if (selling) { shop(m, f, f.mid + 0.14, base, masonry, seed, !covered(s)); if (f.len > 0.3 && !covered(s) && !plan.craft) sign(m, f, f.mid - 0.05, base + 0.56, seed); } else if (f === s) decorate(k, s, c, mat, glaze(k, s, look, y0, true, part.tower), true); else windows(m, f, look, y0, true, part.tower);
        continue;
      }
      if (k === 0 && market && s.len > 0.4 && toRoad(s)) {
        // Vedle dveří pokračují další výklady, každý s jiným zbožím.
        const at = s.len > 0.85 ? [-0.23, 0.23] : [0];
        for (const [i, u] of at.entries()) shop(m, s, s.mid + u, base, masonry, Math.floor(hash(seed, ...spotSeed(w, s.x, s.y).slice(0, 2), i) * 1e6), !covered(s));
        continue;
      }
      if (next && next.n === k && !terraces.has(next) && s.len > 0.45) { terraces.add(next); terraceDoor(m, s, y0, masonry, desert); glaze(k, s, look, y0, true); continue; }
      const above = door && k > 0 && s.x === door.x && s.y === door.y && s.d === door.d && s.len > 0.45 && !yard;
      if (above && facade === 'risalit' && s.len > 0.64) { const f = bulge(m, w, s, mat, c, y0, h, false, desert, k === part.n - 1, flat); windows(m, f, look, y0, false, false, fitted(f, look, [f.mid - 0.25, f.mid + 0.25])); continue; }
      if (above && facade === 'oriel') {
        if (k === 1) { const mine = blind(s, 2) ? 1 : part.n - 1; oriel(m, s, y0, h, Math.min(2, mine), look, c, roof); }
        if (k <= 2) { glaze(k, s, look, y0, true, false, [s.mid - 0.29, s.mid + 0.29]); continue; }
      }
      if (above && facade === 'balcony' && k === 1) { balcony(m, s, y0, masonry, desert); glaze(k, s, look, y0, true); continue; }
      if (k > 0 && k < 3 && tall(s.x, s.y) && !yard && !(next && next.n >= k) && bridge <= 0 && (part.nave || !plan.within(s.x, s.y, s.d)) && ![1, 2].some((e) => w.structureAt(s.x, s.y)!.house!.doors?.some((o) => o.d === s.d && o.k === e && o.kind !== 'zadne'))) {
        if (k === 1) {
          for (const u of part.nave ? [s.mid] : cornered(k, s)?.places ?? [s.mid - 0.25, s.mid + 0.25]) if (u > 0.12 && u < s.len - 0.12) if (rule.look === 'town' && hash(seed, 89) < 0.6) grandWindow(m, s, u, y0 + 0.14, y0 + 2 * h - 0.22, hallGlass(s, y0), look.variant); else tallWindow(m, s, u, part.nave ? 0.22 : 0.15, y0 + 0.16, y0 + 2 * h - 0.14, look.variant, desert);
        }
        continue;
      }
      // Zvonice má nahoře vysoká okna, dřevěná, hrázděná a hliněná jen malá.
      if (church && part.tower && stuffOf(mat) !== 'stone') {
        if (desert && mat.style === 'mud') { toron(m, s, 0.12, s.len - 0.12, y0 + h * 0.72, 0.18); if (k > 0) sahelWindow(m, s, s.len / 2, y0 + h * 0.3, c, false); decorate(k, s, c, mat, null); continue; }
        if (!desert && k > 0) { if (k === part.n - 1 || k % 2 === 1) chapelWindow(m, s, s.len / 2, y0 + 0.15, y0 + h - 0.1, stuffOf(mat) as 'wood', chapelKind(seed)); decorate(k, s, c, mat, null); continue; }
      }
      if (rule.rank === 'church' && part.tower && k >= 2) { if (k === part.n - 1 || k % 2 === 1) tallWindow(m, s, s.len / 2, 0.24, y0 + 0.12, y0 + h - 0.1, look.variant, desert); decorate(k, s, c, mat, null); continue; }
      if (k === 0 && !part.tower && !plan.sacred && !against && plan.craft !== 'vodni_mlyn' && plan.craft !== 'vetrny_mlyn') {
        const places = cornered(k, s)?.places ?? [s.mid];
        const ground = groundLook(rule, mat, part.n, seed, ...spotSeed(w, s.x, s.y, s.d));
        if (isGone(w.structureAt(s.x, s.y)!.house, 'doplnek', s.d) && ground.extra && STANDING[ground.extra]) ground.extra = null;
        const made = groundWall(m, s, {
          rule, mat, look: ground, color: c, shutter, base, h, low: soleOf(w, s.x, s.y), seed: Math.floor(hash(seed, ...spotSeed(w, s.x, s.y, s.d)) * 1000),
          center: places[0] ?? null, open: !walk && !front && !covered(s) && !yard && !w.viaductAt(s.x, s.y),
        });
        if (made) { decorate(k, s, c, mat, null); continue; }
      }
      decorate(k, s, c, mat, glaze(k, s, look, y0, false, part.tower));
    }
  }
  for (let k = 0; k < top; k++) {
    const y0 = base + k * h;
    const common = (x: number, y: number) => {
      const cut = cutAt(w, x, y, k)!;
      const mat = materialAt(w, x, y, k);
      return { look: lookOf(cut, rule, mat, seed), extras: extrasOf(cut, rule, seed), masonry: isMasonry(mat), desert, color: color(mat, k), load: plan.partAt(x, y)!.n - 1 - k, seed: Math.floor(hash(seed, k, 134) * 1000) };
    };
    /** Smí se lodžie na téhle straně vysunout před zeď? Jen nad volný prostor bez arkády. */
    const bulges = (s: Seg): boolean => !s.party && k > 0 && !(lean !== null && s.d === lean.d) && !walkAt(k, s) && w.isLand(s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]) && !w.structureAt(s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]) && cutAt(w, s.x, s.y, k) !== null && common(s.x, s.y).extras.has('balkon');
    for (const s of gaps[k]!) {
      const o = common(s.x, s.y);
      const [dx, dy] = SIDES[s.d]!;
      const next = plan.partAt(s.x + dx, s.y + dy);
      // Do střechy nižší části, k sousedovi ani k hradbě se lodžie neotvírá.
      if (s.party || (lean !== null && s.d === lean.d) || (next && next.n === k && (!isFlat(next.shape) || next.shape === 'dome' || next.shape === 'cupolas'))) { block(m, s, 0, s.len, -0.03, 0, y0, y0 + h, o.color); continue; }
      if (k > 0 && inset[k]! < inset[k - 1]! - 1e-6) jetty(m, s, y0, inset[k - 1]! - inset[k]!);
      const walk = walkAt(k, s);
      if (walk) arcade(m, w, s, walkEnds(k, s), y0, h, { masonry: o.masonry, shape, color: o.color, ground: k === 0, hanging: walk.kind === 'yard' && from === 1 && k === 1, last: k === walk.last, roof });
      const exit = exitAt(s);
      const way = walk || (next && next.n === k) || plan.bridge(s.x, s.y, s.d) === k || (exit && exit.h >= y0 - 0.03 && exit.h < y0 + h - 0.03);
      const end = (right: boolean): End => endOf(around[k]!, s, right, (q) => (bulges(q) ? 1 : null)) ?? { kind: 'open', ext: 0, cap: false };
      // Na kraji mostu je za podlahou jen vzduch: zábradlí místo schodů.
      const foot = spot(s, s.mid, 0, 0.15);
      const brink = k === 0 && span !== null && (!w.isLand(s.x + dx, s.y + dy) || (w.viaductAt(s.x + dx, s.y + dy) !== span && base - w.ground(foot[0], foot[2]) > 0.3));
      cutFront(m, s, y0, h, { ...o, rail: (k > 0 && !way) || brink, out: s.len > ARCADE_MIN && bulges(s) && !way ? endsFrom(s.len, end(false), end(true)) : null });
      if (k === 0 && s.len > 0.45 && !walk && !brink) {
        // Schody z ulice do otevřeného přízemí.
        const drop = base + 0.05 - stepOf(w, s.x, s.y, foot[0], foot[2]);
        const n = Math.min(6, Math.ceil(drop / 0.12) - 1);
        if (!w.isLand(s.x + dx, s.y + dy) || !w.structureAt(s.x + dx, s.y + dy)) for (let i = 1; i <= n; i++) block(m, s, s.mid - 0.26, s.mid + 0.26, 0, 0.09 * i, soleOf(w, s.x, s.y), base + 0.05 - (drop * i) / (n + 1), tint(PLINTH, 1 + 0.03 * i));
      }
    }
    for (const [x, y] of tiles) if (cutAt(w, x, y, k) && !inside(x, y)) {
      const look = common(x, y);
      // Kde se pracuje, není místo na stůl k posezení.
      if (k === 0 && place?.kind === 'lodzie' && place.x === x && place.y === y) look.extras.delete('posezeni');
      cutRoom(m, w, x, y, k, y0, h, { ...look, inset: inset[k]! });
    }
  }
  const board = place && signWall(w, place, segs[1] ?? []);
  if (rule.rank === 'town' && plan.craft && (door || board)) {
    // Štít visí nad přízemím u kraje průčelí, aby ho nezakryl arkýř ani markýza.
    const k = board || plan.partAt(door!.x, door!.y)!.n > 1 ? 1 : 0;
    const s = board || segs[k]!.find((o) => o.x === door!.x && o.y === door!.y && o.d === door!.d);
    if (s) shopSign(m, s, s.len > 0.7 ? s.len - 0.09 : s.mid + 0.27, base + (k ? h + 0.22 : 0.58), plan.craft, seed, desert);
  }
  if (plan.craft === 'vetrny_mlyn') millBody(m, w, plan, tiles, inset[Math.max(0, plan.partAt(...tiles.reduce((a, b) => (plan.partAt(...b)!.n > plan.partAt(...a)!.n ? b : a)))!.n - 1)]!);
  const corner = turretAt(w, plan, segs, tiles, seed);
  if (corner) {
    const { s, n } = corner;
    const mat = materialAt(w, s.x, s.y, n - 1);
    const [[nx, nz], [tx, tz]] = [SIDES[s.d]!, SIDES[(s.d + 3) % 4]!];
    turret(m, s, spot(s, s.len, 0), [nx + tx, nz + tz], base, h, n, color(mat, n - 1), roof, desert);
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
      const wall = { ...s, ...segOf(s.x, s.y, s.d, s.d % 2 === 0 ? s.a[0] : s.a[1], s.d % 2 === 0 ? s.y : s.x, (s.d % 2 === 0 ? s.y : s.x) + 1) };
      const end = (right: boolean): End => {
        const [i, j, bx, by] = beside(s, right);
        if (plan.court(i, j, s.d) && inside(i, j)) return { kind: 'flat', ext: 0, cap: false };
        const corner = SIDES.findIndex(([dx, dy]) => dx === i - s.x && dy === j - s.y);
        if (plan.court(s.x, s.y, corner)) return { kind: 'outer', ext: 0, cap: false };
        const wing = plan.partAt(bx, by);
        if (wing && !inside(bx, by)) return from === 0 && !wing.tower && plan.court(bx, by, (corner + 2) % 4) ? { kind: 'inner', ext: inset[0]!, cap: wing.n > 1 } : { kind: 'wall', ext: inset[0]!, cap: false };
        return { kind: w.isLand(bx, by) && w.structureAt(bx, by) ? 'wall' : 'open', ext: 0, cap: false };
      };
      arcade(m, w, wall, endsFrom(1, end(false), end(true)), base, h, { masonry: isMasonry(materialAt(w, s.x, s.y, 0)), shape: desert ? 'horseshoe' : plan.body!.stuff === 'stone' ? 'pointed' : 'round', color: color(materialAt(w, s.x, s.y, 0)), ground: true, hanging: false, last: true, roof });
    }
  }
  if (plan.sacred && rule.rank !== 'church' && !desert) for (const p of plan.parts) if (p.nave) for (const s of segs[0]!) if (!s.party && plan.partAt(s.x, s.y) === p) buttress(m, w, s, base, p.n * h, STONE);
  const material = (x: number, y: number): { color: THREE.Color; masonry: boolean } => {
    const k = plan.partAt(x, y)!.n - 1;
    const mat = materialAt(w, x, y, k);
    return { color: color(mat, k), masonry: isMasonry(mat) };
  };
  if (!m.bare) houseRoof(m, w, plan, inset, material);
  if (w.clutter.size > 0) for (const [x, y] of tiles) for (let d = 0; d < 4; d++) if (roofClimbKind(w, x, y, d) && roofClimbProblem(w, x, y, d) === null) { m.mark('schody_strecha'); roofClimbModel(m, w, x, y, d); }
  const vines = (): void => {
    if (!vined) return;
    vinesOn(m, w, tiles.flatMap(([x, y]) => (w.structureAt(x, y)!.house!.vines ?? []).map((vine) => ({
      x, y, vine, seed: Math.floor(hash(seed, x - tiles[0]![0], y - tiles[0]![1], vine.d) * 1e6),
      floors: segs.slice(0, plan.partAt(x, y)?.n ?? 0).map((list, k) => { const s = list.find((o) => o.x === x && o.y === y && o.d === vine.d && !o.party && !o.cut); return s ? { s, y0: base + k * h, y1: base + (k + 1) * h } : null; }),
    }))), bareWall);
  };
  if (!north) { vines(); return; }
  // Průčelí nad vodou a do ulice se člení na úzké štíty, každý na šířku čtverce.
  const tiled = tint(coverOf(w, ...tiles[0]!, rule).color, 0.92 + 0.16 * hash(seed, 9));
  for (const p of plan.parts) {
    if (p.tiles.length === 1 || p.attached || p.tower) continue;
    for (const s of segs[p.n - 1]!) if (!s.party && s.len > 0.6 && plan.partAt(s.x, s.y) === p && (s.d === door?.d || fronts.has(frontKey(s.x, s.y, s.d)))) wallGable(m, s, base + p.n * h, rule.roof.pitch, material(s.x, s.y).color, tiled, seed + s.x * 7 + s.y * 13);
  }
  vines();
}

/** Podlaha arkády nad vodou, její piloty a zábradlí; před vchodem z vody je mezera. */
function waterWalk(m: MeshBuilder, w: World, s: Seg, e: ArcadeEnds, base: number, c: THREE.Color, gate: boolean): void {
  m.mark('arkada_voda');
  const D = ARCADE_DEPTH;
  const [u0, u1] = e.front;
  arcadePlate(m, s, e, D + 0.015, base, base, tint(STONE, 0.95));
  arcadePlate(m, s, e, D + 0.015, base - 0.055, base - 0.055, tint(STONE, 0.6), false);
  const over = (i: 0 | 1): number => e.back[i] + ((e.edge[i] - e.back[i]) * (D + 0.015)) / D;
  panel(m, s, over(0), over(1), base - 0.055, base, D + 0.015, tint(STONE, 0.95));
  for (const u of [u0 + 0.045, s.len / 3, (2 * s.len) / 3, u1 - 0.045]) { const p = spot(s, u, 0, D - 0.02); block(m, s, u - 0.045, u + 0.045, D - 0.07, D + 0.025, Math.min(base - 0.06, w.ground(p[0], p[2]) - 0.05), base - 0.055, tint(c, 0.8)); }
  for (const i of [0, 1] as const) if (e.open[i]) {
    const [a, b] = i ? [e.back[1] - 0.018, e.back[1]] : [e.back[0], e.back[0] + 0.018];
    block(m, s, a, b, 0, D + 0.014, base - 0.054, base - 0.001, tint(STONE, 0.95));
    block(m, s, a, b, 0, D - 0.03, base + 0.13, base + 0.15, STONE);
    for (let j = 1; j < 4; j++) block(m, s, (a + b) / 2 - 0.007, (a + b) / 2 + 0.007, (j * (D - 0.03)) / 4 - 0.007, (j * (D - 0.03)) / 4 + 0.007, base, base + 0.13, STONE);
  }
  const cuts = [u0, s.len / 3, (2 * s.len) / 3, u1];
  for (let i = 0; i < 3; i++) {
    if (gate && i === 1) continue;
    const [a, b] = [cuts[i]! + 0.02, cuts[i + 1]! - 0.02];
    if (b - a < 0.05) continue;
    block(m, s, a, b, D - 0.03, D - 0.012, base + 0.13, base + 0.15, STONE);
    const n = Math.max(2, Math.round((b - a) / 0.06));
    for (let j = 0; j < n; j++) { const u = a + ((j + 0.5) * (b - a)) / n; block(m, s, u - 0.007, u + 0.007, D - 0.028, D - 0.014, base, base + 0.13, STONE); }
  }
}

/** Nároží, na kterém má městský nebo církevní dům arkýř s vlastní střechou: volný roh, nejraději do ulice. */
function turretAt(w: World, plan: ReturnType<typeof housePlan>, segs: Seg[][], tiles: [number, number][], seed: number): { s: Seg; n: number } | null {
  const { rule } = plan;
  if (plan.shed || plan.lean || (rule.rank !== 'town' && rule.rank !== 'church') || tiles.length < 2 || hash(seed, 97) >= (rule.rank === 'town' ? 0.35 : 0.3)) return null;
  let best: { s: Seg; n: number } | null = null;
  let most = -Infinity;
  for (const s of segs[1] ?? []) {
    const part = plan.partAt(s.x, s.y)!;
    if (s.party || w.structureAt(s.x, s.y)!.house!.cuts || part.tower || part.nave || part.n > 4 || !outerCorner(segs[1]!, s, false)) continue;
    // Pravý roh zdi: další strana domu jde proti směru hodin.
    const [[ax, ay], [bx, by]] = [SIDES[s.d]!, SIDES[(s.d + 3) % 4]!];
    const round = [[ax, ay], [bx, by], [ax + bx, ay + by]].map(([i, j]) => [s.x + i!, s.y + j!] as const);
    if (round.some(([i, j]) => !w.isLand(i, j) || w.structureAt(i, j) || w.viaductAt(i, j))) continue;
    const score = round.filter(([i, j]) => roadAt(w, i, j)).length + hash(seed, ...spotSeed(w, s.x, s.y, s.d));
    if (score > most) { most = score; best = { s, n: part.n }; }
  }
  return best;
}

/** Nejvíc pater arkád nad sebou. */
export { ARCADES };


/** Čtverec vedle kusu zdi a čtverec šikmo před ním. */
function beside(s: Seg, right: boolean): [number, number, number, number] {
  const [nx, ny] = SIDES[s.d]!;
  const [tx, ty] = right ? [ny, -nx] : [-ny, nx];
  return [s.x + tx, s.y + ty, s.x + tx + nx, s.y + ty + ny];
}
/** Zeď domu nepokračuje: za koncem je kostel nebo jiný dům, který může mít do stejného dvora svou arkádu. */
function foreignEnd(w: World, plan: ReturnType<typeof housePlan>, s: Seg, right: boolean, k: number, last: number): End {
  const [ax, ay, bx, by] = beside(s, right);
  const [cx, cy] = [s.x + SIDES[s.d]![0], s.y + SIDES[s.d]![1]];
  const yards = courtyards(w);
  /** Kde končí arkáda domu na čtverci ke dvoru na (i, j), nebo null. */
  const level = (x: number, y: number, i: number, j: number): number | null => {
    const o = w.isLand(x, y) ? w.structureAt(x, y) : null;
    if (o?.type !== 'house' || o.ruined || !w.isLand(i, j) || !yards[w.tile(i, j)] || isHouseTower(w, x, y) || isShed(w, x, y)) return null;
    const rule = houseStyle(w, o);
    const from = arcadeFrom(rule);
    const n = o.house!.floors.length;
    if (!rule.arcades || k < from || k >= Math.min(n, from + ARCADES) || rule.floorHeight !== plan.rule.floorHeight || Math.abs(unitBase(w, x, y) - plan.base) > 0.02) return null;
    return Math.min(n, from + ARCADES) - 1;
  };
  const b = w.isLand(bx, by) ? w.structureAt(bx, by) : null;
  if (b?.type === 'house') {
    if (plan.partAt(bx, by) && inBody(plan.body, bx, by)) return k === 0 && plan.rule.arcades ? { kind: 'inner', ext: 0, cap: last > 0 } : { kind: 'wall', ext: 0, cap: false };
    const there = level(bx, by, cx, cy);
    // Patro souseda může být předsazené, jeho zeď proto stojí blíž než v přízemí.
    const ext = insetsOf(w, unitTiles(w, bx, by), houseStyle(w, b), k + 1)[k]!;
    return { kind: there === null ? 'wall' : 'inner', ext, cap: there !== null && there !== last };
  }
  if (b) return { kind: 'wall', ext: 0, cap: false };
  const there = level(ax, ay, bx, by);
  return there === null ? { kind: 'open', ext: 0, cap: true } : { kind: 'flat', ext: 0, cap: there !== last };
}

/** Spodek patra, které přečnívá, a krátké trámy pod ním. */
function jetty(m: MeshBuilder, s: Seg, y0: number, j: number): void {
  m.mark('presah');
  m.quad(spot(s, 0, y0, -j), spot(s, s.len, y0, -j), spot(s, s.len, y0), spot(s, 0, y0), tint(TIMBER, 0.8));
  panel(m, s, 0, s.len, y0, y0 + 0.05, 0.02, TIMBER);
  const n = Math.max(1, Math.round(s.len / 0.2));
  for (let i = 0; i < n; i++) { const u = ((i + 0.5) * s.len) / n; block(m, s, u - 0.014, u + 0.014, -j, 0.012, y0 - 0.032, y0, TIMBER); }
}

/** Rizalit: střed průčelí předstupuje, na nárožích má kvádry. Vrátí jeho líc. */
function bulge(m: MeshBuilder, w: World, s: Seg, mat: HouseMaterialRule, c: THREE.Color, y0: number, high: number, ground: boolean, desert: boolean, last: boolean, smooth: boolean): Seg {
  m.mark('rizalit');
  const D = 0.055;
  const h = last ? high - 0.085 : high; // nejvyšší patro skončí pod okapem
  const half = Math.min(0.37, s.mid - 0.005, s.len - s.mid - 0.005);
  const [u0, u1] = [s.mid - half, s.mid + half];
  block(m, s, u0, u1, 0, D - 0.002, y0, y0 + h - 0.022, c);
  if (ground) block(m, s, u0 - 0.015, u1 + 0.015, 0, D + 0.015, soleOf(w, s.x, s.y), y0 + 0.05, FOUNDATION);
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
  m.mark('operak');
  const low = soleOf(w, s.x, s.y);
  const at = [s.ends[0] ? 0.045 : 0, ...(s.ends[1] ? [s.len - 0.045] : [])];
  if (s.len < 0.45) return;
  for (const u of at) {
    block(m, s, u - 0.045, u + 0.045, 0, 0.13, low, base + high * 0.5, tint(c, 0.85));
    block(m, s, u - 0.045, u + 0.045, 0, 0.08, base + high * 0.5, base + high * 0.82, tint(c, 0.9));
  }
}

function plinth(m: MeshBuilder, w: World, segs: Seg[], base: number, desert: boolean): void {
  const c = desert ? paint(new THREE.Color('#a98d66'), Surface.Cyclopean) : FOUNDATION;
  const top = base + 0.05;
  for (const s of segs) {
    const low = soleOf(w, s.x, s.y);
    for (let y = top, i = 0; y > low; y -= 0.2, i++) panel(m, s, 0, s.len, Math.max(low, y - 0.2), y, 0, tint(c, 0.95 + 0.06 * hash(s.x, s.y, i)));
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
      const stone = tint(c, hash(seed, i, 3) > 0.5 ? 1.1 : 0.88);
      // Nakreslené zdivo má vlastní spáry, náhodné kameny a cihly by se s nimi tloukly.
      if (surfaceOf(stone) !== Surface.Plain) paint(stone, Surface.Patch);
      if (u > 0) panel(m, s, u, u + size[0], y, y + size[1] * 0.85, 0.006, stone);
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

