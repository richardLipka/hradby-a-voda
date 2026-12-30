import * as THREE from 'three';
import { lamps, type Sky, skyAt } from '../sim/day';
import type { Rules } from '../sim/rules';
import type { Climate } from '../sim/world';
import { SkyView } from './sky';

/** O kolik se smí slunce pohnout, než se překreslí stíny (kosinus úhlu). */
const SUN_STEP = Math.cos(0.008);
const C = (c: string): THREE.Color => new THREE.Color(c);
const SKY = { day: C('#9fbccb'), dusk: C('#cf9a7c'), night: C('#0c1524'), rain: C('#5d6b75') };

/** Jak silné je denní světlo a jakou má barvu; křivá síť je o něco jasnější. */
export interface DayLook { sun: number; ambient: number; sky: string; ground: string; backdrop: string }
const CLASSIC: DayLook = { sun: 2.6, ambient: 1.5, sky: '#cfe4f5', ground: '#6d6a4e', backdrop: '#9fbccb' };

/** Slunce, měsíc, obloha, mraky a sníh podle hodiny a počasí. Společné klasické mapě i křivé síti. */
export class Daylight {
  /** Směr světla, podle kterého jsou nakreslené stíny. */
  readonly beam = new THREE.Vector3(0, 1, 0);
  readonly view = new SkyView();
  /** Okna domů: na celou noc a jen na večer. */
  readonly lamps = { value: new THREE.Vector2() };
  /** Kolik sněhu leží: 0 až 1, při změně období plynule přibývá a taje. */
  readonly snow = { value: 0 };
  /** Barva oblohy za mapou. */
  readonly backdrop = new THREE.Color();
  private cloud = 0;
  private started = false;

  constructor(private readonly sun: THREE.DirectionalLight, private readonly ambient: THREE.HemisphereLight, private readonly look: DayLook = CLASSIC) {}

  /** Posune počasí; moved = stíny se musí nakreslit znovu, changing = něco se ještě mění a má se kreslit dál. */
  update(dt: number, rules: Pick<Rules, 'weather'>, climate: Climate, waterLight: THREE.Color, distance = 60): { sky: Sky; moved: boolean; changing: boolean } {
    const { rain } = climate;
    const want = rain > 0 ? 0.45 + 0.55 * Math.min(1, rain / 0.008) : 0;
    const lie = climate.season === 'winter' ? 1 : 0;
    if (!this.started) { this.started = true; this.snow.value = lie; }
    this.cloud = Math.abs(want - this.cloud) < 0.005 ? want : this.cloud + (want - this.cloud) * Math.min(1, dt * 1.5);
    this.snow.value = Math.abs(lie - this.snow.value) < 0.01 ? lie : this.snow.value + (lie - this.snow.value) * Math.min(1, dt * 1.8);
    const sky = skyAt(rules.weather, climate);
    const { sun, ambient, beam, cloud, look } = this;
    const dir = new THREE.Vector3(...sky.dir);
    const moved = dir.dot(beam) < SUN_STEP;
    if (moved) beam.copy(dir);
    if (moved || sun.position.distanceTo(sun.target.position) !== distance) sun.position.copy(sun.target.position).addScaledVector(beam, distance);
    sun.intensity = (sky.night ? 0.75 - 0.5 * cloud : look.sun - 1.5 * cloud) * sky.beam;
    if (sky.night) sun.color.set('#9db8ea'); else sun.color.set('#fff1d8').lerp(C('#ff9a55'), 0.75 * sky.low);
    ambient.intensity = 0.62 + (look.ambient - 0.62) * sky.light;
    ambient.color.set('#5f7dbb').lerp(C(look.sky), sky.light);
    ambient.groundColor.set('#1d2433').lerp(C(look.ground), sky.light);
    this.backdrop.copy(SKY.night).lerp(C(look.backdrop), sky.light).lerp(SKY.dusk, 0.7 * sky.low * (0.35 + 0.65 * sky.light)).lerp(SKY.rain.clone().multiplyScalar(0.12 + 0.88 * sky.light), cloud);
    waterLight.setRGB(0.09, 0.14, 0.26).lerp(C('#ffffff'), sky.light).lerp(C('#ffc49a'), 0.3 * sky.low * sky.light);
    this.lamps.value.set(...lamps(sky, climate.time));
    this.view.update(sky, cloud);
    return { sky, moved, changing: this.cloud !== want || this.snow.value !== lie };
  }
}
