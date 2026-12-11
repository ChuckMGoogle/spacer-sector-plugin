// Reads an existing sector's notes from the vault.
import { normalizePath, type App, type TFile } from "obsidian";
import type { SpacerSettings } from "../settings";
import { sanitizeName } from "../model/naming";
import { sectorFolders } from "./layout";
import type { ExistingNote } from "./merge";
import { findSection, parseLocationNotes } from "./sections";

export interface ExistingSector {
	name: string;
	root: string;
	sectorNote: TFile;
	notes: ExistingNote[];
}

/** The sector note for a sector name, if that sector exists. */
export function findSectorNote(app: App, settings: SpacerSettings, name: string): TFile | undefined {
	const sector = sanitizeName(name);
	if (!sector) return undefined;
	// Compared ignoring case: macOS and Windows treat "alpha" and "Alpha" as the same folder.
	const root = sectorFolders(sector, settings).root;
	const wanted = normalizePath(`${root}/${sector}.md`).toLowerCase();
	const file = app.vault.getMarkdownFiles().find((f) => f.path.toLowerCase() === wanted);
	if (!file) return undefined;
	return app.metadataCache.getFileCache(file)?.frontmatter?.spacer_type === "sector" ? file : undefined;
}

/** The sector's notes: every Markdown file in its folder that has a spacer_id. */
export async function readSector(app: App, settings: SpacerSettings, name: string): Promise<ExistingSector | undefined> {
	const sectorNote = findSectorNote(app, settings, name);
	if (!sectorNote) return undefined;
	const root = sectorNote.parent?.path ?? "";
	const notes: ExistingNote[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${root}/`)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		const spacerId = frontmatter?.spacer_id;
		if (typeof spacerId !== "string" && typeof spacerId !== "number") continue;
		const text = await app.vault.cachedRead(file);
		const spacerType = String(frontmatter?.spacer_type ?? "");
		const location = spacerType === "subsector" ? findSection(text, "Location notes") : undefined;
		notes.push({
			path: file.path,
			basename: file.basename,
			spacerType,
			spacerId: String(spacerId),
			frontmatter: { ...frontmatter },
			notes: findSection(text, "Notes")?.text ?? null,
			...(spacerType === "subsector" ? { locationNotes: location ? parseLocationNotes(location.text) : null } : {}),
		});
	}
	return { name: sectorNote.basename, root, sectorNote, notes };
}
