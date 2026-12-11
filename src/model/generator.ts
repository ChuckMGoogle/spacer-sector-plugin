// The only module that imports the vendored generator. Everything else in the
// plugin goes through here.
import generator from "../vendor/generator.js";
import type { OrbitKind, Random, StarKind, StarSystem, Subsector } from "../vendor/generator.js";

export type { Location, Orbit, OrbitKind, Planet, Random, StarKind, StarSystem, Subsector } from "../vendor/generator.js";

export const { defaultOccupancyThreshold, dimensions } = generator;

export function generateSector(random: Random = Math.random, threshold = defaultOccupancyThreshold): Subsector[] {
	return generator.generateSector(random, threshold);
}

export function generateSystem(random: Random = Math.random): StarSystem {
	return generator.generateSystem(random);
}

export function restoreSectorFile(file: unknown): { sector: Subsector[]; sectorThreshold: number | undefined } {
	return generator.restoreSectorFile(file);
}

/** A random source that returns the given d6 results in order. */
export function scriptedDice(dice: readonly number[]): Random {
	const queue = [...dice];
	return () => {
		const value = queue.shift();
		if (value === undefined) throw new Error("scriptedDice: ran out of dice");
		return (value - 1) / 6;
	};
}

export interface TableRow<K = undefined> {
	roll: number;
	name: string;
	tags: string[];
	kind: K;
}

export interface PlanetTypeRow {
	roll: number;
	name: string;
	description: string;
}

export interface Tables {
	stars: TableRow<StarKind>[];
	orbits: TableRow<OrbitKind>[];
	planetTypes: PlanetTypeRow[];
	civilizations: TableRow[];
	features: TableRow[];
	events: { roll: number; name: string }[];
}

const D6 = [1, 2, 3, 4, 5, 6] as const;

/**
 * Reads the generator's tables by rolling systems with chosen dice. The
 * generator doesn't export its tables, and this keeps it the single source
 * of their names and tags.
 */
function readTables(): Tables {
	const tables: Tables = { stars: [], orbits: [], planetTypes: [], civilizations: [], features: [], events: [] };
	for (const roll of D6) {
		// star, two orbit dice (1+1 = two orbits), orbit 1 habitable (4) with
		// planet type, civilization and feature, orbit 2 (habitable too on a 4,
		// which needs three more dice), event
		const orbit2 = roll === 4 ? [roll, 1, 1, 1] : [roll];
		const system = generateSystem(scriptedDice([roll, 1, 1, 4, roll, roll, roll, ...orbit2, roll]));
		const [habitable, other] = system.orbits;
		const planet = habitable?.planet;
		if (!habitable || !other || !planet) throw new Error("Unexpected generator output");
		tables.stars.push(row(system.star));
		tables.orbits.push(row(other));
		tables.planetTypes.push({ roll, name: planet.name, description: planet.description });
		tables.civilizations.push({ roll, name: planet.civilization.name, tags: [...planet.civilization.tags], kind: undefined });
		tables.features.push({ roll, name: planet.feature.name, tags: [...planet.feature.tags], kind: undefined });
		tables.events.push({ roll, name: system.event.name });
	}
	return tables;
}

function row<K>(entry: { roll: number; name: string; tags: string[]; kind: K }): TableRow<K> {
	return { roll: entry.roll, name: entry.name, tags: [...entry.tags], kind: entry.kind };
}

export const tables: Readonly<Tables> = readTables();

export const orbitKinds: readonly OrbitKind[] = ["rocky", "gas", "habitable", "belt", "derelict"];
export const starKinds: readonly StarKind[] = ["red", "yellow", "blue", "binary", "neutron", "black"];
