// Reads a sector's notes into a map model and writes its map files.
import { TFile, getFrontMatterInfo, normalizePath, parseYaml, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { buildModel, type MapModel, type NoteRecord } from "../render/model";
import { mapFiles, type MapFile, type MapSelection } from "../render/targets";
import { joinPath } from "./layout";
import { refreshEmbeds } from "./refresh-embeds";

export function mapsFolderFor(settings: SpacerSettings, root: string): string {
	return settings.mapsFolder.trim() || joinPath(root, "Maps");
}

async function frontmatterOf(app: App, file: TFile): Promise<Record<string, unknown> | undefined> {
	const cached = app.metadataCache.getFileCache(file)?.frontmatter;
	if (cached) return cached;
	// Notes just created may not be indexed yet: read them directly.
	const info = getFrontMatterInfo(await app.vault.cachedRead(file));
	if (!info.exists) return undefined;
	const parsed: unknown = parseYaml(info.frontmatter);
	return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
}

export async function readMapModel(app: App, sectorNote: TFile): Promise<MapModel> {
	const root = sectorNote.parent?.path ?? "";
	const records: NoteRecord[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${root}/`)) continue;
		const fm = await frontmatterOf(app, file);
		const type = fm?.spacer_type;
		const id = fm?.spacer_id;
		if (typeof type !== "string" || (typeof id !== "string" && typeof id !== "number")) continue;
		records.push({ basename: file.basename, spacerType: type, spacerId: String(id), frontmatter: fm ?? {} });
	}
	return buildModel(sectorNote.basename, records);
}

async function ensureFolder(app: App, path: string): Promise<void> {
	const folder = path.slice(0, path.lastIndexOf("/"));
	if (folder && !app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
}

/** Creates or replaces map files; unchanged files are left alone. */
export async function writeMapFiles(app: App, files: MapFile[]): Promise<number> {
	const changed: TFile[] = [];
	for (const map of files) {
		const path = normalizePath(map.path);
		const svg = map.render();
		const existing = app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) {
			if ((await app.vault.read(existing)) === svg) continue;
			await app.vault.modify(existing, svg);
			changed.push(existing);
		} else {
			await ensureFolder(app, path);
			changed.push(await app.vault.create(path, svg));
		}
	}
	refreshEmbeds(app, changed);
	return changed.length;
}

/** Redraws the selected maps of a sector from its notes. */
export async function refreshMaps(app: App, settings: SpacerSettings, sectorNote: TFile, selection: MapSelection): Promise<number> {
	const model = await readMapModel(app, sectorNote);
	const root = sectorNote.parent?.path ?? "";
	return writeMapFiles(app, mapFiles(model, mapsFolderFor(settings, root), selection));
}
