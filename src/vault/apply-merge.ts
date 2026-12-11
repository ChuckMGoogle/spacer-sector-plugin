// Carries out a merge plan and writes its report note.
import { normalizePath, TFile, type App } from "obsidian";
import { noteLink } from "./layout";
import type { MergePlan } from "./merge";
import type { ExistingSector } from "./reader";
import { renameNotes } from "./rename";
import { findSection, insertSectionBefore, replaceSectionBody } from "./sections";

function fileAt(app: App, path: string): TFile {
	const file = app.vault.getAbstractFileByPath(normalizePath(path));
	if (!(file instanceof TFile)) throw new Error(`Missing note: ${path}`);
	return file;
}

export function todayStamp(date = new Date()): string {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function renderReport(plan: MergePlan, sourceName: string, sectorPath: string, date: string): string {
	const list = (items: string[], none: string) => (items.length > 0 ? items.map((i) => `- ${i}`).join("\n") : none);
	return [
		`Import of \`${sourceName}\` into ${noteLink(sectorPath)} on ${date}.`,
		"",
		"## Applied",
		list(plan.applied, "Nothing: the sector already had everything this file could add."),
		"",
		"## Left unchanged",
		"These differ between the file and the vault. The vault's version was kept.",
		"",
		list(plan.differences, "No differences."),
		"",
	].join("\n");
}

function reportPath(app: App, root: string, date: string): string {
	for (let n = 1; ; n++) {
		const path = normalizePath(`${root}/Import report ${date}${n > 1 ? ` ${n}` : ""}.md`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
}

/** Applies the plan and returns the report note. */
export async function applyMerge(app: App, sector: ExistingSector, plan: MergePlan, sourceName: string): Promise<TFile> {
	await renameNotes(
		app,
		plan.renames.map((r) => ({ file: fileAt(app, r.fromPath), toPath: r.toPath, ...(r.alias ? { alias: r.alias } : {}) })),
		sector.root,
	);

	for (const fill of plan.notesFills) {
		await app.vault.process(fileAt(app, fill.path), (text) => {
			// Only fill a section that is still empty.
			return findSection(text, "Notes")?.text === "" ? replaceSectionBody(text, "Notes", fill.text) : text;
		});
	}

	for (const add of plan.locationAdds) {
		await app.vault.process(fileAt(app, add.path), (text) => {
			const section = findSection(text, "Location notes");
			if (!section) return insertSectionBefore(text, "Location notes", add.lines.join("\n"), "Notes");
			const body = [section.text, ...add.lines].filter((l) => l.length > 0).join("\n");
			return replaceSectionBody(text, "Location notes", body);
		});
	}

	const date = todayStamp();
	return app.vault.create(reportPath(app, sector.root, date), renderReport(plan, sourceName, sector.sectorNote.path, date));
}
