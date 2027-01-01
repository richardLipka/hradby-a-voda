import type { UnitRule } from '../rules';

/** Formace pluku: kde vůči středu kdo stojí. Čistá geometrie, o mapě nic neví. */
export const FORMATIONS = { rada: 'Řada', ctverec: 'Čtverec', klin: 'Klín', zastup: 'Zástup', kruh: 'Kruh', volne: 'Volně' } as const;
export type Formation = keyof typeof FORMATIONS;

/** K čemu kdo ve formaci je: kopí, ostatní pěchota, střelci, jízda, jízdní střelci. */
export type Part = 'spear' | 'foot' | 'shooter' | 'rider' | 'archer';
export const partOf = (u: UnitRule): Part => (u.mounted ? (u.shot ? 'archer' : 'rider') : u.shot ? 'shooter' : u.brace ? 'spear' : 'foot');
export const PARTS: readonly Part[] = ['spear', 'foot', 'shooter', 'rider', 'archer'];

/** Místo ve formaci: f dopředu, r doprava, ve čtvercích od středu. */
export interface Slot { f: number; r: number; part: Part }

/** Rozestup lidí odpovídá třem místům na čtverec; koně stojí ob jedno. */
const STEP = 1 / 3;
const RIDE = 2 * STEP;
const LOOSE = 0.8;
const mounted = (p: Part): boolean => p === 'rider' || p === 'archer';
const list = (n: Record<Part, number>, parts: readonly Part[]): Part[] => parts.flatMap((p) => Array.from({ length: n[p] }, () => p));

/** Řada o šířce w od středu ven: 0, 1, −1, 2, −2… První v seznamu stojí uprostřed. */
const across = (n: number): number[] => Array.from({ length: n }, (_, i) => (i % 2 ? 1 : -1) * Math.ceil(i / 2));

/** Řady po w lidech za sebou od f dozadu; vrátí, kde končí. */
function rows(out: Slot[], who: readonly Part[], w: number, f: number, gap: number, deep = gap): number {
  for (let i = 0; i < who.length; i += w) {
    const row = who.slice(i, i + w);
    across(row.length).forEach((k, j) => out.push({ f, r: k * gap, part: row[j]! }));
    f -= deep;
  }
  return f;
}

/**
 * Místa pro daný počet lidí. Vpředu stojí kopiníci a pěchota, střelci vždycky až za nimi, jízda na křídlech a jízdní střelci vzadu.
 * depth = kolik řad má obrana ve tvaru Řada.
 */
export function slots(n: Record<Part, number>, shape: Formation, depth: number): Slot[] {
  const out: Slot[] = [];
  const front = list(n, ['spear', 'foot']);
  const all = PARTS.reduce((s, p) => s + n[p], 0);
  switch (shape) {
    case 'klin': {
      // Špička a za ní vždycky o jednoho víc; jízda jede první.
      const who = list(n, ['rider', 'spear', 'foot', 'shooter', 'archer']);
      let f = 0;
      for (let i = 0, w = 1; i < who.length; w++) {
        const row = who.slice(i, i + w);
        const gap = row.some(mounted) ? RIDE : STEP;
        row.forEach((part, k) => out.push({ f, r: (k - (row.length - 1) / 2) * gap, part }));
        i += w;
        f -= gap;
      }
      break;
    }
    case 'zastup': {
      let f = rows(out, list(n, ['rider']), 2, 0, RIDE);
      f = rows(out, [...front, ...list(n, ['shooter'])], 3, f, STEP);
      rows(out, list(n, ['archer']), 2, f - (n.archer ? STEP : 0), RIDE);
      break;
    }
    case 'kruh': {
      // Uvnitř střelci a koně, kolem nich pěchota a úplně venku kopí.
      const inside = list(n, ['shooter', 'archer', 'rider']);
      let used = 0;
      let radius = 0;
      const ring = (who: readonly Part[], gap: number): void => {
        for (let i = 0; i < who.length;) {
          const fit = radius < 0.1 ? 1 : Math.max(1, Math.floor((2 * Math.PI * radius) / gap));
          const row = who.slice(i, i + fit);
          row.forEach((part, k) => { const a = (k / row.length) * 2 * Math.PI; out.push({ f: Math.cos(a) * radius, r: Math.sin(a) * radius, part }); });
          i += row.length; used += row.length; radius += gap;
        }
      };
      ring(inside.filter((p) => !mounted(p)), STEP);
      if (n.archer + n.rider > 0) { if (used > 0) radius += STEP; ring(inside.filter(mounted), RIDE); }
      // Obrana má uzavřít celý kruh, i když je jí málo; přebytek tvoří další řadu uvnitř.
      const gap = 0.4;
      const wide = Math.max(radius + (used > 0 ? 0.15 : 0), 0.45);
      const outer = Math.max(1, Math.floor((2 * Math.PI * (wide + STEP)) / gap));
      const deep = front.length > outer;
      radius = Math.max(wide, (deep ? front.length / 2 : front.length) * gap / (2 * Math.PI));
      const cut = deep ? Math.ceil(front.length * (radius + STEP) / (2 * radius + STEP)) : front.length;
      for (const [who, far] of [[front.slice(0, cut), deep ? radius + STEP : radius], [front.slice(cut), radius]] as const) who.forEach((part, k) => { const a = (k / who.length) * 2 * Math.PI; out.push({ f: Math.cos(a) * far, r: Math.sin(a) * far, part }); });
      return out;
    }
    case 'volne': {
      const who = [...front, ...list(n, ['rider', 'shooter', 'archer'])];
      const w = Math.max(2, Math.ceil(Math.sqrt(who.length) * 1.2));
      who.forEach((part, i) => { const row = Math.floor(i / w); const k = across(w)[i % w]!; out.push({ f: -row * LOOSE, r: (k + (row % 2) / 2) * LOOSE, part }); });
      break;
    }
    default: {
      // Řada a čtverec se liší jen šířkou.
      const foot = front.length + n.shooter;
      const square = shape === 'ctverec';
      const first = square ? Math.ceil(Math.sqrt(foot)) : Math.ceil(front.length / depth);
      // Střelci nepřesahují obranu, dokud by jich za ní nestály víc než tři řady.
      const back = square ? first : front.length > 0 ? Math.max(Math.min(first, n.shooter), Math.ceil(n.shooter / 3)) : Math.ceil(n.shooter / depth);
      let f = rows(out, front, Math.max(1, first), 0, STEP);
      if (front.length > 0 && n.shooter > 0) f -= STEP;
      f = rows(out, list(n, ['shooter']), Math.max(1, back), f, STEP);
      const riders = list(n, ['rider']);
      const wide = (k: number): number => (square ? Math.ceil(Math.sqrt(k)) : Math.ceil(k / Math.min(depth, 2)));
      if (foot === 0) f = rows(out, riders, Math.max(1, wide(riders.length)), 0, RIDE);
      else if (square) f = rows(out, riders, Math.max(1, Math.floor(first / 2)), f - STEP, RIDE);
      else {
        // Jízda na obou křídlech vedle obrany, po dvou za sebou.
        const edge = Math.max(0, ...out.map((s) => Math.abs(s.r))) + RIDE + STEP;
        riders.forEach((part, i) => { const side = i % 2 ? -1 : 1; const k = Math.floor(i / 2); out.push({ f: -(k % 2) * RIDE, r: side * (edge + Math.floor(k / 2) * RIDE), part }); });
      }
      const archers = list(n, ['archer']);
      const broad = square ? Math.ceil(Math.sqrt(archers.length)) : Math.max(Math.ceil(archers.length / 3), Math.min(archers.length, Math.floor(Math.max(first, back) / 2)));
      rows(out, archers, Math.max(1, broad), foot + riders.length > 0 ? f - STEP : 0, RIDE);
    }
  }
  if (all === 0) return out;
  // Střed formace leží v prostředku její hloubky, zaokrouhlený na celá místa, aby řady seděly na čtverce.
  const fs = out.map((s) => s.f);
  const mid = Math.round((Math.max(...fs) + Math.min(...fs)) / 2 / STEP) * STEP;
  for (const s of out) s.f -= mid;
  return out;
}
