/** Kroky Zpět a Znovu, společné hře, stavění na křivé síti i editoru map. */
export class StepHistory<T> {
  private back: T[] = [];
  private ahead: T[] = [];

  /** restore vrátí stav kroku a odevzdá krok opačný, tedy stav těsně před vrácením. */
  constructor(private readonly restore: (step: T) => T, private readonly changed: () => void = () => undefined, private readonly max = (): number => 50) {}

  /** Zapíše stav, jaký byl před změnou. Co se předtím vzalo zpět, se tím zahodí. */
  add(step: T): void {
    this.back.push(step);
    while (this.back.length > this.max()) this.back.shift();
    this.ahead = [];
    this.changed();
  }
  get last(): T | undefined { return this.back[this.back.length - 1]; }
  get canUndo(): boolean { return this.back.length > 0; }
  get canRedo(): boolean { return this.ahead.length > 0; }
  undo(): boolean { return this.move(this.back, this.ahead); }
  redo(): boolean { return this.move(this.ahead, this.back); }
  clear(): void { this.back = []; this.ahead = []; this.changed(); }

  private move(from: T[], to: T[]): boolean {
    const step = from.pop();
    if (step === undefined) return false;
    to.push(this.restore(step));
    this.changed();
    return true;
  }
}

type KeyPress = Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>;
/** Ctrl + Z zpět, Ctrl + Y nebo Ctrl + Shift + Z znovu. Platí písmeno na klávese, protože Y a Z jsou na české klávesnici prohozené. */
export function historyKey(e: KeyPress): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const key = e.key.toLowerCase();
  return key === 'y' || (key === 'z' && e.shiftKey) ? 'redo' : key === 'z' ? 'undo' : null;
}
/** Píše se zrovna do textového pole? Tam si Ctrl + Z nechá prohlížeč. */
export const isTyping = (t: EventTarget | null): boolean => t instanceof HTMLElement && t.matches('textarea, input:not([type="range"]):not([type="checkbox"])');

/** Zapojí dvojici tlačítek a zkratky; vrátí funkci, která tlačítka přizpůsobí stavu kroků. */
export function bindHistory(undo: HTMLButtonElement, redo: HTMLButtonElement, run: (what: 'undo' | 'redo') => void): (h: { canUndo: boolean; canRedo: boolean }) => void {
  undo.onclick = () => { undo.blur(); run('undo'); };
  redo.onclick = () => { redo.blur(); run('redo'); };
  addEventListener('keydown', (e) => {
    const what = historyKey(e);
    if (!what || isTyping(e.target) || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    run(what);
  });
  return (h) => { undo.disabled = !h.canUndo; redo.disabled = !h.canRedo; };
}
