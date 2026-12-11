// Notes for systems and orbits added during play: discovered (rolled on the
// generator's tables) or made by hand. Pure.
import { sectorHexNumber, subsectorHexLabel, type LocalHex } from "../model/coordinates";
import { tables, type Orbit, type OrbitKind, type StarKind, type StarSystem } from "../model/generator";
import { mapFileName, noteName, orbitPlaceholder, systemPlaceholder } from "../model/naming";
import type { Origin } from "../model/types";
import { joinPath, noteLink, notePath } from "./layout";
import { buildOrbitNote, buildSystemNote, type PlannedNote } from "./plan";

export interface AdditionContext {
	sector: string;
	sectorPath: string;
	seed: number;
	systemsFolder: string;
	orbitsFolder: string;
	mapsFolder: string;
	/** Note names in use in the Systems and Orbits folders. */
	systemNames: ReadonlySet<string>;
	orbitNames: ReadonlySet<string>;
}

export type Added = { notes: PlannedNote[] } | { error: string };

const taken = (names: ReadonlySet<string>, name: string): boolean => {
	const key = name.toLowerCase();
	for (const n of names) if (n.toLowerCase() === key) return true;
	return false;
};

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
function freeName(names: ReadonlySet<string>, wanted: string | undefined, placeholder: string): { basename: string; alias?: string } | undefined {
	const chosen = noteName(wanted, placeholder);
	if (!taken(names, chosen.basename)) return chosen;
	if (chosen.basename === placeholder || taken(names, placeholder)) return undefined;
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
	const name = fallBack ? freeName(context.systemNames, wantedName, placeholder) : noteName(wantedName, placeholder);
	if (!name || taken(context.systemNames, name.basename)) return { error: `${name?.basename ?? placeholder} is already used in ${context.systemsFolder}.` };
	const { basename, alias } = name;
	const systemPath = notePath(context.systemsFolder, basename);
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
	const orbitNames = new Set(context.orbitNames);
	for (const orbit of system.orbits) {
		const orbitPlaceholderName = orbitPlaceholder(basename, orbit.number);
		const orbitName = freeName(orbitNames, orbit.customName, orbitPlaceholderName);
		if (!orbitName) return { error: `${orbitPlaceholderName} is already used in ${context.orbitsFolder}.` };
		orbitNames.add(orbitName.basename);
		planned.push(
			buildOrbitNote({
				path: notePath(context.orbitsFolder, orbitName.basename),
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
	if (taken(context.orbitNames, basename)) return { error: `${basename} is already used in ${context.orbitsFolder}.` };
	return {
		notes: [
			buildOrbitNote({
				path: notePath(context.orbitsFolder, basename),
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

