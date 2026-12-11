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

/**
 * Paths in the plan that already exist in the vault, compared ignoring case,
 * since macOS and Windows treat "alpha" and "Alpha" as the same name.
 */
export function existingPaths(app: App, plan: SectorPlan): string[] {
	const inVault = new Set(app.vault.getAllLoadedFiles().map((f) => f.path.toLowerCase()));
	const root = plan.folders[0];
	const paths = [...(root ? [root] : []), plan.basePath, ...plan.notes.map((n) => n.path)];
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

	const byPath = indexPlan(plan);
	const total = plan.notes.length;
	let done = 0;
	for (const note of plan.notes) {
		await app.vault.create(normalizePath(note.path), renderNote(note, plan, byPath));
		done++;
		if (onProgress && (done % 50 === 0 || done === total)) onProgress({ done, total });
	}
}
