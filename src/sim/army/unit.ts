import type { RankRule, UnitRule } from '../rules';
import type { Battle } from './battle';
import type { At, Cover, Fighter, Soldier } from './field';

/** Voják v jednom kroku boje. at = kde stojí, null = není vidět; way = kam se od minulého kroku pohnul. */
export interface Man<U extends Fighter = Fighter> {
  u: U; s: Soldier; rule: UnitRule; rank: RankRule | null; behavior: UnitBehavior;
  at: At | null; still: boolean; busy: boolean; covers: readonly Cover[] | null;
}
/** Střet dvou zblízka, jak ho vidí jejich pravidla. */
export interface Clash {
  by: Man; foe: Man;
  /** Kosinus úhlu mezi tím, kam se útočník dívá, a soupeřem; 1 = přímo před sebou. V domě 1. */ ahead: number;
  /** Totéž u napadeného: 1 = rána přichází zepředu, −1 = zezadu. */ front: number;
  /** Stojí v postavené řadě kopí? */ lined: { by: boolean; foe: boolean };
  indoors: boolean;
  /** Umí schopnost své nebo nižší úrovně? */ can(m: Man, skill: string): boolean;
}
/**
 * Jedna věc, kterou voják v boji umí. true = zabralo mu to tenhle krok a na další v pořadí už nedojde.
 * Hotové jsou v acts.ts; druh si je jen vyjmenuje, nebo si přidá vlastní.
 */
export type Act = <U extends Fighter>(b: Battle<U>, m: Man<U>, dt: number) => boolean;

/** Chování druhu, soubor src/units/druh/unit.ts. Všechno kromě acts je dobrovolné. */
export interface UnitBehavior {
  /** Co v boji zkouší, od nejdůležitějšího. */ acts: readonly Act[];
  /** Násobek zranění, které zblízka rozdá. */ strike?(c: Clash): number;
  /** Násobek zranění, které zblízka dostane. */ suffer?(c: Clash): number;
  /** Zranění, které schytá ten, kdo na něj najede; 0 = nájezd ho srazí. */ met?(c: Clash): number;
  /** Násobek šance, že ho zasáhne střela. */ dodge?(m: Man, can: (skill: string) => boolean): number;
  /** O kolik čtverců dál dosáhne. */ arm?(m: Man, lined: boolean, can: (skill: string) => boolean): number;
  /** Část štítu navíc. */ shield?(can: (skill: string) => boolean): number;
  /** Násobek rychlosti posledních pár čtverců k soupeři. */ rush?(m: Man, can: (skill: string) => boolean): number;
  /** Jak dlouhý rozjezd potřebuje, násobek vlastnosti charge.from a charge.full. */ runUp?(can: (skill: string) => boolean): number;
}
