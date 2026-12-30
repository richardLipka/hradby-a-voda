import { expect, it } from 'vitest';
import { BUILDING, GROUND, LAYERS, TREES } from '../src/sim/fire';
import { fireWeather } from '../src/sim/fuel';
import type { Rules, Season } from '../src/sim/rules';
import type { Climate, Tree, World } from '../src/sim/world';
import { custom, rules } from './helpers';

/** Měření pro ladění fire.json: MERENI=1 npx vitest run fireMereni vypíše tabulky, které jsou v docs/pozar.md. Bez MERENI se nic nepočítá. */
const N = 40;
const map = (climate: Partial<Climate>): World => custom(N, () => 2, { climate });
const step = (w: World, seconds: number): void => { for (let i = 0; i < seconds * 3; i++) w.fire!.step(1 / 3, fireWeather(w.climate)); };
const say = (rows: (string | number)[][]): void => { process.stderr.write(`\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n`); };
const num = (v: number): string => v.toFixed(1).replace('.', ',');
/** Kolik dílků za minutu urazí čelo požáru, který hoří po celé šířce mapy. */
function speed(climate: Partial<Climate>, prepare: (w: World) => void = () => {}): number {
  const w = map({ windDir: 0, ...climate });
  prepare(w);
  w.apply({ type: 'ignite', tiles: Array.from({ length: N - 2 }, (_, y) => w.tile(3, y + 1)) });
  const f = (): number => w.fire!.scorched + w.fire!.burning;
  step(w, 30);
  const a = f();
  step(w, 60);
  return (f() - a) / (N - 2);
}
/** Za jak dlouho chytne vrstva v buňce (13, 12), když hoří její soused; null = do dvou minut nechytne. */
function catches(layer: number, prepare: (w: World) => void, light: (w: World) => number[]): number | null {
  const w = map({});
  prepare(w);
  w.apply({ type: 'ignite', tiles: light(w) });
  for (let s = 1; s <= 120; s++) { step(w, 1); if (w.fire!.flame[w.tile(13, 12) * LAYERS + layer]! > 0) return s; }
  return null;
}
const time = (s: number | null): string => (s === null ? 'nechytne' : `${s} s`);
const pave = (w: World): void => w.apply({ type: 'road', tiles: Array.from({ length: (N - 2) ** 2 }, (_, i) => w.tile(1 + (i % (N - 2)), 1 + Math.floor(i / (N - 2)))), road: 'kocici' });
const house = (w: World, x: number, style: string, material: string, floors = 2): void => { for (let i = 0; i < floors; i++) w.apply({ type: 'build', structure: 'house', tiles: [w.tile(x, 12)], spec: { style, material }, free: true }); };
const tree = (w: World, x: number, species: string, state: Tree['state']): void => { w.trees[w.tile(x, 12)] = [{ species, size: 2, seed: 7, ox: 0, oy: 0, state, wet: 0 }]; w.rev.trees++; };

it.runIf(process.env.MERENI)('měření požáru', () => {
  const winds = [0, 0.25, 0.5, 1];
  say([['Tráva, dílků za minutu', ...winds.map((v) => (r => r.fire.windNames.find(([, n]) => n === v)![0])(rules as Rules))], ['---', ...winds.map(() => '---')],
    ...([['Jaro, 15 °C', 'spring', 15], ['Jaro, 30 °C', 'spring', 30], ['Léto, 20 °C', 'summer', 20], ['Léto, 32 °C', 'summer', 32], ['Podzim, 12 °C', 'autumn', 12], ['Podzim, 25 °C', 'autumn', 25]] as [string, Season, number][])
      .map(([n, season, temperature]) => [n, ...winds.map((wind) => num(speed({ season, temperature, wind })))]),
    ['Zralé obilí, 20 °C', ...winds.map((wind) => num(speed({ wind }, (w) => w.apply({ type: 'field', tiles: Array.from({ length: (N - 2) ** 2 }, (_, i) => w.tile(1 + (i % (N - 2)), 1 + Math.floor(i / (N - 2)))), crop: 'psenice' }))))]]);
  say([['Dům chytne od souseda', 'střecha', 'vnitřek'], ['---', '---', '---'],
    ...([['Kamenný městský od kamenného hradního', 'hradni', 'kamen', 'mestska', 'kamen'], ['Cihlový městský od dřevěného', 'mestska', 'drevo', 'mestska', 'cihla'], ['Pouštní hliněný od pouštního', 'poustni', 'hlina', 'poustni', 'hlina'], ['Doškový dřevěný od doškového', 'vesnicka', 'drevo', 'vesnicka', 'hlina']] as const).map(([n, a, m, b, k]) => {
      const prepare = (w: World): void => { pave(w); house(w, 12, a, m); house(w, 13, b, k); };
      return [n, ...[BUILDING + 1, BUILDING].map((l) => time(catches(l, prepare, (w) => [w.tile(12, 12)])))];
    }),
    ...['kamen', 'drevo'].map((k) => [`${k === 'kamen' ? 'Kamenný' : 'Dřevěný'} městský od hořící trávy`, ...[BUILDING + 1, BUILDING].map((l) => time(catches(l, (w) => house(w, 13, 'mestska', k), (w) => [w.tile(12, 11), w.tile(12, 12), w.tile(12, 13)])))])]);
  say([['Strom chytne', 'od trávy pod sebou', 'od hořícího suchého dubu vedle'], ['---', '---', '---'],
    ...([['Suchý dub', 'dub', 'dead'], ['Smrk', 'smrk', 'alive'], ['Živý dub', 'dub', 'alive']] as const).map(([n, k, s]) => [n,
      time(catches(TREES, (w) => tree(w, 13, k, s), (w) => [w.tile(12, 11), w.tile(12, 12), w.tile(12, 13)])),
      time(catches(TREES, (w) => { pave(w); tree(w, 12, 'dub', 'dead'); tree(w, 13, k, s); }, (w) => [w.tile(12, 12)]))])]);
  expect(GROUND).toBe(0);
}, 110000);
