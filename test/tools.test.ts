import { expect, it } from 'vitest';
import { iconSvg } from '../src/ui/icons';
import { TOOL_GROUPS, TOOLS, toolsFor } from '../src/ui/tools';

it('každý nástroj je v panelu právě jednou a má vlastní klávesu', () => {
  expect(TOOL_GROUPS.flatMap((g) => g.tools).sort()).toEqual(TOOLS.map((t) => t.id).sort());
  const keys = TOOLS.filter((t) => !t.net).map((t) => t.key);
  expect(new Set(keys).size).toBe(keys.length);
  // Nástroje křivé sítě se v klasické hře neukážou, naopak na síti je vidět všechno.
  expect(TOOL_GROUPS.flatMap((g) => toolsFor(g.tools, false)).some((id) => ['smooth', 'lake', 'drain'].includes(id))).toBe(false);
  expect(TOOL_GROUPS.flatMap((g) => toolsFor(g.tools, true)).length).toBe(TOOLS.length);
});

it('každý nástroj má vlastní obrázek', () => {
  const icons = TOOLS.map((t) => iconSvg(t.id));
  for (const svg of icons) {
    expect(svg).toMatch(/^<svg viewBox="0 0 32 32"[^>]*>(<(path|circle)( [\w-]+="[^"<>]+"){1,9} ?\/>)+<\/svg>$/);
    expect(svg).not.toMatch(/undefined|NaN/);
  }
  expect(new Set(icons).size).toBe(TOOLS.length);
});
