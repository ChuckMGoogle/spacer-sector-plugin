// Turns a sector (rolled by the generator or restored from a JSON export)
// into the folders, notes and front matter to create. Pure: no Obsidian API,
// so it is tested without a vault. Writing the plan is the note writer's job.
import type { SpacerSettings } from "../settings";
import { formatHex, sectorHexNumber, subsectorHexLabel, toSectorHex, type LocalHex } from "../model/coordinates";
import type { Orbit, StarSystem, Subsector } from "../model/generator";
import { SECTOR_ID, orbitId, subsectorId, systemId } from "../model/ids";
import { mapFileName, noteName, orbitPlaceholder, sanitizeName, subsectorPlaceholder, systemPlaceholder } from "../model/naming";
import type { Origin, SpacerType } from "../model/types";
import { rollBodyScale } from "../model/worlds";
import { joinPath, noteLink, notePath, sectorFolders } from "./layout";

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
}

export interface SectorInput {
	/** Sector name as the user typed it. */
	name: string;
	seed: number;
	threshold: number | undefined;
	subsectors: Subsector[];
	origin: Extract<Origin, "generated" | "imported">;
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
function assignNames(claims: Claim[], what: string, warnings: string[]): { basename: string; alias?: string }[] {
	const registry = new NameRegistry();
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

function described(name: string, tags: readonly string[]): string {
	return tags.length > 0 ? `${name} (${tags.join(", ")})` : name;
}

function systemSummary(system: StarSystem): string[] {
	return [`**Star:** ${described(system.star.name, system.star.tags)}`, `**Event:** ${system.event.name}`];
}

function orbitSummary(orbit: Orbit): string[] {
	const lines = [`**Orbit ${orbit.number}:** ${described(orbit.name, orbit.tags)}`];
	if (orbit.planet) {
		lines.push(
			`**World type:** ${orbit.planet.name}. ${orbit.planet.description}`,
			`**Civilization:** ${described(orbit.planet.civilization.name, orbit.planet.civilization.tags)}`,
			`**Feature:** ${described(orbit.planet.feature.name, orbit.planet.feature.tags)}`,
		);
	}
	return lines;
}

function subsectorSummary(id: string): string[] {
	const first = toSectorHex({ subsector: id, x: 1, y: 1 });
	const last = toSectorHex({ subsector: id, x: 8, y: 10 });
	return [`**Subsector ${id}:** sector hexes ${formatHex(first.x, first.y)}–${formatHex(last.x, last.y)}`];
}

function sectorSummary(threshold: number | undefined): string[] {
	const lines = ["**Subsectors:** A–P, in a 4×4 grid with A–D on the top row"];
	if (threshold !== undefined) lines.push(`**Systems:** a hex holds a system on a d6 roll of ${threshold}${threshold < 6 ? "+" : ""}`);
	return lines;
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
		summary: systemSummary(system),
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
		summary: orbitSummary(orbit),
		...(notesText ? { notes: notesText } : {}),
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
	notes.push({
		path: sectorPath,
		basename: sector,
		placeholder: sector,
		spacerType: "sector",
		spacerId: SECTOR_ID,
		frontmatter: withAliases(sectorFrontmatter, sector !== input.name.trim() ? input.name.trim() : undefined),
		mapPath: map("sector"),
		summary: sectorSummary(input.threshold),
		children: { heading: "Subsectors", view: CHILD_VIEWS.subsectors },
	});

	// Subsector notes
	const subsectorNames = assignNames(
		input.subsectors.map((s) => ({ wanted: s.name, placeholder: subsectorPlaceholder(sector, s.id) })),
		"subsector",
		warnings,
	);
	const subsectorPaths = new Map<string, string>();
	input.subsectors.forEach((subsector, index) => {
		const { basename, alias } = subsectorNames[index] as { basename: string; alias?: string };
		const path = notePath(folders.subsectors, basename);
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
			summary: subsectorSummary(subsector.id),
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
	const systemNames = assignNames(
		located.map((s) => ({ wanted: s.system.name, placeholder: systemPlaceholder(sector, s.hex) })),
		"system",
		warnings,
	);

	const orbitClaims: Claim[] = [];
	const orbitItems: { systemIndex: number; orbitIndex: number }[] = [];
	located.forEach(({ system }, systemIndex) => {
		const systemName = (systemNames[systemIndex] as { basename: string }).basename;
		system.orbits.forEach((orbit, orbitIndex) => {
			orbitClaims.push({ wanted: orbit.customName, placeholder: orbitPlaceholder(systemName, orbit.number) });
			orbitItems.push({ systemIndex, orbitIndex });
		});
	});
	const orbitNames = assignNames(orbitClaims, "orbit", warnings);

	const systemPaths: string[] = [];
	located.forEach(({ subsector, location, system, local, hex }, index) => {
		const { basename, alias } = systemNames[index] as { basename: string; alias?: string };
		const path = notePath(folders.systems, basename);
		systemPaths.push(path);
		const subsectorPath = subsectorPaths.get(subsector.id) as string;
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
				path: notePath(folders.orbits, basename),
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

	const folderList = [folders.root, folders.subsectors, folders.systems, folders.orbits, folders.maps, folders.bases];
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

