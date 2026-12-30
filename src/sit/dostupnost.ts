import type { Part } from '../ui/menu';

const ZATIM = 'na křivé síti zatím chybí';
/**
 * Co z klasické hry křivá síť ještě neumí. Menu tyhle věci ukáže zašedlé. Teď umí všechno; když v klasické hře něco přibude dřív,
 * zapíše se to sem a až to síť dožene, řádek se zase smaže.
 */
export const CHYBI: ReadonlySet<Part> = new Set<Part>([]);
export const chybi = (part: Part): string | null => (CHYBI.has(part) ? ZATIM : null);
