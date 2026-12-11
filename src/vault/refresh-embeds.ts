// Open notes keep showing a map they already loaded after the file changes.
// This points their images at the new version.
import type { App, TFile } from "obsidian";

const withoutQuery = (url: string): string => url.split("?")[0] ?? url;

/**
 * Obsidian may rebuild a note's view shortly after a map changes, for example
 * when a rename rewrites the note's links, and put back an image of the old
 * version. Checking again over the next few seconds catches those.
 */
const AGAIN_AFTER = [400, 1200, 3000];

export function refreshEmbeds(app: App, files: readonly TFile[]): void {
	if (files.length === 0) return;
	refreshNow(app, files);
	for (const delay of AGAIN_AFTER) window.setTimeout(() => refreshNow(app, files), delay);
}

function refreshNow(app: App, files: readonly TFile[]): void {
	const urls = new Map(files.map((f) => {
		const url = app.vault.getResourcePath(f);
		return [withoutQuery(url), url] as const;
	}));
	app.workspace.iterateAllLeaves((leaf) => {
		leaf.view.containerEl.querySelectorAll("img").forEach((img) => {
			const url = urls.get(withoutQuery(img.src));
			if (url && img.src !== url) img.src = url;
		});
	});
}
