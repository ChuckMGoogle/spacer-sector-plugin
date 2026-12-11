// Edit system: the star, its star kind and the event, set together.
import { Notice, type App, type TFile } from "obsidian";
import type { SpacerSettings } from "../settings";
import { starKinds, type StarKind } from "../model/generator";
import { starKindOf, systemPatch } from "../model/properties";
import { EditSystemModal } from "../ui/forms";
import { quietly } from "../vault/activity";
import { eventChoices } from "../vault/additions";
import type { PropertySync } from "../vault/property-sync";
import { sectorNoteOf, spacerType } from "./sector-notes";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function isSystemNoteInSector(app: App, file: TFile | null): file is TFile {
	return file !== null && spacerType(app, file) === "system" && sectorNoteOf(app, file) !== undefined;
}

export function editSystem(app: App, _settings: SpacerSettings, sync: PropertySync, file: TFile): void {
	const fm = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	const star = str(fm.star) || "Red Dwarf";
	const kind = str(fm.star_kind);
	const starKind: StarKind = starKindOf(star) ?? ((starKinds as readonly string[]).includes(kind) ? (kind as StarKind) : "red");

	new EditSystemModal(app, file.basename, { star, starKind, event: str(fm.event) || "None" }, { starKinds, events: eventChoices }, (form) => {
		void (async () => {
			try {
				const patch = systemPatch(form);
				const props: Record<string, unknown> = { ...fm, ...patch };
				await quietly(async () => {
					await sync.applyPatch(file, patch);
					await sync.sync(file, true, props);
				});
				new Notice(`${file.basename} updated.`);
			} catch (error) {
				new Notice(`Couldn't update ${file.basename}: ${error instanceof Error ? error.message : String(error)}`, 10000);
			}
		})();
	}).open();
}
