import type { UnitBehavior } from '../sim/army/unit';
import type { RankRule, UnitRule } from '../sim/rules';

/**
 * Druhy postav. Každý má svou složku: rules.json jsou vlastnosti, unit.ts chování a model.ts vzhled a obrázek do panelu.
 * Složky se najdou samy, takže nový druh znamená jen novou složku. Vzhled načítá zvlášť models.ts, aby pravidla nepotřebovala kreslení.
 */
type RawRank = Omit<RankRule, 'speed' | 'melee' | 'accuracy' | 'range' | 'damage' | 'pierce' | 'reload'> & Partial<RankRule>;
type Raw = Omit<UnitRule, 'ranks'> & { ranks?: RawRank[] };
const kindOf = (path: string): string => path.split('/')[1]!;
const data = import.meta.glob<Raw>('./*/rules.json', { eager: true, import: 'default' });
const code = import.meta.glob<UnitBehavior>('./*/unit.ts', { eager: true, import: 'default' });

const NO_SHOT = { accuracy: 0, range: 0, damage: 0, pierce: 0, reload: 0 };
/** Vlastnosti všech druhů v pořadí nabídky. */
export const unitRules: Record<string, UnitRule> = Object.fromEntries(Object.entries(data)
  .map(([path, u]): [string, UnitRule] => [kindOf(path), { ...u, ...(u.ranks ? { ranks: u.ranks.map((r) => ({ ...NO_SHOT, speed: u.speed, melee: u.melee, ...(u.ranks!.some((o) => o.shield !== undefined) ? { shield: 0 } : {}), ...r })) } : {}) } as UnitRule])
  .sort((a, b) => a[1].order - b[1].order));

const behaviors = new Map(Object.entries(code).map(([path, b]) => [kindOf(path), b]));
/** Chování druhu; bez souboru unit.ts se jen brání. */
export const behaviorOf = (kind: string): UnitBehavior => behaviors.get(kind) ?? behaviors.get('worker')!;
