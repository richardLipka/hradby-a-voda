import * as THREE from 'three';
import type { World } from '../sim/world';
import { Surface } from './meshBuilder';

/** Barvy trávy podle období a kresba jednotlivých půd; společné klasické mapě i křivé síti. */
type Season = World['climate']['season'];
/** Tráva je na jaře svěží a na podzim žloutne. */
export const MEADOW: Record<Season, THREE.Color> = { spring: new THREE.Color(0.94, 1.1, 0.8), summer: new THREE.Color(1, 1, 1), autumn: new THREE.Color(1.14, 0.98, 0.82), winter: new THREE.Color(1.05, 0.95, 0.88) };
/** Kresba jednotlivých půd; půda bez barvy je tráva. */
export const SOIL_SURFACE: Record<string, Surface> = { pisek: Surface.Sand, jil: Surface.Clay, ubity_jil: Surface.Packed, skala: Surface.Rock };
