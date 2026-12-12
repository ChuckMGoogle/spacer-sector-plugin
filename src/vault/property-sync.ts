// Keeps a note consistent after its properties change: values worked out
// from others, the plugin-owned Summary section, and the maps that show it.
// Invalid values get a notice rather than a guess.
import { Notice, TFile, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { problems, summaryBody, summaryLines, syncMoon, syncOrbit, syncSystem, type Properties, type PropertyPatch } from "../model/properties";
import { mapsShowing } from "../render/targets";
import { emptyHexesOf } from "../model/exploration";
import { sectorNoteOf } from "../commands/sector-notes";
import { refreshMaps } from "./maps";
import { findSection, replaceSectionBody } from "./sections";
import { updateWorldTitles } from "./world-maps";

/** What the maps draw of a note, to notice when a hand edit changes it. */
function drawnAs(type: string, fm: Properties): string {
	switch (type) {
		case "orbit":
		case "moon":
		case "station":
			return `${String(fm.kind)}|${String(fm.role)}|${String(fm.count)}`;
		case "system":
			return `${String(fm.star_kind)}|${String(fm.star)}`;
		case "subsector":
			return emptyHexesOf(fm).join(",");
		case "sector":
			return String(fm.exploration);
		default:
			return "";
	}
}

export class PropertySync {
	private readonly drawn = new Map<string, string>();
	private readonly warned = new Map<string, string>();

	constructor(
		private readonly app: App,
		private readonly settings: SpacerSettings,
	) {}

	/** Records what the maps show of every note now, so the first hand edit after startup is noticed. */
	prime(): void {
		for (const file of this.app.vault.getMarkdownFiles()) {
			const fm = this.app.metadataCache.getFileCache(file)?.frontmatter as Properties | undefined;
			const type = fm?.spacer_type;
			if (typeof type === "string") this.drawn.set(file.path, drawnAs(type, fm as Properties));
		}
	}

	async applyPatch(file: TFile, patch: PropertyPatch): Promise<void> {
		if (Object.keys(patch).length === 0) return;
		await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
			for (const [key, value] of Object.entries(patch)) {
				if (value === undefined) delete fm[key];
				else fm[key] = value;
			}
		});
	}

	/**
	 * Brings a note in line with its properties. `force` redraws its maps.
	 * `props` stands in for properties just written and not yet indexed.
	 */
	async sync(file: TFile, force = false, props?: Properties): Promise<void> {
		const fm = props ?? (this.app.metadataCache.getFileCache(file)?.frontmatter as Properties | undefined);
		const type = fm?.spacer_type;
		if (!fm || typeof type !== "string") return;
		const sectorNote = sectorNoteOf(this.app, file);
		if (!sectorNote) return;

		this.warn(file, problems(type, fm));

		let current: Properties = fm;
		if (type === "orbit" || type === "moon") {
			const seed = Number(this.app.metadataCache.getFileCache(sectorNote)?.frontmatter?.sector_seed);
			const sync = type === "orbit" ? syncOrbit : syncMoon;
			const patch = Number.isFinite(seed) ? sync(fm, seed, String(fm.spacer_id)) : {};
			await this.applyPatch(file, patch);
			current = { ...fm, ...patch };
		} else if (type === "system") {
			const patch = syncSystem(fm);
			await this.applyPatch(file, patch);
			current = { ...fm, ...patch };
		}

		const body = summaryBody(summaryLines(type, current));
		let summaryChanged = false;
		const text = await this.app.vault.read(file);
		// Only write when the summary differs, so the sync settles after one round.
		if (body && findSection(text, "Summary") && replaceSectionBody(text, "Summary", body) !== text) {
			await this.app.vault.process(file, (latest) => (findSection(latest, "Summary") ? replaceSectionBody(latest, "Summary", body) : latest));
			summaryChanged = true;
		}

		const before = this.drawn.get(file.path);
		const now = drawnAs(type, current);
		this.drawn.set(file.path, now);
		if (force || summaryChanged || (before !== undefined && before !== now)) {
			await refreshMaps(this.app, this.settings, sectorNote, mapsShowing(String(current.spacer_id)));
			await updateWorldTitles(this.app, this.settings, sectorNote);
		}
	}

	private warn(file: TFile, found: string[]): void {
		const message = found.join(" ");
		if (this.warned.get(file.path) === message) return;
		this.warned.set(file.path, message);
		if (message) new Notice(`${file.basename}: ${message}`, 15000);
	}
}
