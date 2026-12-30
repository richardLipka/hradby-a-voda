/** Hrana mapky; do domů a cest se počítá jen její vnitřek. */
export const MAPKA = 32;
export const KROK = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Pořadí strany v SIDES (východ, jih, západ, sever) ↔ strana mapky (sever, východ, jih, západ). */
export const zeSides = (d: number): number => (d + 1) % 4;
export const doSides = (e: number): number => (e + 3) % 4;

/** Rozvinutý kus sítě. */
export interface Mapka {
  /** Buňka a její natočení na políčku mapky; −1 = nic. Strana e mapky je hrana (e + rot) % 4 buňky. */
  bunka: Int32Array; rot: Uint8Array;
  /** Vlastní buňky a jejich políčka. */
  vlastni: number[]; pole: number[];
  /** Rohy políček v síti po řádcích (S + 1), x a z za sebou; dál od vlastních buněk jen přibližně. */
  P: Float32Array;
  /** Uzel sítě v každém rohu; kde žádný není, ten nejbližší. */
  V: Int32Array;
  /** Políčka přes nepravidelný uzel, u kterých si lze vybrat z několika buněk. */
  jinak: Map<number, number[]>;
  seams: Set<number>; voids: Uint8Array;
  /** Obdélník vlastních buněk. */
  x0: number; y0: number; x1: number; y1: number;
}

/** Buňka a její natočení vůči rovné mapce. */
export type Misto = { b: number; r: number };
