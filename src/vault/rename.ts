// Renames notes and keeps the plugin's links to them in step. Obsidian
// updates link targets itself (when the user allows it), but not the display
// text, so links inside the sector are rewritten here: full vault path, with
// the new name as display text where the old name was shown.
import { normalizePath, TFile, type App } from "obsidian";

export interface RenameRequest {
	file: TFile;
	toPath: string;
	/** Added to the note's aliases. */
	alias?: string;
}

interface Renamed {
	file: TFile;
	oldBasename: string;
	newTarget: string;
}

const LINK = /\[\[([^\]|#^]+)((?:[#^][^\]|]*)?)(?:\|([^\]]*))?\]\]/g;

const withoutExtension = (path: string): string => path.replace(/\.md$/, "");

export async function renameNotes(app: App, requests: RenameRequest[], scopeFolder: string): Promise<void> {
	if (requests.length === 0) return;
	const byOldTarget = new Map<string, Renamed>();
	const byFile = new Map<TFile, Renamed>();

	for (const request of requests) {
		const oldPath = request.file.path;
		const oldBasename = request.file.basename;
		await app.fileManager.renameFile(request.file, normalizePath(request.toPath));
		const renamed = { file: request.file, oldBasename, newTarget: withoutExtension(request.file.path) };
		byOldTarget.set(withoutExtension(oldPath), renamed);
		byFile.set(request.file, renamed);
		if (request.alias) {
			const alias = request.alias;
			await app.fileManager.processFrontMatter(request.file, (fm: Record<string, unknown>) => {
				const aliases = Array.isArray(fm.aliases) ? fm.aliases : typeof fm.aliases === "string" ? [fm.aliases] : [];
				if (!aliases.includes(alias)) fm.aliases = [...aliases, alias];
			});
		}
	}

	const oldNames = [...byFile.values()].map((r) => `|${r.oldBasename}]]`);
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${scopeFolder}/`)) continue;
		const text = await app.vault.read(file);
		if (!oldNames.some((n) => text.includes(n)) && ![...byOldTarget.keys()].some((t) => text.includes(`[[${t}`))) continue;
		await app.vault.process(file, (current) =>
			current.replace(LINK, (whole, target: string, sub: string, display: string | undefined) => {
				const entry = byOldTarget.get(target) ?? byFile.get(app.metadataCache.getFirstLinkpathDest(target, file.path) as TFile);
				if (!entry) return whole;
				const shown = display === undefined ? "" : `|${display === entry.oldBasename ? entry.file.basename : display}`;
				return `[[${entry.newTarget}${sub}${shown}]]`;
			}),
		);
	}
}
