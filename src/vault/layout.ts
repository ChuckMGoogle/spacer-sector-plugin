// Where each kind of file lives. The layout follows the sector's hierarchy,
// so a note's path, and Obsidian's breadcrumbs, say where it belongs:
//
//   <Sectors>/<Sector>/<Sector>.md
//   <Sectors>/<Sector>/<Subsector>/<Subsector>.md
//   <Sectors>/<Sector>/<Subsector>/<System>/<System>.md
//   <Sectors>/<Sector>/<Subsector>/<System>/<Orbit>.md
//   <Sectors>/<Sector>/<Subsector>/<System>/<Planet>/<Planet>.md   with moons or stations
//   <Sectors>/<Sector>/<Subsector>/<System>/<Planet>/<Moon>.md
//   <Sectors>/<Sector>/Maps/
//
// Subsector and system notes are folder notes: each sits in a folder of the
// same name, which holds the notes below it. An orbit becomes one when it
// gets its first moon or station. Renaming a folder note renames both. See
// §4 of the plan.
import type { SpacerSettings } from "../settings";

export interface SectorFolders {
	root: string;
	maps: string;
	bases: string;
}

/** Note types that are, or can become, folder notes. */
export const FOLDER_NOTE_TYPES: readonly string[] = ["subsector", "system", "orbit"];
export const isFolderNote = (spacerType: string): boolean => FOLDER_NOTE_TYPES.includes(spacerType);

/** Names a subsector can't take, because the sector folder already uses them. */
export const RESERVED_IN_SECTOR = ["Maps"];

/** Joins vault path segments, dropping empty ones and stray slashes. */
export function joinPath(...parts: string[]): string {
	return parts
		.flatMap((p) => p.split("/"))
		.map((p) => p.trim())
		.filter((p) => p.length > 0)
		.join("/");
}

export const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
export const nameOf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

export function sectorFolders(sector: string, settings: SpacerSettings): SectorFolders {
	const root = joinPath(settings.sectorsFolder, sector);
	return {
		root,
		maps: settings.mapsFolder.trim() ? joinPath(settings.mapsFolder) : joinPath(root, "Maps"),
		bases: settings.basesFolder.trim() ? joinPath(settings.basesFolder) : root,
	};
}

/** Path of a Markdown note. */
export function notePath(folder: string, basename: string): string {
	return joinPath(folder, `${basename}.md`);
}

/** Path of a folder note: a note inside a folder of the same name. */
export function folderNotePath(parent: string, basename: string): string {
	return joinPath(parent, basename, `${basename}.md`);
}

/** A link with a full vault path, shown with the note's name. */
export function noteLink(path: string): string {
	const target = path.replace(/\.md$/, "");
	const display = target.slice(target.lastIndexOf("/") + 1);
	return `[[${target}|${display}]]`;
}

export interface PathRename {
	/** The path now, before any rename. */
	from: string;
	/** The path once every rename is done. */
	to: string;
	/** The name as typed, when sanitizing changed it; added to aliases. */
	alias?: string;
}

/**
 * Renames a note: just the note, or for a folder note its folder and then the
 * note inside it. `toParent` is where the note's folder ends up, when an
 * enclosing folder is renamed too.
 */
/**
 * Is this note a folder note where it is: a subsector or system note inside a
 * folder of its own name? Sectors made before the nested layout keep these
 * notes in shared type folders, where only the note itself may be renamed.
 */
export function inOwnFolder(path: string, spacerType: string): boolean {
	return isFolderNote(spacerType) && nameOf(folderOf(path)).toLowerCase() === nameOf(path).replace(/\.md$/, "").toLowerCase();
}

export function renameNote(path: string, spacerType: string, basename: string, toParent?: string, alias?: string): PathRename[] {
	const folder = folderOf(path);
	if (!inOwnFolder(path, spacerType)) {
		return [{ from: path, to: joinPath(toParent ?? folder, `${basename}.md`), ...(alias ? { alias } : {}) }];
	}
	const parent = toParent ?? folderOf(folder);
	const newFolder = joinPath(parent, basename);
	const renames: PathRename[] = [];
	if (newFolder !== folder) renames.push({ from: folder, to: newFolder });
	if (nameOf(path) !== `${basename}.md` || newFolder !== folder) renames.push({ from: path, to: joinPath(newFolder, `${basename}.md`), ...(alias ? { alias } : {}) });
	return renames;
}

/**
 * Names in use, per folder, compared ignoring case. A folder note's name is
 * in use both in its folder and, as the folder's name, in the folder above.
 */
export class FolderNames {
	private readonly byFolder = new Map<string, Set<string>>();

	/** From the paths of notes and folders. Notes' ".md" is ignored. */
	constructor(paths: Iterable<string> = []) {
		for (const path of paths) this.add(folderOf(path), nameOf(path).replace(/\.md$/, ""));
	}

	private set(folder: string): Set<string> {
		let names = this.byFolder.get(folder);
		if (!names) this.byFolder.set(folder, (names = new Set()));
		return names;
	}

	has(folder: string, name: string): boolean {
		return this.set(folder).has(name.toLowerCase());
	}

	add(folder: string, name: string): void {
		this.set(folder).add(name.toLowerCase());
	}

	remove(folder: string, name: string): void {
		this.set(folder).delete(name.toLowerCase());
	}
}
