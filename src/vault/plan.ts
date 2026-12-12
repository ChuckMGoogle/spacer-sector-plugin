// Turns a sector (rolled by the generator or restored from a JSON export)
// into the folders, notes and front matter to create. Pure: no Obsidian API,
// so it is tested without a vault. Writing the plan is the note writer's job.
import type { SpacerSettings } from "../settings";
import { sectorHexNumber, subsectorHexLabel, type LocalHex } from "../model/coordinates";
import type { Orbit, StarSystem, Subsector } from "../model/generator";
import { SECTOR_ID, moonId, orbitId, stationId, subsectorId, systemId } from "../model/ids";
import type { Moon } from "../model/moons";
import { mapFileName, noteName, orbitPlaceholder, sanitizeName, subsectorPlaceholder, systemPlaceholder } from "../model/naming";
import type { Origin, SpacerType } from "../model/types";
import { bodyScale, rollBodyScale } from "../model/worlds";
import { defaultWorldType, summaryLines } from "../model/properties";
import type { Exploration } from "../model/exploration";
import { RESERVED_IN_SECTOR, folderNotePath, folderOf, joinPath, noteLink, notePath, sectorFolders } from "./layout";

export type FrontmatterValue = string | number | string[];

export interface LocationNote {
	/** Sector-wide hex, e.g. 1303. */
	hex: string;
	/** The generator's local form, e.g. "B 0503". */
	subsectorHex: string;
	text: string;
}

export interface PlannedNote {
	path: string;
	basename: string;
	placeholder: string;
	spacerType: SpacerType;
	spacerId: string;
	frontmatter: Record<string, FrontmatterValue>;
	/** Path of the note's parent, for up-links. */
	parentPath?: string;
	/** Map embedded in the note, when it has one from the start. */
	mapPath?: string;
	/** Starting text for the note's `## Notes` section. */
	notes?: string;
	/** Notes attached to empty hexes; subsector notes only. */
	locationNotes?: LocationNote[];
	/** Lines of the generated summary, as rolled when the note was made. */
	summary: string[];
	/** Embedded Bases view listing the note's children. */
	children?: ChildrenView;
}

export interface ChildrenView {
	heading: string;
	/** View name in the sector's .base file. */
	view: string;
}

/** Names of the views in each sector's .base file that notes embed. */
export const CHILD_VIEWS = {
	subsectors: "Subsectors",
	systems: "Systems here",
	orbits: "Orbits here",
	moons: "Moons here",
} as const;

export interface SectorPlan {
	sector: string;
	seed: number;
	folders: string[];
	notes: PlannedNote[];
	basePath: string;
	/** Maps created with the sector: the sector, subsector and system maps. */
	mapPaths: string[];
	/** Problems that didn't stop the plan, such as a name already in use. */
	warnings: string[];
	/** Other files to create, such as a revealed sector's hidden contents. */
	files?: { path: string; text: string }[];
}

export interface SectorInput {
	/** Sector name as the user typed it. */
	name: string;
	seed: number;
	threshold: number | undefined;
	subsectors: Subsector[];
	origin: Extract<Origin, "generated" | "imported">;
	/** For a sector explored hex by hex; `subsectors` then hold no systems yet. */
	exploration?: Exploration;
}

/** Claims note names within one folder. Names compare case-insensitively, as on macOS and Windows. */
class NameRegistry {
	private readonly taken = new Set<string>();

	reserve(name: string): void {
		this.taken.add(name.toLowerCase());
	}

	isFree(name: string): boolean {
		return !this.taken.has(name.toLowerCase());
	}
}

interface Claim {
	wanted: string | undefined;
	placeholder: string;
}

/**
 * Picks a note name for each item in one folder. Placeholders of unnamed
 * items are reserved first; then each named item gets its name if it is
 * still free, or else falls back to its placeholder with the name kept as an
 * alias.
 */
function assignNames(claims: Claim[], what: string, warnings: string[], reserved: readonly string[] = []): { basename: string; alias?: string }[] {
	const registry = new NameRegistry();
	for (const name of reserved) registry.reserve(name);
	const chosen = claims.map((c) => noteName(c.wanted, c.placeholder));
	chosen.forEach((n, i) => {
		if (n.basename === claims[i]?.placeholder) registry.reserve(n.basename);
	});
	return chosen.map((n, i) => {
		const claim = claims[i] as Claim;
		if (n.basename === claim.placeholder) return n;
		if (registry.isFree(n.basename)) {
			registry.reserve(n.basename);
			return n;
		}
		warnings.push(`The ${what} name "${claim.wanted}" is already used, so ${claim.placeholder} keeps its placeholder name.`);
		registry.reserve(claim.placeholder);
		return { basename: claim.placeholder, alias: claim.wanted?.trim() };
	});
}

function withAliases(frontmatter: Record<string, FrontmatterValue>, alias: string | undefined): Record<string, FrontmatterValue> {
	if (alias) frontmatter.aliases = [alias];
	return frontmatter;
}

function cleanText(text: string | undefined): string | undefined {
	const trimmed = text?.trim();
	return trimmed ? trimmed : undefined;
}

export interface SystemNoteInput {
	path: string;
	basename: string;
	alias: string | undefined;
	placeholder: string;
	sectorLink: string;
	subsectorPath: string;
	origin: Origin;
	local: LocalHex;
	system: StarSystem;
	mapPath: string;
	notes: string | undefined;
}

export function buildSystemNote(input: SystemNoteInput): PlannedNote {
	const { system, local } = input;
	const hex = sectorHexNumber(local);
	const notesText = cleanText(input.notes);
	return {
		path: input.path,
		basename: input.basename,
		placeholder: input.placeholder,
		spacerType: "system",
		spacerId: systemId(hex),
		frontmatter: withAliases(
			{
				spacer_type: "system",
				spacer_id: hex,
				sector: input.sectorLink,
				origin: input.origin,
				subsector: noteLink(input.subsectorPath),
				hex,
				subsector_hex: subsectorHexLabel(local),
				star: system.star.name,
				star_kind: system.star.kind,
				event: system.event.name,
				orbit_count: system.orbits.length,
			},
			input.alias,
		),
		parentPath: input.subsectorPath,
		mapPath: input.mapPath,
		summary: summaryLines("system", { star: system.star.name, event: system.event.name }),
		children: { heading: "Orbits", view: CHILD_VIEWS.orbits },
		...(notesText ? { notes: notesText } : {}),
	};
}

export interface OrbitNoteInput {
	path: string;
	basename: string;
	alias: string | undefined;
	placeholder: string;
	sectorLink: string;
	systemPath: string;
	origin: Origin;
	hex: string;
	orbit: Orbit;
	/** Sector seed, for the body's size. */
	seed: number;
}

export function buildOrbitNote(input: OrbitNoteInput): PlannedNote {
	const { orbit, hex } = input;
	const id = orbitId(hex, orbit.number);
	const frontmatter: Record<string, FrontmatterValue> = {
		spacer_type: "orbit",
		spacer_id: id,
		sector: input.sectorLink,
		origin: input.origin,
		system: noteLink(input.systemPath),
		hex,
		orbit: orbit.number,
		kind: orbit.kind,
	};
	if (orbit.planet) {
		frontmatter.world_type = orbit.planet.name;
		frontmatter.civilization = orbit.planet.civilization.name;
		frontmatter.feature = orbit.planet.feature.name;
	} else {
		const worldType = defaultWorldType(orbit.kind);
		if (worldType) frontmatter.world_type = worldType;
	}
	const scale = rollBodyScale(orbit.kind, input.seed, id);
	if (scale) Object.assign(frontmatter, scale);
	const notesText = cleanText(orbit.notes);
	return {
		path: input.path,
		basename: input.basename,
		placeholder: input.placeholder,
		spacerType: "orbit",
		spacerId: id,
		frontmatter: withAliases(frontmatter, input.alias),
		parentPath: input.systemPath,
		summary: summaryLines("orbit", frontmatter),
		...(notesText ? { notes: notesText } : {}),
	};
}

/** A moon or station: what it needs to know about its planet. */
export interface PlanetRef {
	path: string;
	hex: string;
	orbit: number;
	systemPath: string;
}

export interface MoonNoteInput {
	path: string;
	basename: string;
	alias: string | undefined;
	placeholder: string;
	sectorLink: string;
	planet: PlanetRef;
	origin: Origin;
	moon: Moon;
}

export function buildMoonNote(input: MoonNoteInput): PlannedNote {
	const { moon, planet } = input;
	const id = moonId(planet.hex, planet.orbit, moon.number);
	const frontmatter: Record<string, FrontmatterValue> = {
		spacer_type: "moon",
		spacer_id: id,
		sector: input.sectorLink,
		origin: input.origin,
		system: noteLink(planet.systemPath),
		planet: noteLink(planet.path),
		hex: planet.hex,
		orbit: planet.orbit,
		moon: moon.number,
		kind: moon.kind,
	};
	if (moon.traits.length > 0) frontmatter.traits = moon.traits;
	if (moon.worldType) frontmatter.world_type = moon.worldType;
	if (moon.size !== undefined) Object.assign(frontmatter, bodyScale(moon.size));
	return {
		path: input.path,
		basename: input.basename,
		placeholder: input.placeholder,
		spacerType: "moon",
		spacerId: id,
		frontmatter: withAliases(frontmatter, input.alias),
		parentPath: planet.path,
		summary: summaryLines("moon", frontmatter),
	};
}

export interface StationNoteInput {
	path: string;
	basename: string;
	alias: string | undefined;
	placeholder: string;
	sectorLink: string;
	planet: PlanetRef;
	number: number;
	role: string;
	/** Networks: how many, as a number or text. */
	count?: string;
	traits?: readonly string[];
}

export function buildStationNote(input: StationNoteInput): PlannedNote {
	const { planet } = input;
	const id = stationId(planet.hex, planet.orbit, input.number);
	const frontmatter: Record<string, FrontmatterValue> = {
		spacer_type: "station",
		spacer_id: id,
		sector: input.sectorLink,
		origin: "custom",
		system: noteLink(planet.systemPath),
		planet: noteLink(planet.path),
		hex: planet.hex,
		orbit: planet.orbit,
		station: input.number,
		kind: "station",
		role: input.role,
	};
	if (input.traits && input.traits.length > 0) frontmatter.traits = [...input.traits];
	const count = input.count?.trim();
	if (count) frontmatter.count = /^\d+$/.test(count) ? Number(count) : count;
	return {
		path: input.path,
		basename: input.basename,
		placeholder: input.placeholder,
		spacerType: "station",
		spacerId: id,
		frontmatter: withAliases(frontmatter, input.alias),
		parentPath: planet.path,
		summary: summaryLines("station", frontmatter),
	};
}

export function planSector(input: SectorInput, settings: SpacerSettings): SectorPlan {
	const sector = sanitizeName(input.name);
	if (!sector) throw new Error("The sector needs a name.");
	if (input.subsectors.length !== 16) throw new Error("A sector has 16 subsectors.");

	const warnings: string[] = [];
	const folders = sectorFolders(sector, settings);
	const notes: PlannedNote[] = [];
	const mapPaths: string[] = [];
	const map = (kind: Parameters<typeof mapFileName>[1], id?: string): string => {
		const path = joinPath(folders.maps, mapFileName(sector, kind, id));
		mapPaths.push(path);
		return path;
	};

	// Sector note
	const sectorPath = notePath(folders.root, sector);
	const sectorLink = noteLink(sectorPath);
	const sectorFrontmatter: Record<string, FrontmatterValue> = {
		spacer_type: "sector",
		spacer_id: SECTOR_ID,
		origin: input.origin,
		sector_seed: input.seed,
	};
	if (input.threshold !== undefined) sectorFrontmatter.threshold = input.threshold;
	if (input.exploration) sectorFrontmatter.exploration = input.exploration;
	notes.push({
		path: sectorPath,
		basename: sector,
		placeholder: sector,
		spacerType: "sector",
		spacerId: SECTOR_ID,
		frontmatter: withAliases(sectorFrontmatter, sector !== input.name.trim() ? input.name.trim() : undefined),
		mapPath: map("sector"),
		summary: summaryLines("sector", sectorFrontmatter),
		children: { heading: "Subsectors", view: CHILD_VIEWS.subsectors },
	});

	// Subsector notes
	// Subsector folders sit in the sector folder, beside its Maps folder.
	const subsectorNames = assignNames(
		input.subsectors.map((s) => ({ wanted: s.name, placeholder: subsectorPlaceholder(sector, s.id) })),
		"subsector",
		warnings,
		RESERVED_IN_SECTOR,
	);
	const subsectorPaths = new Map<string, string>();
	input.subsectors.forEach((subsector, index) => {
		const { basename, alias } = subsectorNames[index] as { basename: string; alias?: string };
		const path = folderNotePath(folders.root, basename);
		subsectorPaths.set(subsector.id, path);
		const locationNotes = subsector.locations
			.filter((l) => !l.system && cleanText(l.notes))
			.map((l) => {
				const local = { subsector: subsector.id, x: l.x, y: l.y };
				return { hex: sectorHexNumber(local), subsectorHex: subsectorHexLabel(local), text: cleanText(l.notes) as string };
			});
		notes.push({
			path,
			basename,
			placeholder: subsectorPlaceholder(sector, subsector.id),
			spacerType: "subsector",
			spacerId: subsectorId(subsector.id),
			frontmatter: withAliases(
				{ spacer_type: "subsector", spacer_id: subsector.id, sector: sectorLink, origin: input.origin },
				alias,
			),
			parentPath: sectorPath,
			mapPath: map("subsector", subsector.id),
			summary: summaryLines("subsector", { spacer_id: subsector.id }),
			children: { heading: "Systems", view: CHILD_VIEWS.systems },
			...(locationNotes.length > 0 ? { locationNotes } : {}),
		});
	});

	// Systems, in subsector then location order
	const located = input.subsectors.flatMap((subsector) =>
		subsector.locations.flatMap((location) => {
			if (!location.system) return [];
			const local = { subsector: subsector.id, x: location.x, y: location.y };
			return [{ subsector, location, system: location.system, local, hex: sectorHexNumber(local) }];
		}),
	);
	// System folders sit in their subsector's folder: names are claimed per subsector.
	const systemNames: { basename: string; alias?: string }[] = new Array(located.length);
	for (const subsector of input.subsectors) {
		const indexes = located.flatMap((s, i) => (s.subsector.id === subsector.id ? [i] : []));
		const names = assignNames(
			indexes.map((i) => ({ wanted: located[i]?.system.name, placeholder: systemPlaceholder(sector, located[i]?.hex ?? "") })),
			"system",
			warnings,
		);
		indexes.forEach((i, k) => (systemNames[i] = names[k] as { basename: string; alias?: string }));
	}

	// Orbit notes sit in their system's folder, beside the system note.
	const orbitClaims: Claim[] = [];
	const orbitItems: { systemIndex: number; orbitIndex: number }[] = [];
	const orbitNames: { basename: string; alias?: string }[] = [];
	located.forEach(({ system }, systemIndex) => {
		const systemName = (systemNames[systemIndex] as { basename: string }).basename;
		const claims = system.orbits.map((orbit) => ({ wanted: orbit.customName, placeholder: orbitPlaceholder(systemName, orbit.number) }));
		orbitClaims.push(...claims);
		orbitNames.push(...assignNames(claims, "orbit", warnings, [systemName]));
		system.orbits.forEach((_, orbitIndex) => orbitItems.push({ systemIndex, orbitIndex }));
	});

	const systemPaths: string[] = [];
	located.forEach(({ subsector, location, system, local, hex }, index) => {
		const { basename, alias } = systemNames[index] as { basename: string; alias?: string };
		const subsectorPath = subsectorPaths.get(subsector.id) as string;
		const path = folderNotePath(folderOf(subsectorPath), basename);
		systemPaths.push(path);
		notes.push(
			buildSystemNote({
				path,
				basename,
				alias,
				placeholder: systemPlaceholder(sector, hex),
				sectorLink,
				subsectorPath,
				origin: input.origin,
				local,
				system,
				mapPath: map("system", hex),
				notes: location.notes,
			}),
		);
	});

	orbitItems.forEach(({ systemIndex, orbitIndex }, index) => {
		const { system, hex } = located[systemIndex] as (typeof located)[number];
		const orbit = system.orbits[orbitIndex] as (typeof system.orbits)[number];
		const { basename, alias } = orbitNames[index] as { basename: string; alias?: string };
		notes.push(
			buildOrbitNote({
				path: notePath(folderOf(systemPaths[systemIndex] as string), basename),
				basename,
				alias,
				placeholder: orbitClaims[index]?.placeholder as string,
				sectorLink,
				systemPath: systemPaths[systemIndex] as string,
				origin: input.origin,
				hex,
				orbit,
				seed: input.seed,
			}),
		);
	});

	// Parents before children, so each folder can be created in turn.
	const folderList = [folders.root, folders.maps, folders.bases, ...[...subsectorPaths.values(), ...systemPaths].map(folderOf)];
	return {
		sector,
		seed: input.seed,
		folders: [...new Set(folderList)],
		notes,
		basePath: joinPath(folders.bases, `${sector}.base`),
		mapPaths,
		warnings,
	};
}

