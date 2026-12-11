// Carries out renames and keeps links in step.
//
// A file or folder that something outside the sector links to is renamed
// with fileManager.renameFile(), so Obsidian updates those links (following
// the user's setting). Everything else is renamed with vault.rename(), which
// doesn't update links or prompt, and the plugin fixes the links itself.
// Either way, links inside the sector end up as full vault paths with the
// note's current name as display text. Obsidian would otherwise write them in
// the user's link format, often the bare name, which becomes ambiguous once
// another sector has a note of the same name.
import { normalizePath, TAbstractFile, TFile, TFolder, Vault, type App } from "obsidian";
import { OldPathIndex, rewriteLinks, type LinkTarget } from "./links";

export interface RenameStep {
	item: TAbstractFile;
	toPath: string;
	/** Added to the note's aliases. */
	alias?: string;
}

export interface RenameOptions {
	/** The sector's folder before the renames. */
	scopeBefore: string;
	/** The sector's folder after them. */
	scopeAfter?: string;
	/** Files renamed already (by the user), whose links still need fixing. */
	prior?: { file: TFile; oldPath: string }[];
	/** Rewrites for links to files that don't exist yet, such as maps. */
	prefixRewrites?: [string, string][];
	/** Reports progress: files renamed, then notes checked for links. */
	onProgress?: (progress: RenameProgress) => void;
}

export interface RenameProgress {
	stage: "renaming" | "links";
	done: number;
	total: number;
}

/** Gives Obsidian a moment to redraw during long runs, so the window stays responsive. */
const YIELD_EVERY = 10;
const breathe = (): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, 0));

let busy = 0;

/** True while the plugin is renaming, so its own rename events can be ignored. */
export function isRenaming(): boolean {
	return busy > 0;
}

const inside = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);
const linkTarget = (path: string): string => path.replace(/\.md$/, "");

function filesIn(item: TAbstractFile): TFile[] {
	if (item instanceof TFile) return [item];
	const files: TFile[] = [];
	if (item instanceof TFolder) Vault.recurseChildren(item, (f) => f instanceof TFile && files.push(f));
	return files;
}

/**
 * Paths of files that a note outside the folder links to. Files kept outside
 * the folder, such as maps in a shared folder, count too.
 */
function linkedFromOutside(app: App, folder: string): Set<string> {
	const targets = new Set<string>();
	for (const [source, links] of Object.entries(app.metadataCache.resolvedLinks)) {
		if (inside(source, folder)) continue;
		for (const target of Object.keys(links)) targets.add(target);
	}
	return targets;
}

function needsObsidian(item: TAbstractFile, outside: Set<string>): boolean {
	return filesIn(item).some((f) => outside.has(f.path));
}

/** How many renames would go through Obsidian's link updating, each of which may prompt. */
export function countLinkUpdates(app: App, steps: RenameStep[], scopeBefore: string): number {
	const outside = linkedFromOutside(app, scopeBefore);
	return steps.filter((s) => needsObsidian(s.item, outside)).length;
}

export async function renameAll(app: App, steps: RenameStep[], options: RenameOptions): Promise<void> {
	const scopeAfter = options.scopeAfter ?? options.scopeBefore;
	const prior = options.prior ?? [];
	if (steps.length === 0 && prior.length === 0) return;

	busy++;
	try {
		const outside = linkedFromOutside(app, options.scopeBefore);
		const oldBasename = new Map<TFile, string>();
		const byTarget = new Map<string, TFile>();
		const track = (file: TFile, path: string) => byTarget.set(linkTarget(path), file);

		for (const { file, oldPath } of prior) {
			oldBasename.set(file, oldPath.slice(oldPath.lastIndexOf("/") + 1).replace(/\.[^.]+$/, ""));
			track(file, oldPath);
			track(file, file.path);
		}
		for (const step of steps) {
			for (const file of filesIn(step.item)) {
				if (!oldBasename.has(file)) oldBasename.set(file, file.basename);
				track(file, file.path);
			}
		}

		let renamed = 0;
		for (const step of steps) {
			if (++renamed % YIELD_EVERY === 0) {
				options.onProgress?.({ stage: "renaming", done: renamed, total: steps.length });
				await breathe();
			}
			const to = normalizePath(step.toPath);
			if (needsObsidian(step.item, outside)) await app.fileManager.renameFile(step.item, to);
			else await app.vault.rename(step.item, to);
			for (const file of filesIn(step.item)) track(file, file.path);
			if (step.alias && step.item instanceof TFile) {
				const alias = step.alias;
				await app.fileManager.processFrontMatter(step.item, (fm: Record<string, unknown>) => {
					const aliases = Array.isArray(fm.aliases) ? fm.aliases : typeof fm.aliases === "string" ? [fm.aliases] : [];
					if (!aliases.includes(alias)) fm.aliases = [...aliases, alias];
				});
			}
		}

		await fixLinks(app, scopeAfter, byTarget, oldBasename, options.prefixRewrites ?? [], options.onProgress);
	} finally {
		busy--;
	}
}

async function fixLinks(
	app: App,
	scope: string,
	byTarget: Map<string, TFile>,
	oldBasename: Map<TFile, string>,
	prefixRewrites: [string, string][],
	onProgress?: (progress: RenameProgress) => void,
): Promise<void> {
	const entryFor = (file: TFile): LinkTarget => ({
		newTarget: linkTarget(file.path),
		oldBasename: oldBasename.get(file) ?? file.basename,
		basename: file.basename,
	});
	const tracked = new Set(oldBasename.keys());
	const oldPaths = new OldPathIndex<TFile>();
	for (const [target, file] of byTarget) oldPaths.add(target, file);

	// Text that marks a note as possibly linking to a renamed file.
	const markers = [...byTarget.keys()].map((t) => `[[${t}`);
	for (const [file, old] of oldBasename) markers.push(`|${old}]]`, `[[${old}`, `[[${file.basename}`);
	markers.push(...prefixRewrites.map(([from]) => `[[${from}`));
	const checkAll = markers.length > 2000;

	const notes = app.vault.getMarkdownFiles().filter((note) => inside(note.path, scope));
	let checked = 0;
	for (const note of notes) {
		if (++checked % (YIELD_EVERY * 5) === 0) {
			onProgress?.({ stage: "links", done: checked, total: notes.length });
			await breathe();
		}
		const text = await app.vault.read(note);
		if (!checkAll && !markers.some((m) => text.includes(m))) continue;
		const lookup = (target: string): LinkTarget | undefined => {
			const known = byTarget.get(target);
			if (known) return entryFor(known);
			const dest = app.metadataCache.getFirstLinkpathDest(target, note.path);
			if (dest) return tracked.has(dest) ? entryFor(dest) : undefined;
			// A broken link: Obsidian may have rewritten it in short form to a
			// path that a later rename then left behind.
			const old = oldPaths.find(target);
			return old ? entryFor(old) : undefined;
		};
		const updated = rewriteLinks(text, lookup, prefixRewrites);
		if (updated !== text) await app.vault.modify(note, updated);
	}
}
