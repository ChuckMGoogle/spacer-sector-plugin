// What to rename for the Rename and Rename sector commands, and to keep folder
// notes and their folders in step after the user renames one of them. Pure:
// works on paths.
//
// Renames are listed parents first. Each gives the path now and the path once
// everything is done, so a folder can be renamed and then a note inside it.
import { parseSpacerId, planetIdOf } from "../model/ids";
import { moonPlaceholder, orbitPlaceholder, sanitizeName, stationPlaceholder, subsectorPlaceholder, systemPlaceholder } from "../model/naming";
import { FolderNames, RESERVED_IN_SECTOR, folderOf, inOwnFolder, isFolderNote, joinPath, nameOf, renameNote, type PathRename } from "./layout";

export interface NoteInfo {
	path: string;
	basename: string;
	spacerType: string;
	spacerId: string;
	/** Orbits: path of their system's note. */
	systemPath?: string;
	/** Moons and stations: path of their planet's note. */
	planetPath?: string;
}

export type FileRename = PathRename;

export type RenamePlan = { renames: FileRename[]; warnings: string[] } | { error: string };

const stem = (path: string): string => nameOf(path).replace(/\.md$/, "");

/** Names in use: every note in its folder, and every folder note's folder in the folder above. */
function namesOf(notes: readonly NoteInfo[], root?: string): FolderNames {
	const names = new FolderNames();
	for (const note of notes) {
		names.add(folderOf(note.path), note.basename);
		if (inOwnFolder(note.path, note.spacerType)) names.add(folderOf(folderOf(note.path)), nameOf(folderOf(note.path)));
	}
	if (root !== undefined) for (const reserved of RESERVED_IN_SECTOR) names.add(root, reserved);
	return names;
}

/** The sector folder: where subsector folders sit. */
const sectorRoot = (notes: readonly NoteInfo[]): string | undefined => {
	const sector = notes.find((n) => n.spacerType === "sector");
	return sector ? folderOf(sector.path) : undefined;
};

/** The placeholder an item would have now. */
export function placeholderOf(note: NoteInfo, notes: readonly NoteInfo[], sector: string): string | undefined {
	const id = parseSpacerId(note.spacerId);
	switch (id.type) {
		case "subsector":
			return subsectorPlaceholder(sector, id.subsector);
		case "system":
			return systemPlaceholder(sector, id.hex);
		case "orbit": {
			const system = notes.find((n) => n.path === note.systemPath) ?? notes.find((n) => n.spacerType === "system" && n.spacerId === id.hex);
			return system ? orbitPlaceholder(system.basename, id.orbit) : undefined;
		}
		case "moon":
		case "station": {
			const planetId = planetIdOf(note.spacerId);
			const planet = notes.find((n) => n.path === note.planetPath) ?? notes.find((n) => n.spacerType === "orbit" && n.spacerId === planetId);
			if (!planet) return undefined;
			return id.type === "moon" ? moonPlaceholder(planet.basename, id.moon) : stationPlaceholder(planet.basename, id.type === "station" ? id.station : 0);
		}
		default:
			return undefined;
	}
}

/** Is `name` free where `path` would take it, apart from `path` itself? Renames keep an item in its parent folder. */
function isFree(names: FolderNames, path: string, name: string): boolean {
	return stem(path).toLowerCase() === name.toLowerCase() || !names.has(folderOf(path), name);
}

/** A child's number and its placeholder under a parent's name, if `note` is a child of `parent`. */
function childOf(parent: NoteInfo, note: NoteInfo): { placeholder: (parentName: string) => string } | undefined {
	let id;
	try {
		id = parseSpacerId(note.spacerId);
	} catch {
		return undefined;
	}
	if (note.spacerType !== id.type) return undefined;
	if (parent.spacerType === "system" && id.type === "orbit" && id.hex === parent.spacerId) return { placeholder: (name) => orbitPlaceholder(name, id.orbit) };
	if (parent.spacerType !== "orbit" || `${id.type === "moon" || id.type === "station" ? planetIdOf(note.spacerId) : ""}` !== parent.spacerId) return undefined;
	if (id.type === "moon") return { placeholder: (name) => moonPlaceholder(name, id.moon) };
	if (id.type === "station") return { placeholder: (name) => stationPlaceholder(name, id.station) };
	return undefined;
}

/** The parent names a child's placeholder may still be under: the parent's own, and its original placeholder. */
function oldNamesOf(parent: NoteInfo, previous: string, notes: readonly NoteInfo[], sector: string): string[] {
	const names = [previous];
	if (parent.spacerType === "system") names.push(systemPlaceholder(sector, parent.spacerId));
	const placeholder = parent.spacerType === "orbit" ? placeholderOf(parent, notes, sector) : undefined;
	if (placeholder) names.push(placeholder);
	return names;
}

/**
 * Children still on a placeholder under one of their parent's old names,
 * renamed to follow its new one: a system's orbits, a planet's moons and
 * stations. An orbit that follows takes its own moons and stations along.
 * Old names include the parent's original placeholder, which catches
 * children left behind by an earlier rename. `folderTo` is where the
 * parent's folder ends up, when it moves; otherwise children stay put.
 */
function childrenFollowing(parent: NoteInfo, oldNames: readonly string[], newName: string, notes: readonly NoteInfo[], folderTo: string | undefined, names: FolderNames, warnings: string[]): FileRename[] {
	const olds = oldNames.filter((n) => n !== newName);
	if (olds.length === 0) return [];
	const renames: FileRename[] = [];
	for (const note of notes) {
		const child = childOf(parent, note);
		if (!child || !olds.some((old) => note.basename === child.placeholder(old))) continue;
		const next = child.placeholder(newName);
		const own = inOwnFolder(note.path, note.spacerType);
		const where = own ? folderOf(note.path) : note.path;
		if (!isFree(names, where, next)) {
			warnings.push(`${note.basename} keeps its name: ${next} is already used.`);
			continue;
		}
		names.remove(folderOf(where), stem(where));
		names.add(folderOf(where), next);
		const parentTo = folderTo ?? folderOf(where);
		renames.push(...renameNote(note.path, note.spacerType, next, parentTo));
		// A planet with moons or stations takes them along.
		if (own) renames.push(...childrenFollowing(note, [note.basename], next, notes, joinPath(parentTo, next), names, warnings));
	}
	return renames;
}

/** Whether a note's children follow its name. */
const hasChildren = (type: string): boolean => type === "system" || type === "orbit";

/**
 * Renames one subsector, system, orbit, moon or station: for a folder note,
 * its folder and its note. An empty name goes back to the placeholder. A
 * system's unnamed orbits follow its name, and a planet's unnamed moons and
 * stations follow theirs.
 */
export function planItemRename(note: NoteInfo, wanted: string, notes: readonly NoteInfo[], sector: string): RenamePlan {
	const placeholder = placeholderOf(note, notes, sector);
	if (!placeholder) return { error: `${note.basename} isn't a subsector, system, orbit, moon or station note.` };
	const typed = wanted.trim();
	const clean = sanitizeName(typed);
	if (typed && !clean) return { error: `"${typed}" has no characters usable in a note name.` };
	const basename = clean || placeholder;
	const names = namesOf(notes, sectorRoot(notes));
	const warnings: string[] = [];

	const renames: FileRename[] = [];
	if (basename !== note.basename) {
		// A folder note's name is its folder's name, checked in the folder above.
		const where = inOwnFolder(note.path, note.spacerType) ? folderOf(note.path) : note.path;
		if (!isFree(names, where, basename)) return { error: `${basename} is already used in ${folderOf(where)}.` };
		renames.push(...renameNote(note.path, note.spacerType, basename, undefined, clean && clean !== typed ? typed : undefined));
	}
	if (hasChildren(note.spacerType)) {
		const folderTo = inOwnFolder(note.path, note.spacerType) ? joinPath(folderOf(folderOf(note.path)), basename) : undefined;
		renames.push(...childrenFollowing(note, oldNamesOf(note, note.basename, notes, sector), basename, notes, folderTo, names, warnings));
	}
	return { renames, warnings };
}

/**
 * After the user renamed a subsector, system or planet note in Obsidian: its
 * folder takes the note's new name, and its unnamed children follow.
 */
export function planFolderFollows(note: NoteInfo, oldBasename: string, notes: readonly NoteInfo[], sector: string): RenamePlan {
	const names = namesOf(notes, sectorRoot(notes));
	const warnings: string[] = [];
	const renames: FileRename[] = [];
	const folder = folderOf(note.path);
	let folderTo: string | undefined;
	if (isFolderNote(note.spacerType) && nameOf(folder).toLowerCase() === oldBasename.toLowerCase() && nameOf(folder) !== note.basename) {
		if (!isFree(names, folder, note.basename)) return { error: `The folder ${folder} can't take the name ${note.basename}: it is already used.` };
		folderTo = joinPath(folderOf(folder), note.basename);
		renames.push({ from: folder, to: folderTo });
	}
	if (hasChildren(note.spacerType)) {
		renames.push(...childrenFollowing(note, oldNamesOf(note, oldBasename, notes, sector), note.basename, notes, folderTo, names, warnings));
	}
	return { renames, warnings };
}

/**
 * After the user renamed a subsector's, system's or planet's folder in
 * Obsidian: the note inside takes the folder's name, and its unnamed
 * children follow. `notes` have their paths after the folder's rename.
 */
export function planNoteFollows(folder: string, oldFolderName: string, notes: readonly NoteInfo[], sector: string): RenamePlan {
	const note = notes.find((n) => isFolderNote(n.spacerType) && folderOf(n.path) === folder && n.basename === oldFolderName);
	if (!note) return { renames: [], warnings: [] };
	const newName = nameOf(folder);
	const names = namesOf(notes, sectorRoot(notes));
	if (!isFree(names, note.path, newName)) return { error: `${note.basename} can't take the name ${newName}: it is already used in ${folder}.` };
	const warnings: string[] = [];
	const renames: FileRename[] = [{ from: note.path, to: joinPath(folder, `${newName}.md`) }];
	if (hasChildren(note.spacerType)) {
		renames.push(...childrenFollowing(note, oldNamesOf(note, oldFolderName, notes, sector), newName, notes, folder, names, warnings));
	}
	return { renames, warnings };
}

export interface SectorRenameInput {
	oldName: string;
	newName: string;
	/** The sector's folder, e.g. Sectors/Alpha. */
	root: string;
	notes: readonly NoteInfo[];
	/** Map files (.svg) in the maps folder. */
	mapPaths: readonly string[];
	/** Maps folder, if shared; empty when maps are inside the sector. */
	sharedMapsFolder: string;
	/** The sector's .base file, if it exists. */
	basePath?: string;
}

export type SectorRenamePlan =
	| { folder: FileRename; renames: FileRename[]; prefixRewrites: [string, string][]; warnings: string[]; newRoot: string }
	| { error: string };

/**
 * Renames a sector: its folder, its note, every placeholder that contains its
 * name (subsector and system folders included), its map files and its .base
 * file. The sector folder's own rename comes first, in `folder`.
 */
export function planSectorRename(input: SectorRenameInput): SectorRenamePlan {
	const { oldName, root, notes } = input;
	const newName = sanitizeName(input.newName);
	if (!newName) return { error: "The sector needs a name." };
	if (newName === oldName) return { error: `The sector is already called ${oldName}.` };
	if (newName.toLowerCase() === oldName.toLowerCase()) return { error: "Changing only the case of a sector's name isn't supported." };

	const newRoot = joinPath(folderOf(root), newName);
	// Where each folder ends up: the sector folder, then any renamed folder inside it.
	const folderMoves: [string, string][] = [[root, newRoot]];
	const finalOf = (path: string): string => {
		let best: [string, string] | undefined;
		for (const move of folderMoves) if ((path === move[0] || path.startsWith(`${move[0]}/`)) && (!best || move[0].length > best[0].length)) best = move;
		return best ? best[1] + path.slice(best[0].length) : path;
	};
	const names = namesOf(notes, root);
	const warnings: string[] = [];
	const renames: FileRename[] = [];

	/** Renames a note (and a folder note's folder) to `basename`, if the name is free. */
	const renameTo = (note: NoteInfo, basename: string): boolean => {
		const own = inOwnFolder(note.path, note.spacerType);
		const where = own ? folderOf(note.path) : note.path;
		if (!isFree(names, where, basename)) {
			warnings.push(`${note.basename} keeps its name: ${basename} is already used.`);
			return false;
		}
		const parentTo = finalOf(folderOf(where));
		for (const r of renameNote(note.path, note.spacerType, basename, own ? parentTo : finalOf(folderOf(note.path)))) {
			if (own && r.from === folderOf(note.path)) folderMoves.push([r.from, r.to]);
			renames.push(r);
		}
		return true;
	};

	const sectorNote = notes.find((n) => n.spacerType === "sector");
	if (sectorNote) renames.push({ from: sectorNote.path, to: joinPath(newRoot, `${newName}.md`) });

	// Parents first: subsectors, then systems, then orbits.
	for (const note of notes) {
		if (note.spacerType === "subsector" && note.basename === subsectorPlaceholder(oldName, note.spacerId)) renameTo(note, subsectorPlaceholder(newName, note.spacerId));
	}
	const systemNames = new Map<string, { old: string; next: string }>();
	for (const note of notes) {
		if (note.spacerType !== "system") continue;
		const unnamed = note.basename === systemPlaceholder(oldName, note.spacerId);
		const renamed = unnamed && renameTo(note, systemPlaceholder(newName, note.spacerId));
		systemNames.set(note.spacerId, { old: note.basename, next: renamed ? systemPlaceholder(newName, note.spacerId) : note.basename });
	}
	const planetNames = new Map<string, { old: string; next: string }>();
	for (const note of notes) {
		if (note.spacerType !== "orbit") continue;
		const id = parseSpacerId(note.spacerId);
		if (id.type !== "orbit") continue;
		const system = systemNames.get(id.hex);
		const follows = system && system.old !== system.next && note.basename === orbitPlaceholder(system.old, id.orbit);
		const renamed = follows && renameTo(note, orbitPlaceholder(system.next, id.orbit));
		planetNames.set(note.spacerId, { old: note.basename, next: renamed ? orbitPlaceholder(system.next, id.orbit) : note.basename });
	}
	for (const note of notes) {
		if (note.spacerType !== "moon" && note.spacerType !== "station") continue;
		const id = parseSpacerId(note.spacerId);
		const planet = planetNames.get(planetIdOf(note.spacerId) ?? "");
		if (!planet || planet.old === planet.next) continue;
		const placeholder = (name: string) => (id.type === "moon" ? moonPlaceholder(name, id.moon) : id.type === "station" ? stationPlaceholder(name, id.station) : "");
		if (note.basename === placeholder(planet.old)) renameTo(note, placeholder(planet.next));
	}
	for (const map of input.mapPaths) {
		const name = nameOf(map);
		if (name.startsWith(`${oldName} `) && name.endsWith(".svg")) renames.push({ from: map, to: joinPath(finalOf(folderOf(map)), newName + name.slice(oldName.length)) });
	}
	if (input.basePath) renames.push({ from: input.basePath, to: joinPath(finalOf(folderOf(input.basePath)), `${newName}.base`) });

	const mapsAfter = input.sharedMapsFolder ? input.sharedMapsFolder : joinPath(newRoot, "Maps");
	return {
		folder: { from: root, to: newRoot },
		renames,
		prefixRewrites: [
			[`${root}/`, `${newRoot}/`],
			[`${mapsAfter}/${oldName} `, `${mapsAfter}/${newName} `],
		],
		warnings,
		newRoot,
	};
}
