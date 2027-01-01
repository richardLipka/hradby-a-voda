/**
 * Hledá díry v modelech: materiály kreslí jen líc ploch, takže kde paprsek z oka narazí nejdřív na rub, tam je na obrazovce vidět skrz.
 * Oči jsou ve výšce postavy na zemi, na ochozech, v lodžiích, podloubích a na střechách.
 */
export const OKO = 0.44;
const CELL = 0.25;
export interface Dira { x: number; y: number; z: number; n: [number, number, number]; kolik: number; i: number; oko: [number, number, number] }

export class Paprsky {
  private readonly cells = new Map<number, number[]>();
  constructor(private readonly p: ArrayLike<number>) {
    for (let i = 0; i < p.length; i += 9) {
      const xs = [p[i]!, p[i + 3]!, p[i + 6]!];
      const zs = [p[i + 2]!, p[i + 5]!, p[i + 8]!];
      for (let z = Math.floor(Math.min(...zs) / CELL - 1e-3); z <= Math.floor(Math.max(...zs) / CELL + 1e-3); z++) {
        for (let x = Math.floor(Math.min(...xs) / CELL - 1e-3); x <= Math.floor(Math.max(...xs) / CELL + 1e-3); x++) {
          const k = z * 8192 + x;
          const l = this.cells.get(k);
          if (l) l.push(i); else this.cells.set(k, [i]);
        }
      }
    }
  }
  /** První zásah: vzdálenost, trojúhelník a jestli je to rub. Když líc leží těsně u rubu, platí líc. */
  hod(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): { t: number; i: number; rub: boolean } | null {
    const { p } = this;
    let [cx, cz] = [Math.floor(ox / CELL), Math.floor(oz / CELL)];
    const [sx, sz] = [Math.sign(dx), Math.sign(dz)];
    const [ax, az] = [dx ? Math.abs(CELL / dx) : Infinity, dz ? Math.abs(CELL / dz) : Infinity];
    let tx = dx ? ((sx > 0 ? (cx + 1) * CELL : cx * CELL) - ox) / dx : Infinity;
    let tz = dz ? ((sz > 0 ? (cz + 1) * CELL : cz * CELL) - oz) / dz : Infinity;
    let [front, back, bi, fi] = [Infinity, Infinity, -1, -1];
    for (let from = 0; from < far;) {
      for (const i of this.cells.get(cz * 8192 + cx) ?? []) {
        const [e1x, e1y, e1z] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!];
        const [e2x, e2y, e2z] = [p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
        const [hx, hy, hz] = [dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x];
        const a = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(a) < 1e-10) continue;
        const [qx, qy, qz] = [ox - p[i]!, oy - p[i + 1]!, oz - p[i + 2]!];
        const u = (qx * hx + qy * hy + qz * hz) / a;
        if (u < 0 || u > 1) continue;
        const [rx, ry, rz] = [qy * e1z - qz * e1y, qz * e1x - qx * e1z, qx * e1y - qy * e1x];
        const v = (dx * rx + dy * ry + dz * rz) / a;
        if (v < 0 || u + v > 1) continue;
        const t = (e2x * rx + e2y * ry + e2z * rz) / a;
        if (t < 1e-4 || t > far) continue;
        if (a > 0) { if (t < front) { front = t; fi = i; } } else if (t < back) { back = t; bi = i; }
      }
      const to = Math.min(tx, tz);
      if (Math.min(front, back + 0.012) <= to) break;
      from = to;
      if (tx < tz) { cx += sx; tx += ax; } else { cz += sz; tz += az; }
    }
    if (front === Infinity && back === Infinity) return null;
    // Do centimetru za rubem je líc sousední plochy: tenký list, skrz který nic vidět není.
    return front <= back + 0.012 ? { t: front, i: fi, rub: false } : { t: back, i: bi, rub: true };
  }
  /** Je bod uvnitř tělesa? Ven z domu nebo ze zdi vidí na víc strán samé ruby. */
  uvnitr(x: number, y: number, z: number): boolean {
    let n = 0;
    for (let k = 0; k < 12; k++) if (this.hod(x, y, z, Math.cos(k * 0.5236 + 0.1), 0, Math.sin(k * 0.5236 + 0.1), 4)?.rub) n++;
    return n >= 4;
  }
  /** Vodorovné plochy nad bodem i pod ním, na kterých se dá stát. */
  podlahy(x: number, z: number): number[] {
    const out: number[] = [];
    for (let y = 40; ;) {
      const h = this.hod(x, y, z, 1e-7, -1, 1e-7, 60);
      if (!h) return out;
      y -= h.t + 0.02;
      if (!h.rub && this.normala(h.i)[1] > 0.9) out.push(y + 0.02);
    }
  }
  normala(i: number): [number, number, number] {
    const { p } = this;
    const [a, b, c, d, e, f] = [p[i + 3]! - p[i]!, p[i + 4]! - p[i + 1]!, p[i + 5]! - p[i + 2]!, p[i + 6]! - p[i]!, p[i + 7]! - p[i + 1]!, p[i + 8]! - p[i + 2]!];
    const n = [b * f - c * e, c * d - a * f, a * e - b * d] as [number, number, number];
    const l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l];
  }
}

/** Najde díry kolem zadaných bodů; zem je výška terénu. */
export function najdiDiry(p: ArrayLike<number>, zem: (x: number, z: number) => number, body: [number, number][], smi: (x: number, z: number) => boolean = () => true, paprsku = 260, far = 4): { diry: Dira[]; oci: number; podil: number } {
  const s = new Paprsky(p);
  const diry = new Map<string, Dira>();
  let [oci, vse, rub] = [0, 0, 0];
  for (const [x, z] of body) {
    for (const y of [...(smi(x, z) ? [zem(x, z)] : []), ...s.podlahy(x, z).filter((h) => h > zem(x, z) + 0.03)]) {
      const oy = y + OKO;
      const nad = s.hod(x, y + 0.02, z, 1e-7, 1, 1e-7, OKO + 0.06);
      if (nad || s.uvnitr(x, oy, z)) continue;
      const nalez: [number, number, { t: number; i: number }][] = [];
      let vidi = 0;
      for (let k = 0; k < paprsku; k++) {
        const dy = 1 - (2 * (k + 0.5)) / paprsku;
        const r = Math.sqrt(1 - dy * dy);
        const a = k * 2.399963 + x * 7 + z * 3;
        const [dx, dz] = [Math.cos(a) * r, Math.sin(a) * r];
        const h = s.hod(x, oy, z, dx, dy, dz, far);
        if (!h) continue;
        vidi++;
        if (!h.rub) continue;
        let pod = false;
        for (let t = 0; t <= h.t && !pod; t += 0.06) pod = oy + dy * t < zem(x + dx * t, z + dz * t) + 0.01;
        if (!pod && oy + dy * h.t > zem(x + dx * h.t, z + dz * h.t) + 0.01) nalez.push([a, dy, h]);
      }
      // Oko uvnitř zdi vidí samé ruby; tam se nikdo nedostane.
      if (nalez.length > paprsku * 0.3) continue;
      oci++; vse += vidi; rub += nalez.length;
      for (const [a, dy, h] of nalez) {
        const r = Math.sqrt(1 - dy * dy);
        const [hx, hy, hz] = [x + Math.cos(a) * r * h.t, oy + dy * h.t, z + Math.sin(a) * r * h.t];
        const n = s.normala(h.i);
        const k = [hx, hy, hz].map((v) => Math.round(v * 4)).join() + n.map((v) => Math.round(v)).join();
        const d = diry.get(k);
        if (d) d.kolik++; else diry.set(k, { x: hx, y: hy, z: hz, n, kolik: 1, i: h.i, oko: [x, oy, z] });
      }
    }
  }
  return { diry: [...diry.values()].sort((a, b) => b.kolik - a.kolik), oci, podil: rub / Math.max(1, vse) };
}
