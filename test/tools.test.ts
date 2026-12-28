import { expect, it } from 'vitest';
import { TOOL_GROUPS, TOOLS } from '../src/ui/tools';

it('každý nástroj je v panelu právě jednou a má vlastní klávesu', () => {
  expect(TOOL_GROUPS.flatMap((g) => g.tools).sort()).toEqual(TOOLS.map((t) => t.id).sort());
  expect(new Set(TOOLS.map((t) => t.key)).size).toBe(TOOLS.length);
});
