// Notes for systems, orbits, moons and stations added during play: discovered
// (rolled on the tables) or made by hand. Pure.
import { sectorHexNumber, subsectorHexLabel, type LocalHex } from "../model/coordinates";
import { tables, type Orbit, type OrbitKind, type StarKind, type StarSystem } from "../model/generator";
import { mapFileName, moonPlaceholder, noteName, orbitPlaceholder, stationPlaceholder, systemPlaceholder } from "../model/naming";
import type { Moon } from "../model/moons";
import type { Origin } from "../model/types";
import { FolderNames, folderNotePath, folderOf, inOwnFolder, joinPath, noteLink, notePath, type PathRename } from "./layout";
import { buildMoonNote, buildOrbitNote, buildStationNote, buildSystemNote, type PlannedNote } from "./plan";

export interface AdditionContext {
	sector: string;
	sectorPath: string;
	seed: number;
	mapsFolder: string;
	/** Names in use in the sector's folders. Planning claims the names it uses, so several plans in a row don't clash. */
	names: FolderNames;
}

export type Added = { notes: PlannedNote[] } | { error: string };

/** Every local hex of a subsector, in the generator's order. */
export function subsectorHexes(subsector: string): LocalHex[] {
	const hexes: LocalHex[] = [];
	for (let y = 1; y <= 10; y++) for (let x = 1; x <= 8; x++) hexes.push({ subsector, x, y });
	return hexes;
}

export function hexLabel(local: LocalHex): string {
	return `${sectorHexNumber(local)} (${subsectorHexLabel(local)})`;
}

/**
 * Picks a note name: the wanted one if it is free, or else the placeholder
 * with the wanted name kept as an alias. Undefined when even the placeholder
 * is taken.
 */
function freeName(names: FolderNames, folder: string, wanted: string | undefined, placeholder: string): { basename: string; alias?: string } | undefined {
	const chosen = noteName(wanted, placeholder);
	if (!names.has(folder, chosen.basename)) return chosen;
	if (chosen.basename === placeholder || names.has(folder, placeholder)) return undefined;
	return { basename: placeholder, alias: wanted?.trim() ?? "" };
}

export interface SystemOptions {
	/** The system's name; empty for its placeholder. */
	wantedName?: string;
	/** Text for the system note's `## Notes`. */
	notes?: string;
	/** For systems from a file: a name already in use falls back to the placeholder instead of failing. */
	fallBack?: boolean;
}

/** Notes for a new system and its orbits. Orbits keep their own names, when the system brings them. */
export function planSystem(context: AdditionContext, subsectorPath: string, local: LocalHex, system: StarSystem, origin: Origin, options: SystemOptions | string = {}): Added {
	const { wantedName = "", notes, fallBack = false } = typeof options === "string" ? { wantedName: options } : options;
	const hex = sectorHexNumber(local);
	const placeholder = systemPlaceholder(context.sector, hex);
	// The system's folder goes in its subsector's folder.
	const subsectorFolder = folderOf(subsectorPath);
	const name = fallBack ? freeName(context.names, subsectorFolder, wantedName, placeholder) : noteName(wantedName, placeholder);
	if (!name || context.names.has(subsectorFolder, name.basename)) return { error: `${name?.basename ?? placeholder} is already used in ${subsectorFolder}.` };
	const { basename, alias } = name;
	const systemPath = folderNotePath(subsectorFolder, basename);
	const systemFolder = folderOf(systemPath);
	const sectorLink = noteLink(context.sectorPath);
	const planned = [
		buildSystemNote({
			path: systemPath,
			basename,
			alias,
			placeholder,
			sectorLink,
			subsectorPath,
			origin,
			local,
			system,
			mapPath: joinPath(context.mapsFolder, mapFileName(context.sector, "system", hex)),
			notes,
		}),
	];
	// Orbit notes go beside the system note, in its folder.
	const names = new FolderNames();
	names.add(systemFolder, basename);
	for (const orbit of system.orbits) {
		const orbitPlaceholderName = orbitPlaceholder(basename, orbit.number);
		const orbitName = freeName(names, systemFolder, orbit.customName, orbitPlaceholderName);
		if (!orbitName) return { error: `${orbitPlaceholderName} is already used in ${systemFolder}.` };
		names.add(systemFolder, orbitName.basename);
		planned.push(
			buildOrbitNote({
				path: notePath(systemFolder, orbitName.basename),
				basename: orbitName.basename,
				alias: orbitName.alias,
				placeholder: orbitPlaceholderName,
				sectorLink,
				systemPath,
				origin,
				hex,
				orbit,
				seed: context.seed,
			}),
		);
	}
	context.names.add(subsectorFolder, basename);
	return { notes: planned };
}

/** A note for one new orbit of an existing system. */
export function planOrbit(
	context: AdditionContext,
	system: { path: string; basename: string; hex: string },
	orbit: Orbit,
	origin: Extract<Origin, "discovered" | "custom">,
	wantedName = "",
): Added {
	const placeholder = orbitPlaceholder(system.basename, orbit.number);
	const { basename, alias } = noteName(wantedName, placeholder);
	// Orbit notes go beside the system note, in its folder.
	const folder = folderOf(system.path);
	if (context.names.has(folder, basename)) return { error: `${basename} is already used in ${folder}.` };
	context.names.add(folder, basename);
	return {
		notes: [
			buildOrbitNote({
				path: notePath(folder, basename),
				basename,
				alias,
				placeholder,
				sectorLink: noteLink(context.sectorPath),
				systemPath: system.path,
				origin,
				hex: system.hex,
				orbit,
				seed: context.seed,
			}),
		],
	};
}

const NO_EVENT = "None";
export const eventChoices: readonly string[] = [...tables.events.map((e) => e.name), NO_EVENT];

/** A hand-made system with no orbits yet; orbits are added one at a time. */
export function customSystem(starKind: StarKind, event: string): StarSystem {
	const star = tables.stars.find((s) => s.kind === starKind);
	if (!star) throw new Error(`Unknown star kind: ${starKind}`);
	return {
		star: { name: star.name, tags: [...star.tags], kind: star.kind, roll: 0 },
		orbitDice: [0, 0],
		orbits: [],
		event: { name: event, roll: 0 },
	};
}

export interface CustomOrbitChoices {
	number: number;
	kind: OrbitKind;
	/** Habitable worlds only: table names. */
	worldType?: string;
	civilization?: string;
	feature?: string;
}

/** A hand-made orbit, with names and tags from the generator's tables. */
export function customOrbit(choices: CustomOrbitChoices): Orbit {
	const row = tables.orbits.find((o) => o.kind === choices.kind);
	if (!row) throw new Error(`Unknown orbit kind: ${choices.kind}`);
	const orbit: Orbit = { number: choices.number, name: row.name, tags: [...row.tags], kind: row.kind, roll: 0 };
	if (choices.kind === "habitable") {
		const world = tables.planetTypes.find((p) => p.name === choices.worldType) ?? tables.planetTypes[0];
		const civ = tables.civilizations.find((c) => c.name === choices.civilization) ?? tables.civilizations[0];
		const feature = tables.features.find((f) => f.name === choices.feature) ?? tables.features[0];
		if (!world || !civ || !feature) throw new Error("The generator's tables are empty.");
		orbit.planet = {
			name: world.name,
			description: world.description,
			roll: 0,
			civilization: { name: civ.name, tags: [...civ.tags], kind: undefined, roll: 0 },
			feature: { name: feature.name, tags: [...feature.tags], kind: undefined, roll: 0 },
		};
	}
	return orbit;
}

/** The next free orbit number of a system. */
export function nextOrbitNumber(existing: readonly number[]): number {
	return existing.length === 0 ? 1 : Math.max(...existing) + 1;
}


/** A planet that moons or stations are added to. */
export interface Planet {
	path: string;
	basename: string;
	hex: string;
	orbit: number;
	systemPath: string;
}

export type AddedAroundPlanet =
	| {
			notes: PlannedNote[];
			/** Where the planet note goes first, when it isn't a folder note yet. */
			move?: PathRename;
			/** The planet note's path once moved. */
			planetPath: string;
	  }
	| { error: string };

/**
 * Where a planet's moons and stations go: its own folder. A planet that has
 * none yet is moved into a new folder of its name, becoming a folder note.
 */
function planetHome(planet: Planet): { folder: string; move?: PathRename; planetPath: string } {
	if (inOwnFolder(planet.path, "orbit")) return { folder: folderOf(planet.path), planetPath: planet.path };
	const folder = joinPath(folderOf(planet.path), planet.basename);
	const planetPath = notePath(folder, planet.basename);
	return { folder, move: { from: planet.path, to: planetPath }, planetPath };
}

/** Notes for moons around a planet, each with the name wanted, if any. */
export function planMoons(context: AdditionContext, planet: Planet, moons: readonly { moon: Moon; wantedName?: string }[]): AddedAroundPlanet {
	const { folder, move, planetPath } = planetHome(planet);
	const ref = { path: planetPath, hex: planet.hex, orbit: planet.orbit, systemPath: planet.systemPath };
	const notes: PlannedNote[] = [];
	const names = context.names;
	// The planet note's own name, in its folder.
	if (move) names.add(folder, planet.basename);
	for (const { moon, wantedName } of moons) {
		const placeholder = moonPlaceholder(planet.basename, moon.number);
		const name = wantedName ? noteName(wantedName, placeholder) : { basename: placeholder };
		if (names.has(folder, name.basename)) return { error: `${name.basename} is already used in ${folder}.` };
		names.add(folder, name.basename);
		notes.push(
			buildMoonNote({
				path: notePath(folder, name.basename),
				basename: name.basename,
				alias: "alias" in name ? name.alias : undefined,
				placeholder,
				sectorLink: noteLink(context.sectorPath),
				planet: ref,
				origin: "custom",
				moon,
			}),
		);
	}
	return { notes, planetPath, ...(move ? { move } : {}) };
}

export interface StationChoices {
	number: number;
	role: string;
	count?: string;
	name?: string;
	traits?: readonly string[];
}

/** A note for a station or satellite network around a planet. */
export function planStation(context: AdditionContext, planet: Planet, choices: StationChoices): AddedAroundPlanet {
	const { folder, move, planetPath } = planetHome(planet);
	if (move) context.names.add(folder, planet.basename);
	const placeholder = stationPlaceholder(planet.basename, choices.number);
	const { basename, alias } = noteName(choices.name, placeholder);
	if (context.names.has(folder, basename)) return { error: `${basename} is already used in ${folder}.` };
	context.names.add(folder, basename);
	const note = buildStationNote({
		path: notePath(folder, basename),
		basename,
		alias,
		placeholder,
		sectorLink: noteLink(context.sectorPath),
		planet: { path: planetPath, hex: planet.hex, orbit: planet.orbit, systemPath: planet.systemPath },
		number: choices.number,
		role: choices.role.trim() || "Station",
		...(choices.count ? { count: choices.count } : {}),
		...(choices.traits ? { traits: choices.traits } : {}),
	});
	return { notes: [note], planetPath, ...(move ? { move } : {}) };
}
