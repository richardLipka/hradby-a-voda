import { type Massif, MASSIF_RADIUS, type MassifKind, massifOf, MASSIFS } from '../sim/massif';
import { MAX_LEVEL } from '../sim/constants';
import { el } from './dom';
import { check, range, segments } from './fields';
import { pics } from './pictures';

/** Volby nástroje Hory a údolí; stejné ve hře, ve městě na křivé síti i v editoru křivostí. */
export function massifOptions(m: Massif, refresh: () => void, levels: (n: number) => string, keys = ''): HTMLElement[] {
  const info = MASSIFS[m.kind];
  return [
    segments<MassifKind>('', m.kind, pics<MassifKind>('hory', (Object.keys(MASSIFS) as MassifKind[]).map((k) => [k, MASSIFS[k].name])), (k) => { if (k !== m.kind) Object.assign(m, massifOf(k, m)); refresh(); }, 3),
    el('p', {}, `${info.hint} ${info.line ? 'Táhni od začátku ke konci.' : 'Klikni, nebo táhni od středu a určíš základnu.'}`),
    range((v) => `${info.base}: ${v} čtv.`, m.radius, ...MASSIF_RADIUS, 1, (v) => { m.radius = v; }, keys),
    range((v) => `${info.dig ? 'Hloubka' : 'Výška'}: ${levels(v)}`, m.height, 1, MAX_LEVEL, 1, (v) => { m.height = v; }),
    range((v) => (v === 0 ? 'Šum: žádný, pravidelný tvar' : `Šum: ${v} %`), Math.round(m.noise * 100), 0, 100, 10, (v) => { m.noise = v / 100; }),
    check('Na srázech holá skála', m.rock, (v) => { m.rock = v; }),
    el('button', { type: 'button', title: 'Náhled na stejném místě bude vypadat jinak', onclick: () => { m.seed++; } }, '🎲 Jiná varianta'),
  ];
}
