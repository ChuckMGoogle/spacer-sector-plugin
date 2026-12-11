// Explore hex and Explore all, for sectors explored hex by hex.
import { Notice, TFile, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { sectorHexNumber, type LocalHex } from "../model/coordinates";
import { emptyHexesOf, explorationOf, revealHex, rollOccupancy, type Exploration } from "../model/exploration";
import { generateSystem, type StarSystem } from "../model/generator";
import type { Origin } from "../model/types";
import { ALL_MAPS } from "../render/targets";
import { HexPickerModal } from "../ui/forms";
import { confirm } from "../ui/modals";
import { quietly } from "../vault/activity";
import { planSystem, subsectorHexes } from "../vault/additions";
import { contentsPath, markEmpty, readContents } from "../vault/exploration";
import { refreshMaps } from "../vault/maps";
import type { PlannedNote } from "../vault/plan";
import { ancestor, createNotes } from "../vault/writer";
import { additionFor, create, subsectorOf, type Addition } from "./additions";
import { redrawFor } from "./rename";
import { sectorNoteOf, spacerType } from "./sector-notes";

const DEFAULT_THRESHOLD = 6;

function frontmatter(app: App, file: TFile): Record<string, unknown> {
	return (app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined) ?? {};
}

function explorationOfNote(app: App, file: TFile | null): Exploration | undefined {
	const sectorNote = file ? sectorNoteOf(app, file) : undefined;
	return sectorNote ? explorationOf(frontmatter(app, sectorNote)) : undefined;
}

/** True for a subsector note of a sector explored hex by hex. */
export function canExploreHex(app: App, file: TFile | null): file is TFile {
	return file !== null && subsectorOf(app, file) !== undefined && explorationOfNote(app, file) !== undefined;
}

/** True for any note of a revealed sector: Explore all creates the rest of its notes. */
export function canExploreAll(app: App, file: TFile | null): file is TFile {
	return file !== null && spacerType(app, file) === "sector" && explorationOfNote(app, file) === "revealed";
}

/** Hexes of a subsector neither holding a system nor found empty. */
function unexploredHexes(app: App, addition: Addition, subsectorNote: TFile, subsector: string): LocalHex[] {
	const systems = new Set(addition.context.notes.filter((n) => n.spacerType === "system").map((n) => n.spacerId));
	const empty = new Set(emptyHexesOf(frontmatter(app, subsectorNote)));
	return subsectorHexes(subsector).filter((h) => {
		const hex = sectorHexNumber(h);
		return !systems.has(hex) && !empty.has(hex);
	});
}

const originOf = (app: App, sectorNote: TFile): Origin => (frontmatter(app, sectorNote).origin === "imported" ? "imported" : "generated");

/** Explore hex: the hex given (clicked on a map), or one picked from a list. */
export function exploreHex(app: App, settings: SpacerSettings, file: TFile, at?: LocalHex): void {
	const subsector = subsectorOf(app, file);
	const addition = additionFor(app, settings, file);
	const exploration = explorationOfNote(app, file);
	if (!subsector || !addition || !exploration) return;
	const hexes = unexploredHexes(app, addition, file, subsector);
	if (hexes.length === 0) {
		new Notice("Every hex in this subsector has been explored.");
		return;
	}
	const { sectorNote, root } = addition.context;

	const explore = (local: LocalHex) => {
		void (async () => {
			try {
				const hex = sectorHexNumber(local);
				let system: StarSystem | undefined;
				let notes: string | undefined;
				let origin: Origin;
				let nothing: string;
				if (exploration === "revealed") {
					({ system, notes } = revealHex(await readContents(app, root), local));
					origin = originOf(app, sectorNote);
					nothing = `${hex}: nothing there.`;
				} else {
					const threshold = Number(frontmatter(app, sectorNote).threshold) || DEFAULT_THRESHOLD;
					const { roll, occupied } = rollOccupancy(Math.random, threshold);
					if (occupied) system = generateSystem();
					origin = "discovered";
					nothing = `${hex}: nothing there. Rolled ${roll}; a system needs ${threshold}${threshold < 6 ? "+" : ""}.`;
				}

				if (!system) {
					await quietly(() => markEmpty(app, file, local, notes));
					await redrawFor(app, settings, sectorNote, hex);
					new Notice(nothing);
					return;
				}
				const added = planSystem(addition.add, file.path, local, system, origin, { wantedName: system.name ?? "", ...(notes ? { notes } : {}), fallBack: true });
				const ancestors = [ancestor(addition.add.sectorPath), ancestor(file.path, addition.add.sectorPath)];
				const note = await create(app, added, ancestors, addition.basePath);
				if (!note) return;
				new Notice(`${hex}: ${note.basename}, ${system.star.name}, ${system.orbits.length} orbit${system.orbits.length === 1 ? "" : "s"}.`);
				await redrawFor(app, settings, sectorNote, hex);
			} catch (error) {
				new Notice(`Couldn't explore the hex: ${error instanceof Error ? error.message : String(error)}`, 10000);
			}
		})();
	};
	if (at) {
		if (hexes.some((h) => sectorHexNumber(h) === sectorHexNumber(at))) explore(at);
		else new Notice(`${sectorHexNumber(at)} has been explored.`);
		return;
	}
	const picker = new HexPickerModal(app, hexes, explore);
	picker.setPlaceholder("Choose a hex to explore");
	picker.open();
}

/** Creates every note a revealed sector still holds back, making it a fully rolled sector. */
export async function exploreAll(app: App, settings: SpacerSettings, file: TFile): Promise<void> {
	const addition = additionFor(app, settings, file);
	if (!addition) return;
	const { sectorNote, root, notes } = addition.context;
	let contents;
	try {
		contents = await readContents(app, root);
	} catch (error) {
		new Notice(error instanceof Error ? error.message : String(error), 10000);
		return;
	}

	const subsectorNotes = new Map<string, TFile>();
	for (const n of notes) {
		const f = app.vault.getAbstractFileByPath(n.path);
		if (n.spacerType === "subsector" && f instanceof TFile) subsectorNotes.set(n.spacerId, f);
	}
	const systems = new Set(notes.filter((n) => n.spacerType === "system").map((n) => n.spacerId));
	const empty = new Set([...subsectorNotes.values()].flatMap((f) => emptyHexesOf(frontmatter(app, f))));

	const toCreate: { local: LocalHex; system: StarSystem; notes?: string }[] = [];
	const locationNotes: { local: LocalHex; notes: string }[] = [];
	for (const subsector of contents) {
		for (const location of subsector.locations) {
			const local = { subsector: subsector.id, x: location.x, y: location.y };
			const hex = sectorHexNumber(local);
			if (systems.has(hex) || empty.has(hex)) continue;
			const { system, notes: text } = revealHex(contents, local);
			if (system) toCreate.push({ local, system, ...(text ? { notes: text } : {}) });
			else if (text) locationNotes.push({ local, notes: text });
		}
	}

	const orbitCount = toCreate.reduce((n, s) => n + s.system.orbits.length, 0);
	const ok = await confirm(
		app,
		`Explore all of ${sectorNote.basename}?`,
		`Creates the notes of the ${toCreate.length} systems and ${orbitCount} orbits not yet explored, and makes ${sectorNote.basename} a fully rolled sector. Explore hex won't be offered for it any more.`,
		"Explore all",
	);
	if (!ok) return;

	const progress = new Notice(`Exploring ${sectorNote.basename}…`, 0);
	try {
		await quietly(async () => {
			const origin = originOf(app, sectorNote);
			// Names taken so far, including those planned in this run.
			const add = { ...addition.add, systemNames: new Set(addition.add.systemNames), orbitNames: new Set(addition.add.orbitNames) };
			const planned: PlannedNote[] = [];
			const ancestors = [ancestor(add.sectorPath)];
			for (const f of subsectorNotes.values()) ancestors.push(ancestor(f.path, add.sectorPath));
			for (const { local, system, notes: text } of toCreate) {
				const subsectorNote = subsectorNotes.get(local.subsector);
				if (!subsectorNote) continue;
				const added = planSystem(add, subsectorNote.path, local, system, origin, { wantedName: system.name ?? "", ...(text ? { notes: text } : {}), fallBack: true });
				if ("error" in added) throw new Error(added.error);
				for (const n of added.notes) (n.spacerType === "system" ? add.systemNames : add.orbitNames).add(n.basename);
				planned.push(...added.notes);
			}
			progress.setMessage(`Exploring ${sectorNote.basename}: creating ${planned.length} notes…`);
			await createNotes(app, planned, ancestors, addition.basePath);

			for (const { local, notes: text } of locationNotes) {
				const subsectorNote = subsectorNotes.get(local.subsector);
				if (subsectorNote) await markEmpty(app, subsectorNote, local, text);
			}
			for (const f of subsectorNotes.values()) {
				await app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
					delete fm.empty_hexes;
				});
			}
			await app.fileManager.processFrontMatter(sectorNote, (fm: Record<string, unknown>) => {
				delete fm.exploration;
			});
			const contentsFile = app.vault.getAbstractFileByPath(contentsPath(root));
			if (contentsFile) await app.fileManager.trashFile(contentsFile);

			progress.setMessage(`Drawing the maps of ${sectorNote.basename}…`);
			await refreshMaps(app, settings, sectorNote, ALL_MAPS);
		});
		new Notice(`${sectorNote.basename} explored: ${toCreate.length} systems and ${orbitCount} orbits added.`);
	} catch (error) {
		new Notice(`Couldn't finish exploring: ${error instanceof Error ? error.message : String(error)}`, 15000);
	} finally {
		progress.hide();
	}
}
