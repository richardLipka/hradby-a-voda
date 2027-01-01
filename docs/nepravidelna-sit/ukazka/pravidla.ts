import type { Rules } from '../../../src/sim/rules';
import resources from '../../../public/data/resources.json';
import buildings from '../../../public/data/buildings.json';
import trees from '../../../public/data/trees.json';
import worker from '../../../src/units/worker/rules.json';
import water from '../../../public/data/water.json';
import soils from '../../../public/data/soils.json';
import weather from '../../../public/data/weather.json';
import walls from '../../../public/data/walls.json';
import spans from '../../../public/data/bridges.json';
import houses from '../../../public/data/houses.json';
import roads from '../../../public/data/roads.json';
import clutter from '../../../public/data/clutter.json';

/** Stejná pravidla, jaká si hra načítá za běhu. */
export const rules = { resources, buildings, trees, units: { worker }, water, soils, weather, walls, spans, houses, roads, clutter } as unknown as Rules;
