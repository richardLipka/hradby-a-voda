import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fireDemoMap } from '../src/sim/fireDemoMap';
import { fireWeather, fuelOf } from '../src/sim/fuel';
import { tileView } from '../src/sim/tileFire';
import { validateMap, World } from '../src/sim/world';
import { vytvor, uprav } from '../src/sit/generator';
import { postavHradbu } from '../src/sit/hradby';
import { Krajina, nactiTeren, pocasiOhne } from '../src/sit/krajina';
import { MAPY } from '../src/sit/mapy';
import { kopieObce, type Obec, Osada, zapis } from '../src/sit/osada';
import { pohledNaBunku, pozar, shor } from '../src/sit/pozar';
import { mestoPozaru, terenPozaru } from '../src/sit/ukazkaPozaru';
import { rules } from './helpers';

const FILE = new URL('../public/data/maps/pozar.json', import.meta.url);
const stat = (...a: unknown[]): void => { process.stderr.write(`${a.join(' ')}\n`); };
/** Jeden údaj na řádek, dlouhé seznamy vedle sebe. */
const pretty = (m: object): string => `{\n${Object.entries(m).map(([k, v]) => ` ${JSON.stringify(k)}: ${Array.isArray(v) && ['levels', 'soils', 'roads', 'fields', 'structures', 'trees'].includes(k) ? `[\n  ${v.map((x) => JSON.stringify(x)).join(',\n  ')}\n ]` : JSON.stringify(v)}`).join(',\n')}\n}\n`;

describe('ukázka požáru', () => {
  it('klasická mapa: louka, pole a část vesnice shoří, zeď zůstane', () => {
    const map = fireDemoMap(rules);
    if (process.env.ZAPIS) writeFileSync(FILE, pretty(map));
    expect(validateMap(map)).toEqual([]);
    expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual(JSON.parse(JSON.stringify(map)));
    const w = new World(map, rules);
    expect(w.fire!.burning).toBe(2);
    expect(w.viaducts).toHaveLength(2);
    const [crops, walls] = [w.fields.filter((c) => c > 0).length, w.structures.filter((s) => s?.type === 'wall').length];
    for (let i = 0; i < 3 * 200; i++) w.fire!.step(1 / 3, fireWeather(w.climate));
    if (process.env.ZAPIS) stat('shořelo', w.fire!.scorched, 'pole', w.fields.filter((c) => c > 0).length, '/', crops, 'trosky', w.structures.filter((s) => s?.ruined).length, 'ochoz', w.structures.filter((s) => s?.gallery).length);
    expect(w.fields.filter((c) => c > 0).length).toBeLessThan(crops / 2);
    expect(w.structures.filter((s) => s?.type === 'house' && s.ruined).length).toBeGreaterThan(3);
    expect(w.structures.filter((s) => s?.type === 'wall').length).toBe(walls);
  });
  it('křivá síť: tentýž plán, tatáž pravidla', () => {
    const g = vytvor(uprav(MAPY['Požár']!.sit));
    const teren = { ...nactiTeren(g, rules, {}), ...terenPozaru(g) };
    const krajina = new Krajina(g, rules, teren);
    const osada = new Osada(g, rules);
    osada.voda = krajina;
    osada.vysky = teren.urovne;
    krajina.obnovVodu();
    const m = mestoPozaru(osada);
    let obec: Obec = m.obec;
    expect(obec.mosty.size).toBe(2);
    expect(obec.domy.size).toBeGreaterThan(18);
    expect([...obec.hradby.values()].some((d) => d.s.gallery)).toBe(true);
    const mist = { osada, krajina, get obec() { return obec; } };
    const zprav: string[] = [];
    const ohen = pozar(mist, (b) => { obec = kopieObce(obec); zprav.push(...shor(osada, obec, b)); });
    for (const b of m.hori) expect(ohen.ignite(b)).toBeNull();
    const [pole, zdi] = [obec.pole.size, obec.hradby.size];
    let ms = 0;
    for (let i = 0; i < 3 * 200; i++) { const t = performance.now(); ohen.step(1 / 3, pocasiOhne(teren)); ms = Math.max(ms, performance.now() - t); }
    if (process.env.ZAPIS) stat('síť', g.quads.length, 'shořelo', ohen.scorched, 'pole', obec.pole.size, '/', pole, 'trosky', obec.trosky.size, 'nejdelší krok', ms);
    expect(obec.pole.size).toBeLessThan(pole / 2);
    expect(obec.trosky.size).toBeGreaterThan(3);
    expect(obec.hradby.size).toBe(zdi);
    expect(zprav).toContain('Dům vyhořel.');
    // Uložené město si zuhelnatělé stromy i trosky pamatuje.
    expect([...obec.veci.values(), ...obec.ploty.values()].some((k) => rules.clutter.items[k]!.burnt)).toBe(true);
    const zpet = osada.nacti(JSON.parse(JSON.stringify(zapis(obec))));
    expect([...zpet.stromy.values()].flat().filter((t) => t.burnt).length).toBe([...obec.stromy.values()].flat().filter((t) => t.burnt).length);
    expect([...obec.stromy.values()].flat().some((t) => t.burnt)).toBe(true);
    const znovu = pozar(mist, () => {});
    znovu.load(JSON.parse(JSON.stringify(ohen.save())));
    expect(znovu.save()).toEqual(ohen.save());
  }, 60000);
  it('křivá síť: řada kamenných domů si oheň předá po střechách, věž přijde jen o střechu', () => {
    const g = vytvor(uprav({}));
    const teren = nactiTeren(g, rules, {});
    teren.urovne.fill(2);
    const osada = new Osada(g, rules);
    osada.vysky = teren.urovne;
    const krajina = new Krajina(g, rules, teren);
    osada.voda = krajina;
    let obec = osada.nacti({});
    const a = Math.floor(g.quads.length / 2);
    const b = g.sousedi[a]!.find((j) => j >= 0)!;
    for (const [c, style] of [[a, 'mestska'], [b, 'hradni']] as const) for (let i = 0; i < 2; i++) osada.postav(obec, c, { style, material: 'kamen' });
    expect(obec.domy.size).toBe(2);
    const vez = g.quads.findIndex((q, i) => i !== a && i !== b && !q.some((n) => g.rim.has(n)) && !g.sousedi[a]!.includes(i) && !g.sousedi[b]!.includes(i));
    expect(postavHradbu(osada, obec, vez, 'tower', { kind: 'kamen', roof: true })).toBeNull();
    const ohen = pozar({ osada, krajina, get obec() { return obec; } }, (l) => { obec = kopieObce(obec); shor(osada, obec, l); });
    ohen.ignite(a);
    ohen.ignite(vez);
    for (let i = 0; i < 3 * 120; i++) ohen.step(1 / 3, pocasiOhne(teren));
    expect([...obec.trosky].sort()).toEqual([a, b].sort());
    expect(obec.hradby.get(vez)!.s).toMatchObject({ type: 'tower', roof: false });
  });
  it('táž věc hoří na mapě i na síti stejně', () => {
    const w = new World({ format: 'hradby-mapa', id: 't', name: 't', description: '', width: 12, height: 12, seed: 1, levels: Array(13).fill('2222222222222') as string[] }, rules);
    const t = w.tile(5, 5);
    const g = vytvor(uprav({}));
    const teren = nactiTeren(g, rules, {});
    teren.urovne.fill(2);
    const osada = new Osada(g, rules);
    osada.vysky = teren.urovne;
    const krajina = new Krajina(g, rules, teren);
    osada.voda = krajina;
    const obec = osada.nacti({});
    const b = Math.floor(g.quads.length / 2);
    w.apply({ type: 'build', structure: 'house', tiles: [t], spec: { style: 'vesnicka', material: 'drevo', roofing: 'doska' }, free: true });
    expect(osada.postav(obec, b, { style: 'vesnicka', material: 'drevo', roofing: 'doska' })).toBeNull();
    expect(fuelOf(rules, pohledNaBunku({ osada, obec, krajina }, b), 'summer')).toEqual(fuelOf(rules, tileView(w, t), 'summer'));
  });
});
