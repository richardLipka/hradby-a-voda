/**
 * A* po uzlech. Uzel je čtverec v přízemí (index), na ochozu (index + počet čtverců), nebo na ploché střeše (index + dvakrát počet čtverců).
 * S gx = −1 se k ničemu nemíří a najde se nejbližší uzel, který splní isGoal.
 * Vrací uzly bez startu, [] když už jsme v cíli, null když cesta není.
 */
export function findPath(
  w: number, h: number, start: number,
  isGoal: (node: number) => boolean, gx: number, gy: number,
  steps: (node: number, visit: (next: number, cost: number) => void) => void,
  /** Nejnižší cena kroku o čtverec; cesty jsou levnější než volná půda. */ cheapest = 1,
): number[] | null {
  const tiles = w * h;
  const n = 3 * tiles;
  const cost = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap: { f: number; i: number }[] = [];
  const less = (a: { f: number; i: number }, b: { f: number; i: number }): boolean => a.f < b.f || (a.f === b.f && a.i < b.i);
  const push = (e: { f: number; i: number }): void => {
    let k = heap.push(e) - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (!less(heap[k]!, heap[p]!)) break;
      [heap[k], heap[p]] = [heap[p]!, heap[k]!];
      k = p;
    }
  };
  const pop = (): { f: number; i: number } => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      for (;;) {
        let m = k;
        for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && less(heap[c]!, heap[m]!)) m = c;
        if (m === k) break;
        [heap[k], heap[m]] = [heap[m]!, heap[k]!];
        k = m;
      }
    }
    return top;
  };
  // Cíl smí být i sousední čtverec, proto se odhad o jeden krok zmenšuje.
  const guess = (x: number, y: number): number => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    return cheapest * Math.max(0, Math.max(dx, dy) + 0.41 * Math.min(dx, dy) - 1.42);
  };

  cost[start] = 0;
  push({ f: 0, i: start });
  while (heap.length > 0) {
    const { i } = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (isGoal(i)) {
      const path: number[] = [];
      for (let k = i; k !== start; k = from[k]!) path.push(k);
      return path.reverse();
    }
    steps(i, (j, step) => {
      const c = cost[i]! + step;
      if (c < cost[j]!) { cost[j] = c; from[j] = i; push({ f: c + guess((j % tiles) % w, Math.floor((j % tiles) / w)), i: j }); }
    });
  }
  return null;
}
