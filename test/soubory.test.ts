import { expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { readFile } from '../src/ui/filesDialog';
import { custom, rules } from './helpers';

it('soubor se pozná podle obsahu: hra, mapa i město z křivé sítě', () => {
  const w = custom(4, () => 2);
  const game = readFile(JSON.stringify(w.save()));
  expect(game.kind).toBe('hra');
  expect(World.load(game.data as ReturnType<World['save']>, rules).save()).toEqual(w.save());
  expect(readFile(JSON.stringify(w.toMap('x', 'X', ''))).kind).toBe('mapa');
  for (const town of [{ mrizka: {}, domy: {}, stavby: {} }, { mrizka: {}, obec: { domy: [] } }, { teren: { urovne: '01' } }]) expect(readFile(JSON.stringify(town)).kind).toBe('mesto');
});

it('cizí nebo poškozený soubor odmítne', () => {
  for (const text of ['', 'ahoj', '{', 'null', '5', '[]', '{}', '{"domy":5}', '{"format":"jiny","domy":{}}']) expect(() => readFile(text)).toThrow('není uložená hra ani mapa');
});
