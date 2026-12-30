import type { Part } from '../ui/menu';

const ZATIM = 'na křivé síti zatím chybí';
/**
 * Co z klasické hry křivá síť ještě neumí. Menu tyhle věci ukáže zašedlé, takže je na první pohled vidět, co zbývá dodělat.
 * Až něco přibude, stačí odsud smazat řádek.
 */
export const CHYBI: ReadonlySet<Part> = new Set<Part>([
  // Celé nástroje
  'inspect', 'moat', 'trim', 'fill', 'terrace', 'measure',
  // Volby uvnitř nástrojů, které jinak fungují
  'ruined', 'wildGully', 'kinds',
  // Lišta a panely vpravo
  'stock', 'time', 'season', 'arrows', 'drawings',
]);
export const chybi = (part: Part): string | null => (CHYBI.has(part) ? ZATIM : null);
