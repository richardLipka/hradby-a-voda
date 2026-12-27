/** Kolik buněk vody připadá na hranu čtverce. Musí být liché, aby střed čtverce měl vlastní buňku. */
export const SUB = 5;
/** Hrana buňky vody (čtverec mapy má hranu 1). */
export const DX = 1 / SUB;
/** Výška jedné úrovně terénu. */
export const LEVEL_H = 0.5;
/** Rozsah úrovní terénu; 0 je těsně nad mořem. */
export const MAX_LEVEL = 15;
export const MIN_LEVEL = -10;
/** Největší převýšení čtverce, které jednotka přejde. */
export const MAX_WALK_STEP = 2;
/** Hladina moře na okraji mapy; pevnina úrovně 0 je těsně nad ní. */
export const SEA_LEVEL = -0.12;
/** Pevná „úroveň“ krajních bodů mapy (hluboká voda, stok). */
export const OUTER_LEVEL = -2;
export const MAX_TREES = 5;
/** Počet kroků simulace za sekundu herního času. */
export const TICKS_PER_SECOND = 30;
/** Voda se počítá jemněji než zbytek hry. */
export const WATER_SUBSTEPS = 2;

/** Osm směrů po 45°, od východu po směru hodinových ručiček (y roste k jihu). */
export const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1],
];
