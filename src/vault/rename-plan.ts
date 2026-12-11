// What to rename for the Rename and Rename sector commands, and for orbits
// following a system the user renamed. Pure: works on paths.
import { parseSpacerId } from "../model/ids";
import { orbitPlaceholder, sanitizeName, subsectorPlaceholder, systemPlaceholder } from "../model/naming";
import { joinPath } from "./layout";

export interface NoteInfo {
	path: string;
	basename: string;
	spacerType: string;
	spacerId: string;
	/** Orbits: path of their system's note. */
	systemPath?: string;
}

export interface FileRename {
	from: string;
	to: string;
	/** The name as typed, when sanitizing changed it; added to aliases. */
	alias?: string;
}

export type RenamePlan = { renames: FileRename[]; warnings: string[] } | { error: string };

const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const extensionOf = (path: string): string => path.slice(path.lastIndexOf("."));

/** Names in use per folder, ignoring case, updated as renames are planned. */
class Names {
	private readonly byFolder = new Map<string, Set<string>>();

	constructor(paths: readonly string[]) {
		for (const path of paths) this.folder(folderOf(path)).add(this.key(path));
	}

	private key(path: string): string {
		return path.slice(path.lastIndexOf("/") + 1).toLowerCase();
	}

	private folder(folder: string): Set<string> {
		let set = this.byFolder.get(folder);
		if (!set) this.byFolder.set(folder, (set = new Set()));
		return set;
	}

	isFree(from: string, to: string): boolean {
		return this.key(from) === this.key(to) || !this.folder(folderOf(to)).has(this.key(to));
	}

	move(from: string, to: string): void {
		this.folder(folderOf(from)).delete(this.key(from));
		this.folder(folderOf(to)).add(this.key(to));
	}
}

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
		default:
			return undefined;
	}
}

/**
 * Orbits still on a placeholder under one of the system's old names, moved to
 * its new one. Old names include the system's original placeholder, which
 * catches orbits left behind by an earlier rename.
 */
function orbitsFollowing(systemHex: string, oldSystemNames: readonly string[], newSystemName: string, notes: readonly NoteInfo[]): FileRename[] {
	const olds = oldSystemNames.filter((n) => n !== newSystemName);
	if (olds.length === 0) return [];
	const renames: FileRename[] = [];
	for (const note of notes) {
		if (note.spacerType !== "orbit") continue;
		const id = parseSpacerId(note.spacerId);
		if (id.type !== "orbit" || id.hex !== systemHex) continue;
		if (!olds.some((old) => note.basename === orbitPlaceholder(old, id.orbit))) continue;
		renames.push({ from: note.path, to: joinPath(folderOf(note.path), `${orbitPlaceholder(newSystemName, id.orbit)}.md`) });
	}
	return renames;
}

function checked(renames: FileRename[], allPaths: readonly string[], warnings: string[]): RenamePlan {
	const names = new Names(allPaths);
	const kept: FileRename[] = [];
	for (const [index, rename] of renames.entries()) {
		if (!names.isFree(rename.from, rename.to)) {
			if (index === 0) return { error: `${rename.to.slice(rename.to.lastIndexOf("/") + 1, -3)} is already used in ${folderOf(rename.to)}.` };
			warnings.push(`${rename.from.slice(rename.from.lastIndexOf("/") + 1, -3)} keeps its name: ${rename.to} is already used.`);
			continue;
		}
		names.move(rename.from, rename.to);
		kept.push(rename);
	}
	return { renames: kept, warnings };
}

/**
 * Renames one subsector, system or orbit. An empty name goes back to the
 * placeholder. A system's unnamed orbits follow its name.
 */
export function planItemRename(note: NoteInfo, wanted: string, notes: readonly NoteInfo[], sector: string): RenamePlan {
	const placeholder = placeholderOf(note, notes, sector);
	if (!placeholder) return { error: `${note.basename} isn't a subsector, system or orbit note.` };
	const typed = wanted.trim();
	const clean = sanitizeName(typed);
	if (typed && !clean) return { error: `"${typed}" has no characters usable in a note name.` };
	const basename = clean || placeholder;
	const renames: FileRename[] = [];
	if (basename !== note.basename) {
		renames.push({
			from: note.path,
			to: joinPath(folderOf(note.path), `${basename}.md`),
			...(clean && clean !== typed ? { alias: typed } : {}),
		});
	}
	if (note.spacerType === "system") {
		renames.push(...orbitsFollowing(note.spacerId, [note.basename, systemPlaceholder(sector, note.spacerId)], basename, notes));
	}
	if (renames.length === 0) return { renames: [], warnings: [] };
	return checked(renames, notes.map((n) => n.path), []);
}

/** After the user renamed a system note: its unnamed orbits follow. */
export function planOrbitsFollow(system: NoteInfo, oldBasename: string, notes: readonly NoteInfo[], sector: string): RenamePlan {
	const olds = [oldBasename, systemPlaceholder(sector, system.spacerId)];
	return checked(orbitsFollowing(system.spacerId, olds, system.basename, notes), notes.map((n) => n.path), []);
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
 * name, its map files and its .base file. File renames use paths after the
 * folder has moved.
 */
export function planSectorRename(input: SectorRenameInput): SectorRenamePlan {
	const { oldName, root, notes } = input;
	const newName = sanitizeName(input.newName);
	if (!newName) return { error: "The sector needs a name." };
	if (newName === oldName) return { error: `The sector is already called ${oldName}.` };
	if (newName.toLowerCase() === oldName.toLowerCase()) return { error: "Changing only the case of a sector's name isn't supported." };

	const parent = folderOf(root);
	const newRoot = joinPath(parent, newName);
	const moved = (path: string): string => (path === root || path.startsWith(`${root}/`) ? newRoot + path.slice(root.length) : path);
	const rename = (path: string, basename: string): FileRename => ({ from: moved(path), to: joinPath(folderOf(moved(path)), basename + extensionOf(path)) });

	const renames: FileRename[] = [];
	const sectorNote = notes.find((n) => n.spacerType === "sector");
	if (sectorNote) renames.push(rename(sectorNote.path, newName));

	const systemNames = new Map<string, { old: string; next: string }>();
	for (const note of notes) {
		if (note.spacerType === "subsector") {
			const id = note.spacerId;
			if (note.basename === subsectorPlaceholder(oldName, id)) renames.push(rename(note.path, subsectorPlaceholder(newName, id)));
		} else if (note.spacerType === "system") {
			const unnamed = note.basename === systemPlaceholder(oldName, note.spacerId);
			const next = unnamed ? systemPlaceholder(newName, note.spacerId) : note.basename;
			systemNames.set(note.spacerId, { old: note.basename, next });
			if (unnamed) renames.push(rename(note.path, next));
		}
	}
	for (const note of notes) {
		if (note.spacerType !== "orbit") continue;
		const id = parseSpacerId(note.spacerId);
		if (id.type !== "orbit") continue;
		const system = systemNames.get(id.hex);
		if (system && system.old !== system.next && note.basename === orbitPlaceholder(system.old, id.orbit)) {
			renames.push(rename(note.path, orbitPlaceholder(system.next, id.orbit)));
		}
	}
	for (const map of input.mapPaths) {
		const name = map.slice(map.lastIndexOf("/") + 1);
		if (name.startsWith(`${oldName} `) && name.endsWith(".svg")) renames.push(rename(map, newName + name.slice(oldName.length, -4)));
	}
	if (input.basePath) renames.push(rename(input.basePath, newName));

	const allPaths = [...notes.map((n) => moved(n.path)), ...input.mapPaths.map(moved), ...(input.basePath ? [moved(input.basePath)] : [])];
	const result = checked(renames, allPaths, []);
	if ("error" in result) return result;

	const mapsAfter = input.sharedMapsFolder ? input.sharedMapsFolder : joinPath(newRoot, "Maps");
	return {
		folder: { from: root, to: newRoot },
		renames: result.renames,
		prefixRewrites: [
			[`${root}/`, `${newRoot}/`],
			[`${mapsAfter}/${oldName} `, `${mapsAfter}/${newName} `],
		],
		warnings: result.warnings,
		newRoot,
	};
}
