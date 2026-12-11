// Moving every sector's map files after the Maps folder setting changes, so
// the notes' embeds and map properties keep pointing at them.
import { TFile, TFolder, normalizePath, type App } from "obsidian";
import { isMapFileOf } from "../model/naming";
import type { SpacerSettings } from "../settings";
import { joinPath } from "./layout";
import { mapsFolderFor } from "./maps";
import { countLinkUpdates, renameAll, type RenameProgress, type RenameStep } from "./rename";

export interface MapMove {
	sector: string;
	root: string;
	from: string;
	to: string;
	files: TFile[];
}

function sectorNotes(app: App): TFile[] {
	return app.vault.getMarkdownFiles().filter((f) => app.metadataCache.getFileCache(f)?.frontmatter?.spacer_type === "sector");
}

/** The map files each sector would move, going from one setting to another. */
export function planMapMoves(app: App, before: SpacerSettings, after: SpacerSettings): MapMove[] {
	const moves: MapMove[] = [];
	for (const note of sectorNotes(app)) {
		const root = note.parent?.path ?? "";
		const from = normalizePath(mapsFolderFor(before, root));
		const to = normalizePath(mapsFolderFor(after, root));
		if (from === to) continue;
		const folder = app.vault.getAbstractFileByPath(from);
		if (!(folder instanceof TFolder)) continue;
		const files = folder.children.filter((f): f is TFile => f instanceof TFile && isMapFileOf(note.basename, f.name));
		if (files.length > 0) moves.push({ sector: note.basename, root, from, to, files });
	}
	return moves;
}

const stepsOf = (move: MapMove): RenameStep[] => move.files.map((file) => ({ item: file, toPath: joinPath(move.to, file.name) }));

/** How many moves would make Obsidian ask about updating links. */
export function countMapLinkUpdates(app: App, moves: MapMove[]): number {
	return moves.reduce((n, move) => n + countLinkUpdates(app, stepsOf(move), move.root), 0);
}

export interface MoveResult {
	moved: number;
	/** Files left where they were because the new folder already has one of that name. */
	skipped: string[];
}

export async function moveMaps(app: App, moves: MapMove[], onProgress?: (sector: string, progress: RenameProgress) => void): Promise<MoveResult> {
	const result: MoveResult = { moved: 0, skipped: [] };
	for (const move of moves) {
		if (!app.vault.getAbstractFileByPath(move.to)) await app.vault.createFolder(move.to);
		const steps = stepsOf(move).filter((step) => {
			const taken = app.vault.getAbstractFileByPath(normalizePath(step.toPath)) !== null;
			if (taken) result.skipped.push(step.item.path);
			return !taken;
		});
		await renameAll(app, steps, { scopeBefore: move.root, onProgress: (progress) => onProgress?.(move.sector, progress) });
		result.moved += steps.length;

		// A sector's own Maps folder, left empty, goes too. A shared folder stays.
		const old = app.vault.getAbstractFileByPath(move.from);
		if (old instanceof TFolder && old.children.length === 0 && move.from === normalizePath(joinPath(move.root, "Maps"))) await app.fileManager.trashFile(old);
	}
	return result;
}
