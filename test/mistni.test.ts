import { describe, expect, it } from 'vitest';
import { type Mrizka, uprav, vypukla, vytvor, zmer } from '../src/sit/generator';
import { ctiMistni, type DruhMistni, MISTNI, type Mistni, pisMistni, uprava } from '../src/sit/mistni';
import { edgesOf } from '../src/sit/sit';

const rovna = vytvor({ zaklad: 'ctverce', tvar: 'ctverec', velikost: 11 });
const krok = (druh: DruhMistni, x = 0, z = 0, o: Partial<Mistni> = {}): Mistni => ({ druh, po: 0, x, z, r: 4, s: druh === 'smycka' ? 1 : 0.7, x2: x + 2, z2: z + 1, ...o });
const DRUHY = Object.keys(MISTNI) as DruhMistni[];
const dobra = (g: Mrizka): void => {
  for (const q of g.quads) { expect(new Set(q).size).toBe(4); expect(vypukla(g.P, q)).toBe(true); }
  for (const l of edgesOf(g.quads).values()) expect(l.length).toBeLessThanOrEqual(2);
  g.sousedi.forEach((s, i) => s.forEach((j, k) => { if (j < 0) return; const [a, b] = [g.quads[i]![k]!, g.quads[i]![(k + 1) % 4]!]; const e = g.quads[j]!.findIndex((p, m) => p === b && g.quads[j]![(m + 1) % 4] === a); expect(e).toBeGreaterThanOrEqual(0); expect(g.sousedi[j]![e]).toBe(i); }));
};

describe('místní křivosti', () => {
  it.each(DRUHY)('%s: na čtvercové i křivé síti nechá buňky vypuklé a daleko od místa nic nezmění', (druh) => {
    for (const g of [rovna, vytvor({ velikost: 11 })]) for (const [x, z] of [[0, 0], [2.3, -1.7], [-4, 3]] as const) {
      const n = uprava(g, krok(druh, x, z));
      // Na čtvercích není co rovnat ani vyhlazovat.
      if (!['narovnat', 'vyhladit'].includes(druh)) expect(n.sila, `${druh} ${x} ${z}`).toBeGreaterThan(0.15);
      dobra(n.g);
      const dosah = druh === 'smycka' ? 12.5 : druh === 'zlom' || druh === 'posuv' ? 8 : 4.01;
      g.P.forEach((p, i) => { if (Math.hypot(p[0] - x, p[1] - z) > dosah || g.rim.has(i)) if (druh === 'smycka' || Math.hypot(p[0] - x, p[1] - z) > dosah) expect(n.g.P[i]).toEqual(p); });
      if (['tah', 'vir', 'vydut', 'stahni', 'zlom', 'posuv'].includes(druh)) expect(n.g.P).not.toEqual(g.P);
    }
  });
  it('smyčka je opravdu uzavřená: po protějších hranách se dojde zpátky na začátek', () => {
    for (const s of [1, 2, 3]) {
      const { g } = uprava(rovna, krok('smycka', 0.5, 0.5, { s, r: 3 }));
      const novych = g.quads.length - rovna.quads.length;
      expect(novych % s).toBe(0);
      for (let n = 0; n < s; n++) {
        const start = rovna.quads.length + (n * novych) / s;
        // Kudy ven z první nové buňky: přes hranu sousedící s další buňkou téhož prstence.
        let [i, e] = [start, g.sousedi[start]!.indexOf(start + 1)];
        const prosel = new Set<number>();
        do { prosel.add(i); const j = g.sousedi[i]![e]!; e = (g.sousedi[j]!.findIndex((o, k) => o === i && g.quads[j]![k] === g.quads[i]![(e + 1) % 4]) + 2) % 4; i = j; } while (i !== start && prosel.size < 999);
        expect(prosel.size).toBe(novych / s);
      }
      expect(zmer(g).spatne).toBe(0);
    }
  });
  it('zlom udělá z rovné čáry špičku a posuv ji přetrhne', () => {
    const rada = (g: Mrizka): number[][] => rovna.P.flatMap((p, i) => (Math.abs(p[1] - rovna.P[0]![1] - 11) < 0.01 && Math.abs(p[0]) < 4 ? [[p[0], g.P[i]![1] - p[1]]] : []));
    const osa = { x: 0, z: -9, x2: 0, z2: 9 };
    const zlom = rada(uprava(rovna, krok('zlom', 0, 0, osa)).g);
    // Obě strany se vychýlí stejným směrem, při posuvu proti sobě.
    const strany = (l: number[][]): number[] => [l.filter(([x]) => x! < -0.4).reduce((n, [, d]) => n + d!, 0), l.filter(([x]) => x! > 0.4).reduce((n, [, d]) => n + d!, 0)];
    const [a, b] = strany(zlom);
    expect(a! * b!).toBeGreaterThan(0.01);
    const [c, d] = strany(rada(uprava(rovna, krok('posuv', 0, 0, osa)).g));
    expect(c! * d!).toBeLessThan(-0.01);
  });
  it('u okraje smyčka odmítne a řekne proč', () => {
    const n = uprava(rovna, krok('smycka', 10.5, 10.5));
    expect([n.sila, n.g === rovna, typeof n.proc]).toEqual([0, true, 'string']);
  });
  it('zápis do textu a zpět je beze ztráty a nesmysly se vynechají', () => {
    const l = DRUHY.map((d, i) => krok(d, i / 4, 1 - i, { po: i, ...(['tah', 'zlom', 'posuv'].includes(d) ? {} : { x2: 0, z2: 0 }) }));
    expect(ctiMistni(pisMistni(l))).toEqual(l);
    expect(ctiMistni('vir_0_1_x_3_1~nic_0_0_0_3_1~vir_0_1~~vir_0_1_1_99_9')).toEqual([{ druh: 'vir', po: 0, x: 1, z: 1, r: 14, s: 1, x2: 0, z2: 0 }]);
    expect(uprav({ mistni: 'pryc' }).mistni).toBe('');
  });
  it('síť se skládá z nastavení vždy stejně a pozdější zvětšení nechá dosavadní buňky na místě', () => {
    const v = { zaklad: 'ctverce', tvar: 'ctverec', velikost: 9, mistni: pisMistni([krok('smycka', 1, 1, { r: 2.5 }), krok('vir', -2, 0)]) } as const;
    const g = vytvor(v);
    expect(vytvor(v)).toEqual(g);
    expect(g.quads.length).toBeGreaterThan(vytvor({ ...v, mistni: '' }).quads.length);
    const vetsi = vytvor({ ...v, rozsireni: 'v5' });
    expect(vetsi.quads.slice(0, g.quads.length)).toEqual(g.quads);
    expect(vetsi.P.slice(0, g.P.length)).toEqual(g.P);
    dobra(vetsi);
    // Úprava přidaná až po zvětšení dosáhne i na nové buňky.
    const jeste = vytvor({ ...v, rozsireni: 'v5', mistni: `${v.mistni}~${pisMistni([krok('vir', 11, 0, { po: 1, r: 3 })])}` });
    expect(jeste.quads).toEqual(vetsi.quads);
    expect(jeste.P).not.toEqual(vetsi.P);
  });
});
