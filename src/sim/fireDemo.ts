import { hash } from './hash';
import type { Climate, Tree } from './world';

/**
 * Ukázka šíření požáru. Popisuje se místy na ploše 48 × 48, ne čtverci, takže z téhož plánu vznikne klasická mapa i město na křivé síti.
 * Od západu k východu: louka, kde začne hořet, obilí, vesnice s doškovými střechami, kamenná hradba s dřevěným ochozem, řeka a město.
 */
export const DEMO_SIZE = 48;
export const DEMO_CLIMATE: Partial<Climate> = { season: 'summer', temperature: 32, wind: 0.5, windDir: 0, time: 15 };
/** Kde na začátku hoří. */
export const DEMO_FIRES: readonly (readonly [number, number])[] = [[3.5, 19.5], [3.5, 29.5]];
export const DEMO_WALL = { x: 30.5, from: 6.5, to: 42.5, gate: 24.5, /** Mezi těmihle místy má zeď dřevěný ochoz. */ gallery: [12, 37] } as const;
export const DEMO_ROAD = { z: 24.5, from: 10.5, to: 45.5 } as const;
export const DEMO_BRIDGES = [{ kind: 'povozy', z: 24.5 }, { kind: 'kamenny', z: 36.5 }] as const;
export const DEMO_RIVER = [34, 38] as const;
export interface DemoHouse { x: number; z: number; style: string; floors: string[]; long: boolean }
export const DEMO_HOUSES: DemoHouse[] = [
  ...([[19.5, 17.5, 'drevo', 1], [23.5, 16.5, 'hlina', 1], [26.5, 18.5, 'drevo', 1], [19.5, 21.5, 'hrazdeni', 1], [27.5, 21.5, 'hlina', 0], [19.5, 27.5, 'drevo', 1], [23.5, 31.5, 'drevo', 1], [27.5, 28.5, 'hlina', 1], [19.5, 32.5, 'hlina', 1], [27.5, 32.5, 'drevo', 0]] as const)
    .map(([x, z, m, long]) => ({ x, z, style: 'vesnicka', floors: [m], long: long === 1 })),
  ...([[40.5, 21.5], [43.5, 21.5], [40.5, 28.5], [43.5, 28.5]] as const).map(([x, z], i) => ({ x, z, style: 'mestska', floors: ['cihla', i % 2 ? 'hrazdeni' : 'cihla'], long: true })),
];

/** Úroveň terénu v místě; u okraje mapy klesá k moři. */
export function demoLevel(x: number, z: number): number {
  const river = Math.abs(x - 36);
  const shore = Math.min(x, z, DEMO_SIZE - x, DEMO_SIZE - z);
  if (river < 1.4) return -1;
  if (river < 2.3) return 1;
  // Kopec na jihu: do svahu se oheň žene rychleji.
  const hill = Math.max(0, 6 - Math.hypot(x - 17, z - 41) * 0.75);
  return Math.round(shore < 1.5 ? 1 : 2 + (shore < 3 ? hill * 0.4 : hill));
}
export interface DemoSpot { soil?: string; road?: string; crop?: string; item?: string; trees: Tree[] }
/** Co je na místě mimo domy, hradbu a cestu. */
export function demoSpot(x: number, z: number, seed: number): DemoSpot {
  const r = (k: number): number => hash(seed, k, 401);
  const plant = (species: string[], size: number, state: Tree['state'] = 'alive', forest = false): Tree => ({
    species: species[Math.floor(r(1) * species.length)]!, size, seed: Math.floor(r(2) * 1e6), ox: Math.round((r(3) - 0.5) * 500) / 1000, oy: Math.round((r(4) - 0.5) * 500) / 1000, state, wet: 0, ...(forest ? { forest: true } : {}),
  });
  if (x > DEMO_RIVER[0] - 0.7 && x < DEMO_RIVER[1] + 0.7) return { trees: [] };
  if (x > 29 && x < 32) return { trees: [] };
  if (x > 21.5 && x < 26.5 && z > 22 && z < 27) return { road: 'kocici', trees: [] };
  // Dlážděné město s taškovými střechami oheň přečká spíš než doškové chalupy v trávě.
  if (x > 39.3 && x < 46 && z > 19.5 && z < 30.5) return { road: 'rovny', trees: [] };
  const out: DemoSpot = { trees: [] };
  const inside = x > 1.5 && x < DEMO_SIZE - 1.5 && z > 1.5 && z < DEMO_SIZE - 1.5;
  if (!inside || Math.abs(z - DEMO_ROAD.z) < 1) return out;
  if (x > 10 && x < 17 && z > 15 && z < 34) return { crop: 'psenice', trees: [] };
  // Smrkový les na severu, na jihu listnatý na kopci; uprostřed louky pruh suchých stromů.
  if (x < 29 && z < 12) { if (r(0) < 0.62) out.trees.push(plant(['smrk', 'borovice', 'jedle'], 1 + Math.floor(r(5) * 3), 'alive', true)); return out; }
  if (x < 29 && z > 37) { if (r(0) < 0.6) out.trees.push(plant(['dub', 'buk', 'briza'], 1 + Math.floor(r(5) * 3), r(6) < 0.12 ? 'dead' : 'alive')); return out; }
  if (x < 9 && z > 13 && z < 36) { if (r(0) < 0.16) out.trees.push(plant(['jablon', 'tresen'], 1 + Math.floor(r(5) * 2), 'dead')); return out; }
  if (x > 17 && x < 29) { if (r(0) < 0.07) out.item = ['seno', 'drevnik', 'susak_sena'][Math.floor(r(7) * 3)]!; else if (r(0) > 0.94) out.trees.push(plant(['jablon', 'lipa'], 2)); return out; }
  if (x > 38 && r(0) < 0.14) out.trees.push(plant(['borovice', 'dub', 'liska'], 1 + Math.floor(r(5) * 3)));
  return out;
}
