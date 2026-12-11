// Edit orbit: kind, world type, size, civilization and feature, set together.
import { Notice, type App, type TFile } from "obsidian";
import type { SpacerSettings } from "../settings";
import { orbitKinds, type OrbitKind } from "../model/generator";
import { MAX_SIZE, civilizations, defaultWorldType, features, isOrbitKind, orbitPatch, sizeOf, worldTypes } from "../model/properties";
import { hasWorldMap, rollBodyScale } from "../model/worlds";
import { EditOrbitModal } from "../ui/forms";
import { quietly } from "../vault/activity";
import type { PropertySync } from "../vault/property-sync";
import { drawWorldMap, existingWorldMap } from "../vault/world-maps";
import { sectorNoteOf, spacerType } from "./sector-notes";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function isOrbitNote(app: App, file: TFile | null): file is TFile {
	return file !== null && spacerType(app, file) === "orbit" && sectorNoteOf(app, file) !== undefined;
}

export function editOrbit(app: App, settings: SpacerSettings, sync: PropertySync, file: TFile): void {
	const sectorNote = sectorNoteOf(app, file);
	const fm = app.metadataCache.getFileCache(file)?.frontmatter ?? {};
	if (!sectorNote) return;

	// A world type typed into kind is read as what was meant.
	const rawKind = str(fm.kind);
	const kind: OrbitKind = isOrbitKind(rawKind) ? rawKind : "rocky";
	const worldType = str(fm.world_type) || (worldTypes.includes(rawKind) ? rawKind : defaultWorldType(kind) ?? "");
	const seed = Number(app.metadataCache.getFileCache(sectorNote)?.frontmatter?.sector_seed);
	const size = sizeOf(fm) ?? rollBodyScale(hasWorldMap(kind) ? kind : "rocky", Number.isFinite(seed) ? seed : 0, String(fm.spacer_id))?.size ?? 4;

	new EditOrbitModal(
		app,
		file.basename,
		{ kind, worldType, size, civilization: str(fm.civilization), feature: str(fm.feature) },
		existingWorldMap(app, settings, sectorNote, file) !== undefined,
		{ kinds: orbitKinds, worldTypes, civilizations, features, maxSize: MAX_SIZE, mapped: hasWorldMap, defaultWorldType: (k) => defaultWorldType(k) },
		(form) => {
			void (async () => {
				try {
					const patch = orbitPatch(form, fm);
					const props: Record<string, unknown> = { ...fm };
					for (const [key, value] of Object.entries(patch)) {
						if (value === undefined) delete props[key];
						else props[key] = value;
					}
					await quietly(async () => {
						await sync.applyPatch(file, patch);
						await sync.sync(file, true, props);
						if (form.drawMap && hasWorldMap(form.kind)) await drawWorldMap(app, settings, sectorNote, file, true, props);
					});
					new Notice(`${file.basename} updated.`);
				} catch (error) {
					new Notice(`Couldn't update ${file.basename}: ${error instanceof Error ? error.message : String(error)}`, 10000);
				}
			})();
		},
	).open();
}
