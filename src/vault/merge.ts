// Importing into a sector that already exists: fill gaps only. Names from
// the file are applied where the vault still has a placeholder, and notes
// where "## Notes" is empty. Everything else that differs is reported and
// left alone. If the file's systems don't sit where the vault's generated or
// imported systems do, it is a different sector and the import is refused.
// Pure: the vault is read and written elsewhere.
import { sectorHexNumber, subsectorHexLabel } from "../model/coordinates";
import type { StarSystem, Subsector } from "../model/generator";
import { orbitId } from "../model/ids";
import { orbitPlaceholder, sanitizeName, subsectorPlaceholder, systemPlaceholder } from "../model/naming";
import { FolderNames, inOwnFolder, joinPath, renameNote, type PathRename } from "./layout";
import { locationNoteLine } from "./sections";

export interface ExistingNote {
	path: string;
	basename: string;
	spacerType: string;
	spacerId: string;
	frontmatter: Record<string, unknown>;
	/** Text of the "## Notes" section; null when the heading is missing. */
	notes: string | null;
	/** Subsector notes: location notes by hex; null when the section is missing. */
	locationNotes?: Map<string, string> | null;
}

export interface Rename {
	spacerId: string;
	fromPath: string;
	toPath: string;
	fromBasename: string;
	toBasename: string;
	/** The name as given, when sanitizing changed it; added to aliases. */
	alias?: string;
	/** For a subsector or system: its folder's rename, done before the note's. */
	folder?: PathRename;
}

export interface NotesFill {
	/** Path after renames. */
	path: string;
	text: string;
}

export interface LocationNotesAdd {
	/** Path after renames. */
	path: string;
	lines: string[];
	sectionExists: boolean;
}

export interface MergePlan {
	renames: Rename[];
	notesFills: NotesFill[];
	locationAdds: LocationNotesAdd[];
	/** What will change, for the report. */
	applied: string[];
	/** What differs and is left alone, for the report. */
	differences: string[];
}

export class DifferentSectorError extends Error {}

export interface MergeInput {
	/** The existing sector's name, as its note is named. */
	sector: string;
	subsectors: Subsector[];
	threshold: number | undefined;
}

const fromRolls = (fm: Record<string, unknown>): boolean => fm.origin === "generated" || fm.origin === "imported";

function folderOf(path: string): string {
	return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}

function short(text: string): string {
	const flat = text.replace(/\s+/g, " ").trim();
	return flat.length > 60 ? `${flat.slice(0, 57)}…` : flat;
}

/** Names in use: every note in its folder, and every folder note's folder in the folder above. */
function namesOf(notes: ExistingNote[]): FolderNames {
	const names = new FolderNames();
	for (const note of notes) {
		names.add(folderOf(note.path), note.basename);
		if (inOwnFolder(note.path, note.spacerType)) names.add(folderOf(folderOf(note.path)), folderOf(note.path).slice(folderOf(note.path).lastIndexOf("/") + 1));
	}
	return names;
}

export function planMerge(input: MergeInput, existing: ExistingNote[]): MergePlan {
	const { sector } = input;
	const byId = new Map(existing.map((n) => [n.spacerId, n]));
	const names = namesOf(existing);
	const plan: MergePlan = { renames: [], notesFills: [], locationAdds: [], applied: [], differences: [] };
	const finalPath = new Map(existing.map((n) => [n.spacerId, n.path]));
	// Folders renamed so far, from their path now to their final path.
	const folderMoves: [string, string][] = [];
	const finalOf = (path: string): string => {
		let best: [string, string] | undefined;
		for (const move of folderMoves) if ((path === move[0] || path.startsWith(`${move[0]}/`)) && (!best || move[0].length > best[0].length)) best = move;
		return best ? best[1] + path.slice(best[0].length) : path;
	};
	const finalName = new Map(existing.map((n) => [n.spacerId, n.basename]));

	// Same sector? Compare where the systems are.
	const located = input.subsectors.flatMap((subsector) =>
		subsector.locations.flatMap((location) => {
			if (!location.system) return [];
			const local = { subsector: subsector.id, x: location.x, y: location.y };
			return [{ subsector, location, system: location.system, local, hex: sectorHexNumber(local) }];
		}),
	);
	const fileHexes = new Set(located.map((s) => s.hex));
	const vaultHexes = new Set(existing.filter((n) => n.spacerType === "system" && fromRolls(n.frontmatter)).map((n) => n.spacerId));
	const onlyInFile = [...fileHexes].filter((h) => !vaultHexes.has(h));
	const onlyInVault = [...vaultHexes].filter((h) => !fileHexes.has(h));
	if (onlyInFile.length > 0 || onlyInVault.length > 0) {
		throw new DifferentSectorError(
			`This file doesn't match sector ${sector}: ${onlyInFile.length} of its systems aren't in the sector, and ${onlyInVault.length} of the sector's generated or imported systems aren't in the file.`,
		);
	}

	const sectorNote = byId.get("S");
	const vaultThreshold = sectorNote?.frontmatter.threshold;
	if (input.threshold !== undefined && vaultThreshold !== undefined && vaultThreshold !== input.threshold) {
		plan.differences.push(`Sector threshold: the vault has ${String(vaultThreshold)}, the file has ${input.threshold}.`);
	}

	const rename = (note: ExistingNote, toBasename: string, alias: string | undefined, what: string): boolean => {
		// A subsector's or system's name is also its folder's, checked in the folder above.
		const own = inOwnFolder(note.path, note.spacerType);
		const where = own ? folderOf(note.path) : note.path;
		const folder = folderOf(where);
		const current = where.slice(where.lastIndexOf("/") + 1).replace(/\.md$/, "");
		if (current.toLowerCase() !== toBasename.toLowerCase() && names.has(folder, toBasename)) {
			plan.differences.push(`${what}: the name "${toBasename}" is already used in ${folder}, so ${note.basename} keeps its name.`);
			return false;
		}
		names.remove(folder, current);
		names.add(folder, toBasename);
		const steps = renameNote(note.path, note.spacerType, toBasename, finalOf(folder));
		const folderStep = own ? steps.find((r) => r.from === where) : undefined;
		if (folderStep) folderMoves.push([folderStep.from, folderStep.to]);
		const toPath = steps[steps.length - 1]?.to ?? joinPath(finalOf(folder), `${toBasename}.md`);
		plan.renames.push({
			spacerId: note.spacerId,
			fromPath: note.path,
			toPath,
			fromBasename: note.basename,
			toBasename,
			...(alias ? { alias } : {}),
			...(folderStep ? { folder: folderStep } : {}),
		});
		finalPath.set(note.spacerId, toPath);
		finalName.set(note.spacerId, toBasename);
		plan.applied.push(`Renamed ${note.basename} to ${toBasename}.`);
		return true;
	};

	/** Applies a name from the file to an item still on its placeholder; reports a different name otherwise. */
	const applyName = (note: ExistingNote, wanted: string | undefined, placeholder: string, what: string): boolean => {
		const original = wanted?.trim() ?? "";
		const name = sanitizeName(original);
		if (!name) return false;
		if (note.basename !== placeholder) {
			if (note.basename.toLowerCase() !== name.toLowerCase()) {
				plan.differences.push(`${what}: the vault calls it ${note.basename}, the file calls it "${original}".`);
			}
			return false;
		}
		if (name === placeholder) return false;
		return rename(note, name, name !== original ? original : undefined, what);
	};

	const applyNotes = (note: ExistingNote, text: string | undefined, what: string): void => {
		const wanted = text?.trim();
		if (!wanted) return;
		if (note.notes === null) {
			plan.differences.push(`${what}: the file has notes, but ${note.basename} has no "## Notes" section.`);
		} else if (note.notes === "") {
			plan.notesFills.push({ path: note.path, text: wanted });
			plan.applied.push(`Added notes to ${finalName.get(note.spacerId) ?? note.basename}.`);
		} else if (note.notes !== wanted) {
			plan.differences.push(`${what}: ${note.basename} already has different notes. The file's notes: "${short(wanted)}"`);
		}
	};

	const compare = (note: ExistingNote, property: string, value: string | number | undefined, what: string): void => {
		if (value === undefined) return;
		const current = note.frontmatter[property];
		if (current !== value) {
			plan.differences.push(`${what}: ${property} is ${current === undefined ? "not set" : `"${String(current)}"`} in the vault, "${value}" in the file.`);
		}
	};

	// Subsectors, with notes on their empty hexes
	for (const subsector of input.subsectors) {
		const what = `Subsector ${subsector.id}`;
		const note = byId.get(subsector.id);
		if (!note) {
			plan.differences.push(`${what}: the sector has no note for it.`);
			continue;
		}
		applyName(note, subsector.name, subsectorPlaceholder(sector, subsector.id), what);

		const wanted = subsector.locations
			.filter((l) => !l.system && l.notes?.trim())
			.map((l) => ({ local: { subsector: subsector.id, x: l.x, y: l.y }, text: (l.notes as string).trim() }));
		if (wanted.length === 0) continue;
		const have = note.locationNotes ?? new Map<string, string>();
		const lines: string[] = [];
		for (const { local, text } of wanted) {
			const hex = sectorHexNumber(local);
			const current = have.get(hex);
			const flat = text.replace(/\s*\n\s*/g, " ");
			if (current === undefined) lines.push(locationNoteLine(hex, subsectorHexLabel(local), text));
			else if (current !== flat) plan.differences.push(`Hex ${hex}: the subsector note already has a different location note. The file's: "${short(text)}"`);
		}
		if (lines.length > 0) {
			plan.locationAdds.push({ path: note.path, lines, sectionExists: note.locationNotes !== null && note.locationNotes !== undefined });
			plan.applied.push(`Added ${lines.length} location note${lines.length > 1 ? "s" : ""} to ${finalName.get(note.spacerId) ?? note.basename}.`);
		}
	}

	// Systems, then their orbits
	const orbitsOf = (system: StarSystem) => system.orbits;
	for (const { location, system, hex } of located) {
		const note = byId.get(hex) as ExistingNote;
		const what = `System ${hex}`;
		const before = note.basename;
		applyName(note, system.name, systemPlaceholder(sector, hex), what);
		const after = finalName.get(hex) as string;
		compare(note, "star", system.star.name, what);
		compare(note, "event", system.event.name, what);
		applyNotes(note, location.notes, what);

		const fileOrbits = new Set<string>();
		for (const orbit of orbitsOf(system)) {
			const id = orbitId(hex, orbit.number);
			fileOrbits.add(id);
			const orbitWhat = `Orbit ${id}`;
			const orbitNote = byId.get(id);
			if (!orbitNote) {
				plan.differences.push(`${orbitWhat}: the sector has no note for it.`);
				continue;
			}
			const oldPlaceholder = orbitPlaceholder(before, orbit.number);
			const newPlaceholder = orbitPlaceholder(after, orbit.number);
			const named = applyName(orbitNote, orbit.customName, oldPlaceholder, orbitWhat);
			if (!named && orbitNote.basename === oldPlaceholder && newPlaceholder !== oldPlaceholder) {
				rename(orbitNote, newPlaceholder, undefined, orbitWhat);
			}
			compare(orbitNote, "kind", orbit.kind, orbitWhat);
			if (orbit.planet) {
				compare(orbitNote, "world_type", orbit.planet.name, orbitWhat);
				compare(orbitNote, "civilization", orbit.planet.civilization.name, orbitWhat);
				compare(orbitNote, "feature", orbit.planet.feature.name, orbitWhat);
			}
			applyNotes(orbitNote, orbit.notes, orbitWhat);
		}

		for (const extra of existing) {
			if (extra.spacerType === "orbit" && extra.spacerId.startsWith(`${hex}-`) && fromRolls(extra.frontmatter) && !fileOrbits.has(extra.spacerId)) {
				plan.differences.push(`Orbit ${extra.spacerId}: in the vault but not in the file.`);
			}
		}

		// Orbits added in play still follow their system's name.
		if (after !== before) {
			for (const extra of existing) {
				if (extra.spacerType !== "orbit" || !extra.spacerId.startsWith(`${hex}-`) || fileOrbits.has(extra.spacerId)) continue;
				const n = Number(extra.spacerId.split("-")[1]);
				if (extra.basename === orbitPlaceholder(before, n)) rename(extra, orbitPlaceholder(after, n), undefined, `Orbit ${extra.spacerId}`);
			}
		}
	}

	// Fills and additions were recorded with paths from before the renames:
	// a renamed note's new path, or its path in a renamed folder.
	const renamedTo = new Map(plan.renames.map((r) => [r.fromPath, r.toPath]));
	const pathAfter = (path: string): string => renamedTo.get(path) ?? finalOf(path);
	for (const fill of plan.notesFills) fill.path = pathAfter(fill.path);
	for (const add of plan.locationAdds) add.path = pathAfter(add.path);
	return plan;
}
