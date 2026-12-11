// Generate map (current note) and Generate all maps.
import { Notice, type App, type TFile } from "obsidian";
import type { SpacerSettings } from "../settings";
import { ALL_MAPS, ownMap } from "../render/targets";
import { refreshMaps } from "../vault/maps";
import { sectorNoteOf } from "./sector-notes";

function spacerIdOf(app: App, file: TFile): string {
	return String(app.metadataCache.getFileCache(file)?.frontmatter?.spacer_id ?? "");
}

function own(app: App, file: TFile) {
	try {
		return ownMap(spacerIdOf(app, file));
	} catch {
		return undefined;
	}
}

export function hasOwnMap(app: App, file: TFile | null): file is TFile {
	return file !== null && sectorNoteOf(app, file) !== undefined && own(app, file) !== undefined;
}

export async function generateMap(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const sectorNote = sectorNoteOf(app, file);
	const selection = own(app, file);
	if (!sectorNote || !selection) return;
	try {
		await refreshMaps(app, settings, sectorNote, selection);
		new Notice(`Map of ${file.basename} drawn.`);
	} catch (error) {
		new Notice(`Couldn't draw the map: ${error instanceof Error ? error.message : String(error)}`, 10000);
	}
}

export async function generateAllMaps(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const sectorNote = sectorNoteOf(app, file);
	if (!sectorNote) return;
	const progress = new Notice(`Drawing the maps of ${sectorNote.basename}…`, 0);
	try {
		const written = await refreshMaps(app, settings, sectorNote, ALL_MAPS);
		new Notice(`Maps of ${sectorNote.basename}: ${written} drawn or updated.`);
	} catch (error) {
		new Notice(`Couldn't draw the maps: ${error instanceof Error ? error.message : String(error)}`, 10000);
	} finally {
		progress.hide();
	}
}
