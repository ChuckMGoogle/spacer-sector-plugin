// Finding a note's sector and reading the sector's notes for renames.
import { TFile, type App } from "obsidian";
import type { NoteInfo } from "../vault/rename-plan";

export interface SectorContext {
	sectorNote: TFile;
	root: string;
	notes: NoteInfo[];
}

function linkedFile(app: App, file: TFile, key: string): TFile | undefined {
	const link = app.metadataCache.getFileCache(file)?.frontmatterLinks?.find((l) => l.key === key);
	return link ? (app.metadataCache.getFirstLinkpathDest(link.link, file.path) ?? undefined) : undefined;
}

export function spacerType(app: App, file: TFile): string | undefined {
	const type = app.metadataCache.getFileCache(file)?.frontmatter?.spacer_type;
	return typeof type === "string" ? type : undefined;
}

/** The sector note for a note of the sector (or the sector note itself). */
export function sectorNoteOf(app: App, file: TFile): TFile | undefined {
	const type = spacerType(app, file);
	if (type === "sector") return file;
	if (!type) return undefined;
	const sector = linkedFile(app, file, "sector");
	return sector && spacerType(app, sector) === "sector" ? sector : undefined;
}

export function readSectorContext(app: App, file: TFile): SectorContext | undefined {
	const sectorNote = sectorNoteOf(app, file);
	const root = sectorNote?.parent?.path;
	if (!sectorNote || !root) return undefined;
	const notes: NoteInfo[] = [];
	for (const note of app.vault.getMarkdownFiles()) {
		if (!note.path.startsWith(`${root}/`)) continue;
		const fm = app.metadataCache.getFileCache(note)?.frontmatter;
		const type = fm?.spacer_type;
		const id = fm?.spacer_id;
		if (typeof type !== "string" || (typeof id !== "string" && typeof id !== "number")) continue;
		const info: NoteInfo = { path: note.path, basename: note.basename, spacerType: type, spacerId: String(id) };
		if (type === "orbit") {
			const system = linkedFile(app, note, "system");
			if (system) info.systemPath = system.path;
		} else if (type === "moon" || type === "station") {
			const planet = linkedFile(app, note, "planet");
			if (planet) info.planetPath = planet.path;
		}
		notes.push(info);
	}
	return { sectorNote, root, notes };
}
