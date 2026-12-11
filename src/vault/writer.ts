// Writes a sector plan into the vault. Only creates: it refuses to start if
// any planned file or the sector folder already exists, so it never
// overwrites anything.
import { normalizePath, type App } from "obsidian";
import { renderBase } from "./base";
import type { SectorPlan } from "./plan";
import { indexPlan, renderNote } from "./render";

export interface WriteProgress {
	done: number;
	total: number;
}

/** Paths in the plan that already exist in the vault. */
export function existingPaths(app: App, plan: SectorPlan): string[] {
	const root = plan.folders[0];
	const paths = [plan.basePath, ...plan.notes.map((n) => n.path), ...(root ? [root] : [])];
	return paths.filter((p) => app.vault.getAbstractFileByPath(normalizePath(p)) !== null);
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

	const byPath = indexPlan(plan);
	const total = plan.notes.length;
	let done = 0;
	for (const note of plan.notes) {
		await app.vault.create(normalizePath(note.path), renderNote(note, plan, byPath));
		done++;
		if (onProgress && (done % 50 === 0 || done === total)) onProgress({ done, total });
	}
}
