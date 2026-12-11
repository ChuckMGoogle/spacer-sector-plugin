// Open notes keep showing a map they already loaded after the file changes.
// This points their images at the new version.
import type { App, TFile } from "obsidian";

const withoutQuery = (url: string): string => url.split("?")[0] ?? url;

export function refreshEmbeds(app: App, files: readonly TFile[]): void {
	if (files.length === 0) return;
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
