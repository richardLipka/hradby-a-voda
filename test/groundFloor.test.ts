import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GROUND_DRESS, groundDress, GROUND_EXTRAS, GROUND_WINDOWS, type GroundExtra, groundLook, groundWall, type GroundWindow, STANDING } from '../src/render/groundFloor';
import { segOf } from '../src/render/houseParts';
import { MeshBuilder } from '../src/render/meshBuilder';
import { materials, styles } from './houseHelpers';

const build = (window: GroundWindow | null, extra: GroundExtra | null, variant: number, o: { open?: boolean; low?: number; center?: number | null } = {}): { made: boolean; p: Float32Array; marks: Map<string, number> } => {
  const m = new MeshBuilder();
  // Zeď otočená k jihu: líc má z = 3, před ní je větší z.
  const made = groundWall(m, segOf(2, 2, 1, 3, 2.1, 2.9), { rule: styles.mestska!, mat: materials.kamen!, look: { window, extra, variant }, color: new THREE.Color('#ccc'), shutter: new THREE.Color('#383'), base: 1, h: 0.66, low: 0.8, seed: 5, center: 0.4, open: true, ...o });
  return { made, p: m.part().position, marks: m.marks };
};

describe('rozmanité přízemí', () => {
  it('každé okno má tři podoby a všechno se vejde do vlastního čtverce a pod patro', () => {
    for (const [window, extra] of [...GROUND_WINDOWS.map((k) => [k, null] as const), ...GROUND_EXTRAS.map((k) => [null, k] as const)]) {
      const looks = [0, 1, 2].map((v) => build(window, extra, v));
      if (window) { expect(looks.every((l) => l.made)).toBe(true); expect(new Set(looks.map((l) => l.p.join())).size, window).toBe(3); }
      for (const { p } of looks) {
        expect(p.length).toBeGreaterThan(0);
        for (let i = 0; i < p.length; i += 3) {
          expect(p.slice(i, i + 3).every(Number.isFinite)).toBe(true);
          expect(p[i]).toBeGreaterThanOrEqual(2.1); expect(p[i]).toBeLessThanOrEqual(2.9);
          expect(p[i + 1]).toBeLessThan(1.66);
          expect(p[i + 2]).toBeLessThan(3.14); expect(p[i + 2]).toBeGreaterThan(2.99);
        }
      }
    }
  });
  it('na svahu není lavice ani dříví, pod arkádou nic nepřekáží a u nároží zůstane zeď', () => {
    const standing = Object.keys(STANDING) as GroundExtra[];
    expect(standing).toEqual(expect.arrayContaining(['lavice', 'uvaziste', 'sudy', 'kolo']));
    for (const e of standing) expect(build(null, e, 0, { low: 0.4 }).p.length, e).toBe(0);
    for (const e of [...standing, 'operak', 'pult'] as const) expect(build(null, e, 0, { open: false }).p.length).toBe(0);
    expect(build('mriz', 'nika', 0, { center: null }).p.length).toBe(0);
  });
  it('pata zdi se dům od domu liší, ale celý dům má jednu', () => {
    const seen = new Set<string | null>();
    for (const rule of Object.values(styles)) for (const mat of Object.values(materials)) for (let seed = 1; seed < 60; seed++) seen.add(groundDress(rule, mat, 2, seed));
    expect([...seen].filter(Boolean).sort()).toEqual([...GROUND_DRESS].sort());
    expect(seen.has(null)).toBe(true);
  });
  it('dům má jeden druh oken, přízemní dům a kostel zůstávají, jak byly, a využije se celý katalog', () => {
    const [seenW, seenE] = [new Set<string>(), new Set<string>()];
    for (const rule of Object.values(styles)) for (const mat of Object.values(materials)) for (let seed = 1; seed < 40; seed++) {
      const looks = [0, 1, 2, 3, 4, 5].map((x) => groundLook(rule, mat, 2, seed, x, 3, 1));
      expect(new Set(looks.map((l) => l.window)).size).toBe(1);
      for (const l of looks) { if (l.window) seenW.add(l.window); if (l.extra) seenE.add(l.extra); }
      expect(groundLook(rule, mat, 1, seed, 1, 1, 1).window).toBeNull();
      if (rule.rank === 'church') expect(looks.every((l) => l.window === null && l.extra === null)).toBe(true);
    }
    expect([...seenW].sort()).toEqual([...GROUND_WINDOWS].sort());
    expect([...seenE].sort()).toEqual([...GROUND_EXTRAS].sort());
  });
});
