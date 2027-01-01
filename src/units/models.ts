import type { UnitModel } from '../render/unitParts';
import { iconFrame } from '../ui/icons';

/** Vzhled všech druhů postav; složky se najdou samy, viz index.ts. */
const all = import.meta.glob<UnitModel>('./*/model.ts', { eager: true, import: 'default' });
const models = new Map(Object.entries(all).map(([path, m]) => [path.split('/')[1]!, m]));
export const modelOf = (kind: string): UnitModel => models.get(kind) ?? models.get('worker')!;
/** Obrázek druhu do panelu. */
export const unitPicture = (kind: string): string => iconFrame(modelOf(kind).icon);
