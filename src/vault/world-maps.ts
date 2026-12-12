// World maps in the vault: drawn on request, then kept. Only Regenerate map
// replaces one; renames change just its title.
import { TFile, normalizePath, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import type { NoteRecord } from "../render/model";
import { setWorldTitle } from "../render/world-map";
import { isMappedWorld, worldMapFile, worldMapPath } from "../render/world-target";
import { mapsFolderFor, writeMapFiles } from "./maps";
import { refreshEmbeds } from "./refresh-embeds";
import { insertMapEmbed } from "./sections";

function recordOf(app: App, file: TFile, props?: Record<string, unknown>): NoteRecord | undefined {
	const fm = props ?? app.metadataCache.getFileCache(file)?.frontmatter;
	const type = fm?.spacer_type;
	const id = fm?.spacer_id;
	if (typeof type !== "string" || (typeof id !== "string" && typeof id !== "number")) return undefined;
	return { basename: file.basename, spacerType: type, spacerId: String(id), frontmatter: fm ?? {} };
}

function sectorSeed(app: App, sectorNote: TFile): number {
	const seed = Number(app.metadataCache.getFileCache(sectorNote)?.frontmatter?.sector_seed);
	if (!Number.isFinite(seed)) throw new Error(`${sectorNote.basename} has no sector_seed.`);
	return seed;
}

const mapsFolder = (settings: SpacerSettings, sectorNote: TFile): string => mapsFolderFor(settings, sectorNote.parent?.path ?? "");

/** True for an orbit or moon note that has a world map, drawn or not. */
export function isWorldNote(app: App, file: TFile | null): file is TFile {
	const record = file ? recordOf(app, file) : undefined;
	return record !== undefined && isMappedWorld(record);
}

/** The world map file of an orbit note, if it has been drawn. */
export function existingWorldMap(app: App, settings: SpacerSettings, sectorNote: TFile, file: TFile): TFile | undefined {
	const record = recordOf(app, file);
	// Any orbit's map counts, even after its kind was edited to one without
	// maps, so Regenerate map can explain the problem.
	if (!record || (record.spacerType !== "orbit" && record.spacerType !== "moon")) return undefined;
	const map = app.vault.getAbstractFileByPath(normalizePath(worldMapPath(sectorNote.basename, mapsFolder(settings, sectorNote), record.spacerId)));
	return map instanceof TFile ? map : undefined;
}

/**
 * Draws an orbit's world map and links it from the note: the `map` property
 * and an embed. Replaces an existing map only when asked to.
 */
export async function drawWorldMap(
	app: App,
	settings: SpacerSettings,
	sectorNote: TFile,
	file: TFile,
	replace: boolean,
	props?: Record<string, unknown>,
): Promise<boolean> {
	const record = recordOf(app, file, props);
	if (!record) return false;
	const map = worldMapFile(sectorNote.basename, sectorSeed(app, sectorNote), mapsFolder(settings, sectorNote), record);
	if (!map) {
		if (!replace) return false;
		const kind = record.frontmatter.kind;
		throw new Error(
			`${file.basename} has kind "${String(kind ?? "")}". World maps are drawn for kind rocky or habitable; a habitable world's type, such as Frozen, goes in world_type.`,
		);
	}
	const path = normalizePath(map.path);
	if (!replace && app.vault.getAbstractFileByPath(path)) return false;
	await writeMapFiles(app, [map]);

	const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.svg$/, "");
	const link = `[[${path}|${name}]]`;
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		if (fm.map !== link) fm.map = link;
	});
	await app.vault.process(file, (text) => insertMapEmbed(text, path));
	return true;
}

/** Orbit notes of a sector whose world maps haven't been drawn. */
export function worldsWithoutMaps(app: App, settings: SpacerSettings, sectorNote: TFile): TFile[] {
	const root = sectorNote.parent?.path ?? "";
	return app.vault
		.getMarkdownFiles()
		.filter((file) => file.path.startsWith(`${root}/`) && isWorldNote(app, file) && !existingWorldMap(app, settings, sectorNote, file));
}

/** Draws the given worlds' maps. */
export async function drawWorldMaps(app: App, settings: SpacerSettings, sectorNote: TFile, files: TFile[], onProgress?: (done: number) => void): Promise<number> {
	let drawn = 0;
	for (const file of files) if (await drawWorldMap(app, settings, sectorNote, file, false)) onProgress?.(++drawn);
	return drawn;
}

/** Brings the titles of a sector's drawn world maps in line with their notes' names. */
export async function updateWorldTitles(app: App, settings: SpacerSettings, sectorNote: TFile): Promise<void> {
	const root = sectorNote.parent?.path ?? "";
	const changed: TFile[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${root}/`)) continue;
		const map = existingWorldMap(app, settings, sectorNote, file);
		if (!map) continue;
		const svg = await app.vault.read(map);
		const updated = setWorldTitle(svg, file.basename);
		if (updated === svg) continue;
		await app.vault.modify(map, updated);
		changed.push(map);
	}
	refreshEmbeds(app, changed);
}
