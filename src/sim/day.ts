import type { WeatherRule } from './rules';
import type { Climate } from './world';

/** Kde je v danou hodinu slunce nebo měsíc a kolik je světla. */
export interface Sky {
  /** Směr ke slunci, v noci k měsíci: x = východ, y = vzhůru, z = jih. */
  dir: [number, number, number];
  night: boolean;
  /** Denní světlo: 0 = noc, 1 = den. */
  light: number;
  /** Jak je světlo nízko nad obzorem: 1 = svítá nebo zapadá. */
  low: number;
  /** Síla světla, které vrhá stíny; při východu a západu klesne k nule. */
  beam: number;
}

const smooth = (v: number): number => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

export function skyAt(weather: WeatherRule, climate: Climate): Sky {
  const [rise, set] = weather.seasons[climate.season].sun;
  const { time } = climate;
  const night = time < rise || time >= set;
  const day = set - rise;
  const p = night ? ((time - set + 24) % 24) / (24 - day) : (time - rise) / day;
  const a = p * Math.PI;
  // V létě vystoupá slunce vysoko, v zimě se drží při zemi.
  const top = night ? 0.9 : 0.55 + 0.45 * smooth((day - 8) / 7);
  const [x, y, z] = [Math.cos(a), Math.sin(a) * top, 0.2 + 0.35 * Math.sin(a)];
  // Úplně vodorovné světlo by dělalo nekonečné stíny.
  const up = Math.max(0.14, y);
  const l = Math.hypot(x, up, z);
  const hours = night ? Math.min(p, 1 - p) * (24 - day) : -Math.min(p, 1 - p) * day;
  return { dir: [x / l, up / l, z / l], night, light: smooth(0.5 - hours / 1.6), low: smooth(1 - Math.abs(hours) / 1.8), beam: smooth(Math.abs(hours) / 0.9) };
}

export const clock = (time: number): string => { const m = Math.floor(time * 60 + 1e-6) % 1440; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** Kolik oken svítí: první číslo jsou domy, kde se svítí celou noc, druhé jen večer a brzy ráno. */
export function lamps(sky: Sky, time: number): [number, number] {
  const dark = smooth((0.75 - sky.light) / 0.5);
  const late = time < 12 ? smooth((time - 4) / 0.5) : 1 - smooth((time - 22) / 0.8);
  return [dark, dark * late];
}
