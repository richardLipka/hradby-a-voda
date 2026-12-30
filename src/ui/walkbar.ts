import { el } from './dom';

/** Nápověda dole při procházce; stejná v klasické hře i na křivé síti. */
export function walkbar(flying: boolean): void {
  const key = (k: string, what: string): (Node | string)[] => [el('b', {}, k), ` ${what}   `];
  document.getElementById('walkbar')!.replaceChildren(...(document.pointerLockElement ? [] : [...key('klikni', 'a rozhlížej se myší')]), ...key('WASD', flying ? 'let' : 'chůze'), ...key('Shift', 'rychleji'),
    ...(flying ? [...key('mezerník', 'nahoru'), ...key('C', 'dolů'), ...key('F', 'přestat létat')] : [...key('mezerník', 'skok'), ...key('F', 'létat')]),
    ...key('E', 'brána'), ...key('V', 'zpět'));
}
