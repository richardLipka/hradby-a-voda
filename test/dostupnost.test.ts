import { expect, it } from 'vitest';
import { chybi } from '../src/sit/dostupnost';
import { TOOLS } from '../src/ui/tools';

it('menu na křivé síti ukazuje jako chybějící přesně to, co síť neumí', () => {
  const jde = TOOLS.filter((t) => chybi(t.id) === null).map((t) => t.id).sort();
  // Každý z těchhle nástrojů má v stavitel.ts svou obsluhu; nový se sem připíše, až ji dostane.
  expect(jde).toEqual(['bridge', 'clutter', 'culvert', 'door', 'drain', 'erase', 'gate', 'gully', 'hill', 'house', 'lake', 'level', 'loggia', 'lower', 'raise', 'road', 'rock', 'smooth', 'soil', 'source', 'tower', 'tree', 'unit', 'wall']);
  expect(chybi('inspect')).toMatch(/chybí/);
});
