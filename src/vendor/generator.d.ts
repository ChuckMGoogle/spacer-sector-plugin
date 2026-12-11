// Type declarations for generator.js, a verbatim copy of js/generator.js from
// the LonerSpacerSystemGenerator repo. Keep these in step when the copy is updated.

export interface RolledEntry<K extends string = string> {
	name: string;
	tags: string[];
	kind: K;
	roll: number;
}

export interface RolledTrait {
	name: string;
	tags: string[];
	kind: undefined;
	roll: number;
}

export type StarKind = "red" | "yellow" | "blue" | "binary" | "neutron" | "black";
export type OrbitKind = "rocky" | "gas" | "habitable" | "belt" | "derelict";

export interface Planet {
	name: string;
	description: string;
	roll: number;
	civilization: RolledTrait;
	feature: RolledTrait;
}

export interface Orbit extends RolledEntry<OrbitKind> {
	number: number;
	planet?: Planet;
	customName?: string;
	notes?: string;
}

export interface StarSystem {
	star: RolledEntry<StarKind>;
	orbitDice: [number, number];
	orbits: Orbit[];
	event: { name: string; roll: number };
	name?: string;
}

export interface Location {
	x: number;
	y: number;
	coordinate: string;
	systemRoll: number | undefined;
	system: StarSystem | undefined;
	notes?: string;
}

export interface Subsector {
	id: string;
	locations: Location[];
	name?: string;
}

export type Random = () => number;

declare const generator: {
	defaultOccupancyThreshold: number;
	dimensions: Readonly<{ sectorColumns: number; sectorRows: number; columns: number; rows: number }>;
	generateSector(random?: Random, threshold?: number): Subsector[];
	generateSystem(random?: Random): StarSystem;
	restoreSectorFile(file: unknown): { sector: Subsector[]; sectorThreshold: number | undefined };
	subsectorLabel(subsector: { id: string; name?: string }): string;
};

export default generator;
