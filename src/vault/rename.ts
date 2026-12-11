// Renames notes and keeps the plugin's links to them in step. Obsidian
// updates links itself when the user allows it, but writes them in the
// user's link format, often the bare note name, which becomes ambiguous once
// another sector has a note of the same name. So links inside the sector are
// rewritten here: full vault path, with the new name as display text where
// the old name was shown. Links still on the old path (link updates turned
// off) are fixed too.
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

	// Text that marks a file as possibly linking to a renamed note: the old
	// path, the old name as display text, or the new name, which Obsidian
	// writes in the user's link format (often the bare name).
	const markers = [...byFile.values()].flatMap((r) => [`|${r.oldBasename}]]`, `[[${r.file.basename}`]);
	markers.push(...[...byOldTarget.keys()].map((t) => `[[${t}`));
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${scopeFolder}/`)) continue;
		const text = await app.vault.read(file);
		if (!markers.some((m) => text.includes(m))) continue;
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
