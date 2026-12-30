import { describe, expect, it } from 'vitest';
import { PREDVOLBY, uprav, vytvor, zmer } from '../src/sit/generator';
import { rovina } from '../src/sit/krajina';
import { NEJVIC_BUNEK, rozsir, type Smer } from '../src/sit/rozsireni';
import { rozsirTeren } from '../src/sit/tvarovani';

describe('zvětšení mapy', () => {
  it.each(Object.keys(PREDVOLBY))('%s: staré buňky zůstanou a nové navazují', (name) => {
    const volby = { ...PREDVOLBY[name], velikost: 8 };
    const g = vytvor(volby);
    for (const smer of ['k', 's', 'v', 'j', 'z'] as Smer[]) {
      const n = rozsir(g, uprav(volby), smer, 5)!;
      expect(n.quads.length).toBeGreaterThan(g.quads.length * 1.1);
      expect(n.quads.slice(0, g.quads.length)).toEqual(g.quads);
      expect(n.P.slice(0, g.P.length)).toEqual(g.P);
      n.sousedi.forEach((l, i) => l.forEach((j) => { if (j >= 0) expect(n.sousedi[j]).toContain(i); }));
      if (name !== 'Vír') expect(zmer(n).spatne).toBe(0);
      expect(vytvor({ ...volby, rozsireni: `${smer}5` })).toEqual(n);
    }
  });
  it('terén na staré části se nezmění a nesmysly v nastavení se vynechají', () => {
    const g = vytvor({ velikost: 6 });
    const t = rovina(g);
    t.urovne.forEach((_, i) => { t.urovne[i] = i % 5; });
    const n = vytvor({ velikost: 6, rozsireni: 'v4' });
    expect(rozsirTeren(g, t, n).urovne.slice(0, g.P.length)).toEqual(t.urovne);
    expect(uprav({ rozsireni: 'k4,x9,v99,j6,' }).rozsireni).toBe('k4,j6');
    expect(vytvor({ velikost: 40, rozsireni: 'k12,k12' }).quads.length).toBeLessThanOrEqual(NEJVIC_BUNEK);
  });
});
