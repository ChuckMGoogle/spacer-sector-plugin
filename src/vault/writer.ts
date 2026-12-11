// Writes a sector plan into the vault. Only creates: it refuses to start if
// any planned file or the sector folder already exists, so it never
// overwrites anything.
import { normalizePath, type App, type TFile } from "obsidian";
import { renderBase } from "./base";
import { buildModel } from "../render/model";
import { ALL_MAPS, mapFiles } from "../render/targets";
import { writeMapFiles } from "./maps";
import type { PlannedNote, SectorPlan } from "./plan";
import { indexPlan, renderNote } from "./render";

export interface WriteProgress {
	done: number;
	total: number;
}

/**
 * Paths in the plan that already exist in the vault, compared ignoring case,
 * since macOS and Windows treat "alpha" and "Alpha" as the same name.
 */
export function existingPaths(app: App, plan: SectorPlan): string[] {
	const inVault = new Set(app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
	const root = plan.folders[0];
	const paths = [...(root ? [root] : []), plan.basePath, ...plan.notes.map((n) => n.path), ...plan.mapPaths, ...(plan.files ?? []).map((f) => f.path)];
	return paths.filter((p) => inVault.has(normalizePath(p).toLowerCase()));
}

export async function writePlan(app: App, plan: SectorPlan, onProgress?: (p: WriteProgress) => void): Promise<void> {
	const clashes = existingPaths(app, plan);
	if (clashes.length > 0) {
		throw new Error(`Already in the vault: ${clashes.slice(0, 3).join(", ")}${clashes.length > 3 ? ", …" : ""}`);
	}

	for (const folder of plan.folders) {
		const path = normalizePath(folder);
		if (!app.vault.getAbstractFileByPath(path)) await app.vault.createFolder(path);
	}

	await app.vault.create(normalizePath(plan.basePath), renderBase(plan));
	for (const file of plan.files ?? []) await app.vault.create(normalizePath(file.path), file.text);

	const byPath = indexPlan(plan);
	const total = plan.notes.length;
	let done = 0;
	for (const note of plan.notes) {
		await app.vault.create(normalizePath(note.path), renderNote(note, plan, byPath));
		done++;
		if (onProgress && (done % 50 === 0 || done === total)) onProgress({ done, total });
	}

	const firstMap = plan.mapPaths[0];
	if (firstMap) {
		const mapsFolder = firstMap.slice(0, firstMap.lastIndexOf("/"));
		await writeMapFiles(app, mapFiles(buildModel(plan.sector, plan.notes), mapsFolder, ALL_MAPS));
	}
}

/** A note that is only an ancestor for up-links: just its path and parent. */
export function ancestor(path: string, parentPath?: string): PlannedNote {
	return {
		path,
		basename: path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, ""),
		placeholder: "",
		spacerType: "sector",
		spacerId: "",
		frontmatter: {},
		summary: [],
		...(parentPath ? { parentPath } : {}),
	};
}

/**
 * Creates notes added to an existing sector. Ancestors supply the up-links;
 * they are not written. Refuses if any of the notes already exists.
 */
export async function createNotes(app: App, notes: PlannedNote[], ancestors: PlannedNote[], basePath: string): Promise<TFile[]> {
	const inVault = new Set(app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
	const clash = notes.find((n) => inVault.has(normalizePath(n.path).toLowerCase()));
	if (clash) throw new Error(`Already in the vault: ${clash.path}`);
	const plan = { sector: "", seed: 0, folders: [], notes: [...ancestors, ...notes], basePath, mapPaths: [], warnings: [] } satisfies SectorPlan;
	const byPath = indexPlan(plan);
	const created: TFile[] = [];
	for (const note of notes) {
		// A new system's folder doesn't exist yet.
		const folder = normalizePath(note.path.slice(0, note.path.lastIndexOf("/")));
		if (folder && !app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
		created.push(await app.vault.create(normalizePath(note.path), renderNote(note, plan, byPath)));
	}
	return created;
}
