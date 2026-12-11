// Discover system here, Add system and Add orbit.
import { Notice, TFile, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { generateSystem } from "../model/generator";
import { parseSpacerId } from "../model/ids";
import {
	customOrbit,
	customSystem,
	nextOrbitNumber,
	planOrbit,
	planSystem,
	subsectorHexes,
	type AdditionContext,
	type Added,
} from "../vault/additions";
import { sectorHexNumber, type LocalHex } from "../model/coordinates";
import { joinPath } from "../vault/layout";
import type { PlannedNote } from "../vault/plan";
import { ancestor, createNotes } from "../vault/writer";
import { AddOrbitModal, AddSystemModal, HexPickerModal } from "../ui/forms";
import { readSectorContext, spacerType, type SectorContext } from "./sector-notes";
import { redrawFor } from "./rename";

export interface Addition {
	context: SectorContext;
	add: AdditionContext;
	basePath: string;
}

function namesIn(app: App, folder: string): Set<string> {
	return new Set(app.vault.getMarkdownFiles().filter((f) => f.parent?.path === folder).map((f) => f.basename));
}

export function additionFor(app: App, settings: SpacerSettings, file: TFile): Addition | undefined {
	const context = readSectorContext(app, file);
	if (!context) return undefined;
	const { sectorNote, root } = context;
	const seed = Number(app.metadataCache.getFileCache(sectorNote)?.frontmatter?.sector_seed ?? 0);
	const systemsFolder = joinPath(root, "Systems");
	const orbitsFolder = joinPath(root, "Orbits");
	return {
		context,
		basePath: joinPath(settings.basesFolder.trim() || root, `${sectorNote.basename}.base`),
		add: {
			sector: sectorNote.basename,
			sectorPath: sectorNote.path,
			seed,
			systemsFolder,
			orbitsFolder,
			mapsFolder: settings.mapsFolder.trim() || joinPath(root, "Maps"),
			systemNames: namesIn(app, systemsFolder),
			orbitNames: namesIn(app, orbitsFolder),
		},
	};
}

function emptyHexes(addition: Addition, subsector: string): LocalHex[] {
	const occupied = new Set(addition.context.notes.filter((n) => n.spacerType === "system").map((n) => n.spacerId));
	return subsectorHexes(subsector).filter((h) => !occupied.has(sectorHexNumber(h)));
}

export async function create(app: App, added: Added, ancestors: PlannedNote[], basePath: string): Promise<TFile | undefined> {
	if ("error" in added) {
		new Notice(added.error);
		return undefined;
	}
	try {
		const [first] = await createNotes(app, added.notes, ancestors, basePath);
		if (first) await app.workspace.getLeaf(false).openFile(first);
		return first;
	} catch (error) {
		new Notice(`Couldn't create the notes: ${error instanceof Error ? error.message : String(error)}`, 10000);
		return undefined;
	}
}

/** The subsector of a subsector note, if it is one. */
export function subsectorOf(app: App, file: TFile): string | undefined {
	if (spacerType(app, file) !== "subsector") return undefined;
	const id = String(app.metadataCache.getFileCache(file)?.frontmatter?.spacer_id ?? "");
	const parsed = (() => {
		try {
			return parseSpacerId(id);
		} catch {
			return undefined;
		}
	})();
	return parsed?.type === "subsector" ? parsed.subsector : undefined;
}

export const isSubsectorNote = (app: App, file: TFile | null): file is TFile => file !== null && subsectorOf(app, file) !== undefined;
export const isSystemNote = (app: App, file: TFile | null): file is TFile => file !== null && spacerType(app, file) === "system";

/** Discover system here: in the hex given (clicked on a map), or one picked from a list. */
export function discoverSystem(app: App, settings: SpacerSettings, file: TFile, at?: LocalHex): void {
	const subsector = subsectorOf(app, file);
	const addition = additionFor(app, settings, file);
	if (!subsector || !addition) return;
	const hexes = emptyHexes(addition, subsector);
	if (hexes.length === 0) {
		new Notice("Every hex in this subsector already has a system.");
		return;
	}
	const discover = (hex: LocalHex) => {
		const system = generateSystem();
		const added = planSystem(addition.add, file.path, hex, system, "discovered");
		const ancestors = [ancestor(addition.add.sectorPath), ancestor(file.path, addition.add.sectorPath)];
		void create(app, added, ancestors, addition.basePath).then(async (note) => {
			if (!note) return;
			new Notice(`Discovered ${note.basename}: ${system.star.name}, ${system.orbits.length} orbits.`);
			await redrawFor(app, settings, addition.context.sectorNote, sectorHexNumber(hex));
		});
	};
	if (at) {
		if (hexes.some((h) => sectorHexNumber(h) === sectorHexNumber(at))) discover(at);
		else new Notice(`${sectorHexNumber(at)} already has a system.`);
		return;
	}
	new HexPickerModal(app, hexes, discover).open();
}

/** Add system: in the hex given (clicked on a map), or one chosen in the form. */
export function addSystem(app: App, settings: SpacerSettings, file: TFile, at?: LocalHex): void {
	const subsector = subsectorOf(app, file);
	const addition = additionFor(app, settings, file);
	if (!subsector || !addition) return;
	const hexes = emptyHexes(addition, subsector);
	if (hexes.length === 0) {
		new Notice("Every hex in this subsector already has a system.");
		return;
	}
	const choices = at ? hexes.filter((h) => sectorHexNumber(h) === sectorHexNumber(at)) : hexes;
	if (choices.length === 0) {
		new Notice(`${sectorHexNumber(at as LocalHex)} already has a system.`);
		return;
	}
	new AddSystemModal(app, choices, (form) => {
		const added = planSystem(addition.add, file.path, form.hex, customSystem(form.star, form.event), "custom", form.name);
		const ancestors = [ancestor(addition.add.sectorPath), ancestor(file.path, addition.add.sectorPath)];
		void create(app, added, ancestors, addition.basePath).then(async (note) => {
			if (note) await redrawFor(app, settings, addition.context.sectorNote, sectorHexNumber(form.hex));
		});
	}).open();
}

export function addOrbit(app: App, settings: SpacerSettings, file: TFile): void {
	const addition = additionFor(app, settings, file);
	const fm = app.metadataCache.getFileCache(file)?.frontmatter;
	const hex = String(fm?.spacer_id ?? "");
	if (!addition || !/^\d{4}$/.test(hex)) return;
	const used = addition.context.notes
		.filter((n) => n.spacerType === "orbit" && n.spacerId.startsWith(`${hex}-`))
		.map((n) => Number(n.spacerId.split("-")[1]));
	const subsectorLink = app.metadataCache.getFileCache(file)?.frontmatterLinks?.find((l) => l.key === "subsector");
	const subsectorNote = subsectorLink ? app.metadataCache.getFirstLinkpathDest(subsectorLink.link, file.path) : null;

	new AddOrbitModal(app, file.basename, used, nextOrbitNumber(used), (form) => {
		const orbit = customOrbit({ number: form.number, kind: form.kind, worldType: form.worldType, civilization: form.civilization, feature: form.feature });
		const added = planOrbit(addition.add, { path: file.path, basename: file.basename, hex }, orbit, "custom", form.name);
		const sectorPath = addition.add.sectorPath;
		const ancestors = [ancestor(sectorPath)];
		if (subsectorNote) ancestors.push(ancestor(subsectorNote.path, sectorPath));
		ancestors.push(ancestor(file.path, subsectorNote?.path ?? sectorPath));
		void (async () => {
			const created = await create(app, added, ancestors, addition.basePath);
			if (!created) return;
			await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
				frontmatter.orbit_count = used.length + 1;
			});
			await redrawFor(app, settings, addition.context.sectorNote, `${hex}-${form.number}`);
		})();
	}).open();
}
