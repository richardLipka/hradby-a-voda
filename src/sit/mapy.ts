import { PREDVOLBY, type Volby } from './generator';
import { type Plan, PLANS } from '../sim/armyDemo';
import type { UKAZKY_TERENU } from './tvarovani';
import { velikostPlanu } from './ukazkaVojska';

/** Hotové mapy pro stavění města: tvar sítě a terén na ní. Další si hráč udělá v editoru. */
export const MAPY: Record<string, { sit: Partial<Volby>; teren: keyof typeof UKAZKY_TERENU; /** K mapě patří hotové město a na začátku v ní hoří. */ pozar?: true; /** Rozestavěné vojsko a terén podle plánu. */ vojsko?: Plan }> = {
  'Ostrov': { sit: PREDVOLBY['Townscraper']!, teren: 'Rovina' },
  'Město u jezera': { sit: { ...PREDVOLBY['Townscraper'], velikost: 12 }, teren: 'Jezero v kotlině' },
  'Údolí s řekou': { sit: { ...PREDVOLBY['Townscraper'], velikost: 12 }, teren: 'Údolí s řekou' },
  'Hora s jezírkem': { sit: { ...PREDVOLBY['Velké 5–7úhelníky'], velikost: 12 }, teren: 'Hora s jezírkem' },
  'Kruhové město': { sit: PREDVOLBY['Kruhové město']!, teren: 'Rovina' },
  'Zvlněná krajina': { sit: { ...PREDVOLBY['Rozety'], velikost: 12 }, teren: 'Zvlněná krajina' },
  'Požár': { sit: { ...PREDVOLBY['Townscraper'], velikost: 24 }, teren: 'Rovina', pozar: true },
  ...Object.fromEntries(PLANS.map((p) => [p.name, { sit: { ...PREDVOLBY['Townscraper'], velikost: velikostPlanu(p) }, teren: 'Rovina' as const, vojsko: p }])),
};
