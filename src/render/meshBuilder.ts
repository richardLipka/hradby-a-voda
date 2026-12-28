import * as THREE from 'three';

export type V3 = [number, number, number];

/** Pseudonáhodné číslo 0–1 ze semínka. */
export function hash(...n: number[]): number {
  let h = 2166136261;
  for (const v of n) {
    h = Math.imul(h ^ Math.round(v * 1000), 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h ^= h >>> 13;
  }
  return (h >>> 0) / 4294967296;
}

/** Obklady mozaikou: vlastní síť, protože místo barvy mají souřadnice ve vzoru a číslo vrstvy. */
export interface TilePart { position: Float32Array; normal: Float32Array; aMosaic: Float32Array }
export interface MeshPart { position: Float32Array; color: Float32Array; normal: Float32Array; tiles?: TilePart }

export const joinParts = (parts: MeshPart[]): THREE.BufferGeometry => join(parts, ['position', 'color', 'normal']);
export const joinTiles = (parts: MeshPart[]): THREE.BufferGeometry => join(parts.flatMap((p) => p.tiles ?? []), ['position', 'normal', 'aMosaic']);
function join<K extends string>(parts: Record<K | 'position', Float32Array>[], names: K[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const size = parts.reduce((n, p) => n + p.position.length, 0);
  for (const name of names) {
    const all = new Float32Array(size);
    let at = 0;
    for (const p of parts) { all.set(p[name], at); at += p[name].length; }
    g.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return g;
}

const balls = new Map<number, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();
/** Vrcholy koule, −1 je osmistěn; model stromu jich potřebuje spoustu, počítají se proto jen jednou. */
function ball(detail: number): THREE.BufferAttribute | THREE.InterleavedBufferAttribute {
  let pos = balls.get(detail);
  if (!pos) { pos = (detail < 0 ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, detail)).getAttribute('position'); balls.set(detail, pos); }
  return pos;
}

/** Skládá model z trojúhelníků s barvou; výsledek je jedna plošně stínovaná síť. */
export class MeshBuilder {
  private readonly p: number[] = [];
  private readonly c: number[] = [];
  /** Obklady mozaikou: body a souřadnice ve vzoru. */
  private readonly q: number[] = [];
  private readonly uv: number[] = [];
  /** Co se do modelu nakreslilo a kolikrát; z toho se skládá popis budovy. */
  readonly marks = new Map<string, number>();
  mark(what: string): void { this.marks.set(what, (this.marks.get(what) ?? 0) + 1); }

  tri(a: V3, b: V3, c: V3, color: THREE.Color): void {
    this.p.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) this.c.push(color.r, color.g, color.b);
  }

  /** Vypuklý mnohoúhelník obložený mozaikou; uv jsou souřadnice v opakujícím se obdélníku vzoru. */
  tiled(pts: V3[], uv: [number, number][], layer: number): void {
    for (let i = 1; i + 1 < pts.length; i++) for (const k of [0, i, i + 1]) { this.q.push(...pts[k]!); this.uv.push(...uv[k]!, layer); }
  }

  /** Čtyřúhelník proti směru hodinových ručiček při pohledu zvenku. */
  quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** Kvádr otočený kolem svislé osy. */
  box(cx: number, cz: number, sx: number, sz: number, y0: number, y1: number, color: THREE.Color, angle = 0): void {
    const co = Math.cos(angle);
    const si = Math.sin(angle);
    const at = (x: number, y: number, z: number): V3 => [cx + x * co - z * si, y, cz + x * si + z * co];
    const a = sx / 2;
    const b = sz / 2;
    const lo = [at(-a, y0, -b), at(a, y0, -b), at(a, y0, b), at(-a, y0, b)] as const;
    const hi = [at(-a, y1, -b), at(a, y1, -b), at(a, y1, b), at(-a, y1, b)] as const;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(lo[j]!, lo[i]!, hi[i]!, hi[j]!, color);
    }
    this.quad(hi[0], hi[3], hi[2], hi[1], color);
  }

  /** Komolý jehlan či hranol s n stranami; r0 dole, r1 nahoře. */
  prism(cx: number, cz: number, n: number, r0: number, r1: number, y0: number, y1: number, color: (i: number) => THREE.Color, turn = 0, cap = true, lean: [number, number] = [0, 0]): void {
    const at = (i: number, r: number, y: number, l: number): V3 => {
      const t = turn + ((i % n) / n) * Math.PI * 2;
      return [cx + Math.cos(t) * r + lean[0] * l, y, cz + Math.sin(t) * r + lean[1] * l];
    };
    for (let i = 0; i < n; i++) {
      const c = color(i);
      if (r1 > 1e-6) this.quad(at(i + 1, r0, y0, 0), at(i, r0, y0, 0), at(i, r1, y1, 1), at(i + 1, r1, y1, 1), c);
      else this.tri(at(i + 1, r0, y0, 0), at(i, r0, y0, 0), [cx + lean[0], y1, cz + lean[1]], c);
      if (cap && r1 > 1e-6) this.tri(at(i + 1, r1, y1, 1), at(i, r1, y1, 1), [cx + lean[0], y1, cz + lean[1]], c);
    }
  }

  /** Větev: tenký jehlan mezi dvěma body; dvě strany dají plochou oboustrannou stuhu. */
  branch(a: V3, b: V3, r0: number, r1: number, color: THREE.Color, sides = 4): void {
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const s = new THREE.Vector3(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize();
    const t = new THREE.Vector3().crossVectors(dir, s);
    const at = (o: V3, r: number, i: number): V3 => {
      const f = ((i % sides) / sides) * Math.PI * 2;
      const x = Math.cos(f) * r;
      const y = Math.sin(f) * r;
      return [o[0] + s.x * x + t.x * y, o[1] + s.y * x + t.y * y, o[2] + s.z * x + t.z * y];
    };
    for (let i = 0; i < sides; i++) this.quad(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), at(b, r1, i), color);
  }

  /** Nepravidelný „kámen“ nebo chuchvalec listí: koule s náhodně posunutými vrcholy. */
  blob(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, noise: number, seed: number, color: THREE.Color | ((face: number) => THREE.Color), detail = 1): void {
    const pos = ball(detail);
    const at = (i: number): V3 => {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Posun závisí jen na poloze vrcholu, takže sousední plošky zůstanou spojené.
      const k = 1 + (hash(x, y, z, seed) - 0.5) * 2 * noise;
      return [cx + x * rx * k, cy + y * ry * k, cz + z * rz * k];
    };
    for (let i = 0; i < pos.count; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
      const light = 0.86 + 0.2 * hash(i, seed) + 0.12 * ((a[1] + b[1] + c[1]) / 3 - cy) / ry;
      this.tri(a, b, c, (color instanceof THREE.Color ? color : color(i / 3)).clone().multiplyScalar(light));
    }
  }

  /**
   * Trubka přes několik bodů ohnutá v jedné svislé rovině; side je vodorovná kolmice k té rovině.
   * ribs > 0 udělá žebra jako na kaktusu.
   */
  tube(pts: V3[], radii: number[], sides: number, side: V3, color: (ring: number, i: number) => THREE.Color, ribs = 0): void {
    const n = ribs > 0 ? ribs * 2 : sides;
    const ring = pts.map((p, k): V3[] => {
      const a = pts[Math.max(0, k - 1)]!;
      const b = pts[Math.min(pts.length - 1, k + 1)]!;
      const t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const u = t.clone().cross(new THREE.Vector3(...side));
      return Array.from({ length: n }, (_, i): V3 => {
        const f = (i / n) * Math.PI * 2;
        const r = radii[k]! * (ribs > 0 && i % 2 ? 0.8 : 1);
        const [c, s] = [Math.cos(f) * r, Math.sin(f) * r];
        return [p[0] + side[0] * c + u.x * s, p[1] + side[1] * c + u.y * s, p[2] + side[2] * c + u.z * s];
      });
    });
    for (let k = 0; k + 1 < pts.length; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [lo, hi] = [ring[k]!, ring[k + 1]!];
      if (radii[k + 1]! < 1e-6) this.tri(lo[i]!, lo[j]!, pts[k + 1]!, color(k, i));
      else this.quad(lo[i]!, lo[j]!, hi[j]!, hi[i]!, color(k, i));
    }
  }

  /** Přidá jiný model otočený kolem svislé osy a posunutý; osa x předlohy míří ve směru angle. */
  stamp(o: MeshBuilder, x: number, y: number, z: number, angle: number, scale = 1, lift?: (x: number, z: number) => number): void {
    const [co, si] = [Math.cos(angle) * scale, Math.sin(angle) * scale];
    for (let i = 0; i < o.p.length; i += 3) {
      const [px, pz] = [x + o.p[i]! * co - o.p[i + 2]! * si, z + o.p[i]! * si + o.p[i + 2]! * co];
      this.p.push(px, y + o.p[i + 1]! * scale + (lift ? lift(px, pz) : 0), pz);
    }
    for (const c of o.c) this.c.push(c);
    for (let i = 0; i < o.q.length; i += 3) {
      const [px, pz] = [x + o.q[i]! * co - o.q[i + 2]! * si, z + o.q[i]! * si + o.q[i + 2]! * co];
      this.q.push(px, y + o.q[i + 1]! * scale + (lift ? lift(px, pz) : 0), pz);
    }
    for (const v of o.uv) this.uv.push(v);
  }

  /** Hotová část modelu, kterou jde později spojit s ostatními. */
  part(): MeshPart {
    const g = this.build();
    const of = (name: string): Float32Array => g.getAttribute(name).array as Float32Array;
    const part: MeshPart = { position: of('position'), color: of('color'), normal: of('normal') };
    if (this.q.length === 0) return part;
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.Float32BufferAttribute(this.q, 3));
    t.computeVertexNormals();
    return { ...part, tiles: { position: t.getAttribute('position').array as Float32Array, normal: t.getAttribute('normal').array as Float32Array, aMosaic: new Float32Array(this.uv) } };
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
}
