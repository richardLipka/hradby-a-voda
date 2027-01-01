import type { At } from './field';
import { type Reach, type Zones, zones } from './shooting';

/** Kousek obrysu dostřelu: kam už se střílet nedá, kam se dá dobře mířit a kam střela ještě doletí. */
export interface Edge { zone: keyof Zones; a: At; b: At }
type Shooter = { at: At; gun: Reach };

/** Na kolik dílů se dělí kruh kolem jednoho střelce a kolem každého ve velké skupině. */
const [FINE, COARSE, MANY] = [96, 48, 12];
const ZONES = ['least', 'aimed', 'far'] as const;

/** Kam se střelec trefí ve směru (dx, dy): dostřel závisí na výšce místa, kam dopadne. */
function edgeOf({ at, gun }: Shooter, zone: keyof Zones, dx: number, dy: number, ground: (x: number, y: number) => number): At | null {
  let r = zones(gun, 0)[zone];
  let h = at.h;
  for (let i = 0; i < 6; i++) {
    h = ground(at.x + dx * r, at.y + dy * r);
    if (!Number.isFinite(h)) h = at.h;
    // Polovičním krokem se počet ustálí i na hraně srázu.
    r += (zones(gun, at.h - h)[zone] - r) * (i < 2 ? 1 : 0.5);
  }
  h = ground(at.x + dx * r, at.y + dy * r);
  return r < 0.05 || !Number.isFinite(h) ? null : { x: at.x + dx * r, y: at.y + dy * r, h };
}

/** Společný obrys všech střelců; co by leželo uvnitř dostřelu jiného, se vynechá. */
export function outline(all: readonly Shooter[], ground: (x: number, y: number) => number): Edge[] {
  // Kdo stojí vedle sebe se stejným lukem, má skoro stejný kruh.
  const shooters = [...new Map(all.map((s) => [[Math.round(s.at.x * 1.5), Math.round(s.at.y * 1.5), Math.round(s.at.h * 2), s.gun.range, s.gun.far].join(), s])).values()];
  const n = shooters.length > MANY ? COARSE : FINE;
  const out: Edge[] = [];
  for (const s of shooters) for (const zone of ZONES) {
    if (zones(s.gun, 0)[zone] <= 0 || (zone === 'far' && (s.gun.far ?? s.gun.range) <= s.gun.range)) continue;
    const ring = Array.from({ length: n }, (_, i) => edgeOf(s, zone, Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI), ground));
    const inside = (p: At): boolean => shooters.some((o) => {
      if (o === s) return false;
      const d = Math.hypot(p.x - o.at.x, p.y - o.at.y);
      const z = zones(o.gun, o.at.h - p.h);
      return d >= z.least && d < (zone === 'aimed' ? z.aimed : z.far) - 1e-6;
    });
    const seen = ring.map((p) => p !== null && !inside(p));
    ring.forEach((a, i) => { const k = (i + 1) % n; const b = ring[k]!; if (a && b && seen[i] && seen[k]) out.push({ zone, a, b }); });
  }
  return out;
}
