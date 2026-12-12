// What the sector, subsector, system and moon maps show, read from notes'
// current names and properties. Pure: works on planned notes and on notes
// read from the vault alike.
import { parseSectorHex, toLocalHex, type LocalHex } from "../model/coordinates";
import { parseSpacerId } from "../model/ids";
import { emptyHexesOf, explorationOf, exploredHexes, type Exploration } from "../model/exploration";
import { moonPlaceholder, orbitPlaceholder, stationPlaceholder, subsectorPlaceholder, systemPlaceholder } from "../model/naming";

export interface NoteRecord {
	basename: string;
	spacerType: string;
	spacerId: string;
	frontmatter: Record<string, unknown>;
}

export interface MapOrbit {
	number: number;
	kind: string;
	/** Note name. */
	label: string;
	/** Set when the orbit has been named. */
	name?: string;
	/** How many moons and stations it has, for the dots under it on the system map. */
	moons: number;
	stations: number;
}

/** A moon or station on a moon map. */
export interface MapSatellite {
	/** "m1" or "s1": the end of its spacer_id. */
	key: string;
	number: number;
	/** A moon's kind, or "station". */
	kind: string;
	label: string;
	name?: string;
	/** Stations: their role, and a network's count. */
	role?: string;
	count?: string;
}

/** A planet with a moon map: one with moons or stations, or a moon_count from having had them. */
export interface MapPlanet {
	/** The orbit's spacer_id. */
	id: string;
	hex: string;
	number: number;
	kind: string;
	label: string;
	rings?: string;
	moons: MapSatellite[];
	stations: MapSatellite[];
}

export interface MapSystem {
	hex: string;
	local: LocalHex;
	starKind: string;
	starName: string;
	label: string;
	name?: string;
	orbits: MapOrbit[];
}

export interface MapSubsector {
	id: string;
	label: string;
	name?: string;
}

export interface MapModel {
	sector: string;
	subsectors: Map<string, MapSubsector>;
	systems: MapSystem[];
	/** Planets with moon maps, by orbit spacer_id. */
	planets: Map<string, MapPlanet>;
	/** Set for a sector explored hex by hex. */
	exploration?: Exploration;
	/** Sector hexes explored: holding a system or found empty. Meaningful only with `exploration`. */
	explored: Set<string>;
}

/** True when a hex should be drawn as not explored yet. */
export const isUnexplored = (model: MapModel, hex: string): boolean => model.exploration !== undefined && !model.explored.has(hex);

const str = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");

export function buildModel(sector: string, records: readonly NoteRecord[]): MapModel {
	const subsectors = new Map<string, MapSubsector>();
	const systems = new Map<string, MapSystem>();
	const empty: string[] = [];
	let exploration: Exploration | undefined;
	const orbits: { hex: string; number: number; record: NoteRecord }[] = [];
	const satellites: { planet: string; key: string; number: number; record: NoteRecord }[] = [];

	for (const record of records) {
		let id;
		try {
			id = parseSpacerId(record.spacerId);
		} catch {
			continue;
		}
		if (id.type === "sector") {
			exploration = explorationOf(record.frontmatter);
		} else if (id.type === "subsector") {
			empty.push(...emptyHexesOf(record.frontmatter));
			const placeholder = subsectorPlaceholder(sector, id.subsector);
			subsectors.set(id.subsector, {
				id: id.subsector,
				label: record.basename,
				...(record.basename !== placeholder ? { name: record.basename } : {}),
			});
		} else if (id.type === "system") {
			const placeholder = systemPlaceholder(sector, id.hex);
			systems.set(id.hex, {
				hex: id.hex,
				local: toLocalHex(parseSectorHex(id.hex)),
				starKind: str(record.frontmatter.star_kind),
				starName: str(record.frontmatter.star),
				label: record.basename,
				...(record.basename !== placeholder ? { name: record.basename } : {}),
				orbits: [],
			});
		} else if (id.type === "orbit") {
			orbits.push({ hex: id.hex, number: id.orbit, record });
		} else if ((id.type === "moon" || id.type === "station") && record.spacerType === id.type) {
			const number = id.type === "moon" ? id.moon : id.station;
			satellites.push({ planet: `${id.hex}-${id.orbit}`, key: `${id.type === "moon" ? "m" : "s"}${number}`, number, record });
		}
	}

	const planets = new Map<string, MapPlanet>();
	const planetRecords = new Map(orbits.map((o) => [`${o.hex}-${o.number}`, o]));
	const planetOf = (planetId: string): MapPlanet | undefined => {
		let planet = planets.get(planetId);
		const orbit = planetRecords.get(planetId);
		if (planet || !orbit) return planet;
		const rings = str(orbit.record.frontmatter.rings);
		planet = { id: planetId, hex: orbit.hex, number: orbit.number, kind: str(orbit.record.frontmatter.kind), label: orbit.record.basename, ...(rings ? { rings } : {}), moons: [], stations: [] };
		planets.set(planetId, planet);
		return planet;
	};
	for (const orbit of orbits) {
		const fm = orbit.record.frontmatter;
		if (fm.moon_count !== undefined && fm.moon_count !== null && fm.moon_count !== "") planetOf(`${orbit.hex}-${orbit.number}`);
	}
	for (const { planet: planetId, key, number, record } of satellites) {
		const planet = planetOf(planetId);
		if (!planet) continue;
		const moon = key.startsWith("m");
		const placeholder = moon ? moonPlaceholder(planet.label, number) : stationPlaceholder(planet.label, number);
		const role = str(record.frontmatter.role);
		const count = str(record.frontmatter.count);
		(moon ? planet.moons : planet.stations).push({
			key,
			number,
			kind: moon ? str(record.frontmatter.kind) : "station",
			label: record.basename,
			...(record.basename !== placeholder ? { name: record.basename } : {}),
			...(role ? { role } : {}),
			...(count ? { count } : {}),
		});
	}
	for (const planet of planets.values()) {
		planet.moons.sort((a, b) => a.number - b.number);
		planet.stations.sort((a, b) => a.number - b.number);
	}

	for (const { hex, number, record } of orbits) {
		const system = systems.get(hex);
		if (!system) continue;
		const placeholder = orbitPlaceholder(system.label, number);
		const planet = planets.get(`${hex}-${number}`);
		system.orbits.push({
			number,
			kind: str(record.frontmatter.kind),
			label: record.basename,
			...(record.basename !== placeholder ? { name: record.basename } : {}),
			moons: planet?.moons.length ?? 0,
			stations: planet?.stations.length ?? 0,
		});
	}
	for (const system of systems.values()) system.orbits.sort((a, b) => a.number - b.number);

	return {
		sector,
		subsectors,
		systems: [...systems.values()].sort((a, b) => a.hex.localeCompare(b.hex)),
		planets,
		...(exploration ? { exploration } : {}),
		explored: exploredHexes(systems.keys(), empty),
	};
}
