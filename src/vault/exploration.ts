// Exploration sectors in the vault: a revealed sector's hidden contents, and
// the hexes explored and found empty.
import { TFile, normalizePath, type App } from "obsidian";
import { CONTENTS_FILE, emptyHexesOf } from "../model/exploration";
import { sectorHexNumber, subsectorHexLabel, type LocalHex } from "../model/coordinates";
import { restoreSectorFile, type Subsector } from "../model/generator";
import { joinPath } from "./layout";
import { findSection, insertSectionBefore, locationNoteLine, replaceSectionBody } from "./sections";

export const contentsPath = (root: string): string => normalizePath(joinPath(root, CONTENTS_FILE));

const cache = new Map<string, { mtime: number; subsectors: Subsector[] }>();

/** A revealed sector's hidden contents. Throws when the file is missing or damaged. */
export async function readContents(app: App, root: string): Promise<Subsector[]> {
	const path = contentsPath(root);
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) throw new Error(`${path} is missing. It holds the hexes not yet explored.`);
	const cached = cache.get(path);
	if (cached && cached.mtime === file.stat.mtime) return cached.subsectors;
	let parsed: unknown;
	try {
		parsed = JSON.parse(await app.vault.read(file));
	} catch {
		throw new Error(`${path} isn't valid JSON.`);
	}
	const { sector } = restoreSectorFile(parsed);
	cache.set(path, { mtime: file.stat.mtime, subsectors: sector });
	return sector;
}

/** Records a hex as explored and empty, with any notes the hidden contents held for it. */
export async function markEmpty(app: App, subsectorNote: TFile, local: LocalHex, notes?: string): Promise<void> {
	const hex = sectorHexNumber(local);
	await app.fileManager.processFrontMatter(subsectorNote, (fm: Record<string, unknown>) => {
		const hexes = new Set(emptyHexesOf(fm));
		hexes.add(hex);
		fm.empty_hexes = [...hexes].sort();
	});
	if (!notes) return;
	const line = locationNoteLine(hex, subsectorHexLabel(local), notes);
	await app.vault.process(subsectorNote, (text) => {
		const section = findSection(text, "Location notes");
		if (!section) return insertSectionBefore(text, "Location notes", line, "Notes");
		if (section.text.includes(`**${hex}**`)) return text;
		return replaceSectionBody(text, "Location notes", [section.text, line].filter((l) => l.length > 0).join("\n"));
	});
}
