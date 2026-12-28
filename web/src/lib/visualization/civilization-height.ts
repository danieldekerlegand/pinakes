import type { CivilizationFeature } from './geospatial-types';

/** Meters for a hundred million people */
const TALLEST = 1_400_000;

/** How high a civilization stands, in meters: the root of the most people it is recorded to have had, so that one of a million can be seen beside one of a hundred million. */
export const heightOf = ({ properties: { population } }: Pick<CivilizationFeature, 'properties'>) => Math.sqrt((population ?? 0) / 1e8) * TALLEST;

/** "4.5 million", "100 million", "400,000" */
export const people = (population: number) => (population >= 1e6 ? `${(population / 1e6).toLocaleString('en', { maximumFractionDigits: population < 1e7 ? 1 : 0 })} million` : population.toLocaleString('en'));
