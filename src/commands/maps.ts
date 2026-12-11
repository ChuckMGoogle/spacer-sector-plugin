// Generate map (current note), Regenerate map and Generate all maps.
import { Notice, type App, type TFile } from "obsidian";
import type { SpacerSettings } from "../settings";
import { ALL_MAPS, ownMap } from "../render/targets";
import { choose, confirm } from "../ui/modals";
import { refreshMaps } from "../vault/maps";
import { drawWorldMap, drawWorldMaps, existingWorldMap, isWorldNote, worldsWithoutMaps } from "../vault/world-maps";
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

const failed = (error: unknown) => new Notice(`Couldn't draw the map: ${error instanceof Error ? error.message : String(error)}`, 10000);

export function hasOwnMap(app: App, file: TFile | null): file is TFile {
	return file !== null && sectorNoteOf(app, file) !== undefined && (own(app, file) !== undefined || isWorldNote(app, file));
}

/** True for a world whose map has been drawn, which only Regenerate map replaces. */
export function canRegenerate(app: App, settings: SpacerSettings, file: TFile | null): file is TFile {
	const sectorNote = file ? sectorNoteOf(app, file) : undefined;
	return file !== null && sectorNote !== undefined && existingWorldMap(app, settings, sectorNote, file) !== undefined;
}

export async function generateMap(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const sectorNote = sectorNoteOf(app, file);
	if (!sectorNote) return;
	try {
		if (isWorldNote(app, file)) {
			if (existingWorldMap(app, settings, sectorNote, file)) {
				new Notice(`${file.basename} already has a map. Use Regenerate map to draw it again.`);
				return;
			}
			await drawWorldMap(app, settings, sectorNote, file, false);
		} else {
			const selection = own(app, file);
			if (!selection) return;
			await refreshMaps(app, settings, sectorNote, selection);
		}
		new Notice(`Map of ${file.basename} drawn.`);
	} catch (error) {
		failed(error);
	}
}

export async function regenerateMap(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const sectorNote = sectorNoteOf(app, file);
	if (!sectorNote) return;
	const ok = await confirm(
		app,
		`Regenerate the map of ${file.basename}?`,
		"The map is drawn again from the note's current properties, such as size, world type and feature, and replaces the existing map file. Any changes made to that file are lost.",
		"Regenerate",
	);
	if (!ok) return;
	try {
		await drawWorldMap(app, settings, sectorNote, file, true);
		new Notice(`Map of ${file.basename} drawn again.`);
	} catch (error) {
		failed(error);
	}
}

/** Above this many new world maps, Generate all maps asks first. */
const ASK_ABOVE = 20;

export async function generateAllMaps(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const sectorNote = sectorNoteOf(app, file);
	if (!sectorNote) return;
	let worlds = worldsWithoutMaps(app, settings, sectorNote);
	if (worlds.length > ASK_ABOVE) {
		const choice = await choose(
			app,
			`Draw ${worlds.length} world maps?`,
			`${sectorNote.basename} has ${worlds.length} habitable and rocky worlds without maps. Drawing them all would add about ${Math.round((worlds.length * 60) / 1024)} MB to the vault.\n\nSkip world maps to redraw only the sector, subsector and system maps. You can still draw any world's map from its note.`,
			[
				{ value: "all", label: "Draw world maps", cta: true },
				{ value: "skip", label: "Skip world maps" },
				{ value: "cancel", label: "Cancel" },
			],
		);
		if (choice === undefined || choice === "cancel") return;
		if (choice === "skip") worlds = [];
	}
	const progress = new Notice(`Drawing the maps of ${sectorNote.basename}…`, 0);
	try {
		const written = await refreshMaps(app, settings, sectorNote, ALL_MAPS);
		const drawn = await drawWorldMaps(app, settings, sectorNote, worlds, (n) =>
			progress.setMessage(`Drawing world maps of ${sectorNote.basename}: ${n} of ${worlds.length}`),
		);
		new Notice(`Maps of ${sectorNote.basename}: ${written} drawn or updated, ${drawn} new world map${drawn === 1 ? "" : "s"}.`);
	} catch (error) {
		failed(error);
	} finally {
		progress.hide();
	}
}
