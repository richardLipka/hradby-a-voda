import { expect, it } from 'vitest';
import { CHYBI, chybi } from '../src/sit/dostupnost';
import { TOOLS } from '../src/ui/tools';

it('křivá síť umí každý nástroj klasické hry', () => {
  expect(TOOLS.filter((t) => chybi(t.id) !== null).map((t) => t.id)).toEqual([]);
  expect([...CHYBI]).toEqual([]);
});
