import { Menu, Notice, Plugin, normalizePath, type TFile } from "obsidian";
import { DEFAULT_SETTINGS, type SpacerSettings } from "./settings";
import { restoreSectorFile } from "./model/generator";
import { newSectorSeed } from "./model/random";
import { explorationOf } from "./model/exploration";
import { applyMerge, mergeRenameSteps } from "./vault/apply-merge";
import { countLinkUpdates } from "./vault/rename";
import { DifferentSectorError, planMerge } from "./vault/merge";
import { findSectorNote, readSector } from "./vault/reader";
import type { SectorPlan } from "./vault/plan";
import { planGeneratedSector, planImportedSector } from "./vault/sources";
import { writePlan } from "./vault/writer";
import { refreshMaps } from "./vault/maps";
import { updateWorldTitles } from "./vault/world-maps";
import { ALL_MAPS } from "./render/targets";
import { canRegenerate, generateAllMaps, generateMap, hasOwnMap, regenerateMap } from "./commands/maps";
import { addOrbit, addSystem, discoverSystem, isSubsectorNote, isSystemNote } from "./commands/additions";
import { createRenameListener, renameCurrentNote, renameSector } from "./commands/rename";
import { sectorNoteOf, spacerType } from "./commands/sector-notes";
import { confirmLinkUpdates } from "./ui/link-updates";
import { editOrbit, isOrbitNote } from "./commands/edit-orbit";
import { addMoon, addStation, canHoldMoons, canRollMoons, isPlanetNote, rollMoonsFor } from "./commands/moons";
import { editSystem, isSystemNoteInSector } from "./commands/edit-system";
import { canExploreAll, canExploreHex, exploreAll, exploreHex } from "./commands/explore";
import { isQuiet, quietly } from "./vault/activity";
import { PropertySync } from "./vault/property-sync";
import { createDeleteListener } from "./vault/deletions";
import { isRenaming } from "./vault/rename";
import { ImportFileModal, SectorOptionsModal, choose } from "./ui/modals";
import { countMapLinkUpdates, moveMaps, planMapMoves } from "./vault/move-maps";
import { SpacerSettingTab } from "./ui/settings-tab";
import { registerBreadcrumbClicks, registerBreadcrumbTidying } from "./ui/breadcrumbs";
import { registerMapClicks } from "./ui/map-clicks";

interface Action {
	id: string;
	name: string;
	icon: string;
	/** Menu items are grouped, with separators between groups. */
	group: "sector" | "play" | "maps" | "note";
	isAvailable: (file: TFile | null) => boolean;
	run: (file: TFile | null) => void;
}

export default class LonerSpacerSectorPlugin extends Plugin {
	settings: SpacerSettings = { ...DEFAULT_SETTINGS };
	private sync!: PropertySync;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.sync = new PropertySync(this.app, this.settings);
		this.addSettingTab(new SpacerSettingTab(this.app, this));

		const actions = this.actions();
		for (const action of actions) {
			this.addCommand({
				id: action.id,
				name: action.name,
				icon: action.icon,
				checkCallback: (checking) => {
					const file = this.app.workspace.getActiveFile();
					if (!action.isAvailable(file)) return false;
					if (!checking) action.run(file);
					return true;
				},
			});
		}

		this.addRibbonIcon("orbit", "LonerRPG Spacer Sector", (event) => {
			const file = this.app.workspace.getActiveFile();
			const menu = new Menu();
			let group: Action["group"] | undefined;
			for (const action of actions) {
				if (!action.isAvailable(file)) continue;
				if (group !== undefined && action.group !== group) menu.addSeparator();
				group = action.group;
				menu.addItem((item) => item.setTitle(action.name).setIcon(action.icon).onClick(() => action.run(file)));
			}
			menu.showAtMouseEvent(event);
		});

		registerBreadcrumbClicks(this);
		registerBreadcrumbTidying(this);
		registerMapClicks(this, this.settings, {
			exploreHex: (note, at) => exploreHex(this.app, this.settings, note, at),
			discoverSystem: (note, at) => discoverSystem(this.app, this.settings, note, at),
			addSystem: (note, at) => addSystem(this.app, this.settings, note, at),
			addMoon: (note) => addMoon(this.app, this.settings, note),
			canAddMoon: (note) => canHoldMoons(this.app, note),
			addStation: (note) => addStation(this.app, this.settings, note),
			rollMoons: { isAvailable: (note) => canRollMoons(this.app, note), run: (note) => rollMoonsFor(this.app, this.settings, note) },
		});

		this.app.workspace.onLayoutReady(() => {
			this.registerEvent(this.app.vault.on("rename", createRenameListener(this.app, this.settings)));
			this.registerEvent(this.app.metadataCache.on("deleted", createDeleteListener(this.app, this.settings)));
			this.registerPropertySync();
		});
	}

	/** After a hand edit to a note's properties, keeps the note and its maps consistent. */
	private registerPropertySync(): void {
		this.sync.prime();
		const timers = new Map<string, number>();
		this.register(() => timers.forEach((t) => window.clearTimeout(t)));
		this.registerEvent(
			this.app.metadataCache.on("changed", (file, _data, cache) => {
				if (isQuiet() || isRenaming() || typeof cache.frontmatter?.spacer_type !== "string") return;
				window.clearTimeout(timers.get(file.path));
				timers.set(
					file.path,
					window.setTimeout(() => {
						timers.delete(file.path);
						this.sync.sync(file).catch((error: unknown) => new Notice(`Couldn't update ${file.basename}: ${error instanceof Error ? error.message : String(error)}`, 10000));
					}, 800),
				);
			}),
		);
	}

	/** Everything the plugin offers, for the command palette and the ribbon menu. */
	private actions(): Action[] {
		const inSector = (file: TFile | null): file is TFile => file !== null && sectorNoteOf(this.app, file) !== undefined;
		return [
			{
				id: "generate-sector",
				name: "Generate new sector",
				icon: "dices",
				group: "sector",
				isAvailable: () => true,
				run: () =>
					new SectorOptionsModal(this.app, "Generate new sector", true, ({ name, threshold, start }) => {
						void this.createSector(() => planGeneratedSector(name, threshold, newSectorSeed(), this.settings, start));
					}).open(),
			},
			{
				id: "import-sector",
				name: "Import sector JSON",
				icon: "file-input",
				group: "sector",
				isAvailable: () => true,
				run: () => this.importSector(),
			},
			{
				id: "explore-hex",
				name: "Explore hex",
				icon: "compass",
				group: "play",
				isAvailable: (file) => canExploreHex(this.app, file),
				run: (file) => file && exploreHex(this.app, this.settings, file),
			},
			{
				id: "explore-all",
				name: "Explore all",
				icon: "scan-eye",
				group: "play",
				isAvailable: (file) => canExploreAll(this.app, file),
				run: (file) => file && void exploreAll(this.app, this.settings, file),
			},
			{
				id: "discover-system",
				name: "Discover system here",
				icon: "telescope",
				group: "play",
				isAvailable: (file) => isSubsectorNote(this.app, file),
				run: (file) => file && discoverSystem(this.app, this.settings, file),
			},
			{
				id: "add-system",
				name: "Add system",
				icon: "sun",
				group: "play",
				isAvailable: (file) => isSubsectorNote(this.app, file),
				run: (file) => file && addSystem(this.app, this.settings, file),
			},
			{
				id: "add-orbit",
				name: "Add orbit",
				icon: "circle-plus",
				group: "play",
				isAvailable: (file) => isSystemNote(this.app, file),
				run: (file) => file && addOrbit(this.app, this.settings, file),
			},
			{
				id: "roll-moons",
				name: "Roll moons",
				icon: "dices",
				group: "play",
				isAvailable: (file) => canRollMoons(this.app, file),
				run: (file) => file && rollMoonsFor(this.app, this.settings, file),
			},
			{
				id: "add-moon",
				name: "Add moon",
				icon: "moon",
				group: "play",
				isAvailable: (file) => canHoldMoons(this.app, file),
				run: (file) => file && addMoon(this.app, this.settings, file),
			},
			{
				id: "add-station",
				name: "Add station",
				icon: "satellite",
				group: "play",
				isAvailable: (file) => isPlanetNote(this.app, file),
				run: (file) => file && addStation(this.app, this.settings, file),
			},
			{
				id: "edit-system",
				name: "Edit system",
				icon: "settings-2",
				group: "note",
				isAvailable: (file) => isSystemNoteInSector(this.app, file),
				run: (file) => file && editSystem(this.app, this.settings, this.sync, file),
			},
			{
				id: "edit-orbit",
				name: "Edit orbit",
				icon: "settings-2",
				group: "note",
				isAvailable: (file) => isOrbitNote(this.app, file),
				run: (file) => file && editOrbit(this.app, this.settings, this.sync, file),
			},
			{
				id: "generate-map",
				name: "Generate map",
				icon: "map",
				group: "maps",
				isAvailable: (file) => hasOwnMap(this.app, file),
				run: (file) => file && void generateMap(this.app, this.settings, file),
			},
			{
				id: "regenerate-map",
				name: "Regenerate map",
				icon: "refresh-cw",
				group: "maps",
				isAvailable: (file) => canRegenerate(this.app, this.settings, file),
				run: (file) => file && void regenerateMap(this.app, this.settings, file),
			},
			{
				id: "generate-all-maps",
				name: "Generate all maps",
				icon: "map-plus",
				group: "maps",
				isAvailable: inSector,
				run: (file) => file && void generateAllMaps(this.app, this.settings, file),
			},
			{
				id: "rename",
				name: "Rename",
				icon: "pencil",
				group: "note",
				isAvailable: (file) => file !== null && spacerType(this.app, file) !== undefined && inSector(file),
				run: (file) => file && renameCurrentNote(this.app, this.settings, file),
			},
			{
				id: "rename-sector",
				name: "Rename sector",
				icon: "pencil-line",
				group: "note",
				isAvailable: inSector,
				run: (file) => file && renameSector(this.app, this.settings, file),
			},
		];
	}

	private importSector(): void {
		new ImportFileModal(
			this.app,
			this.settings.importFolder,
			(text, fileName) => {
				let file: unknown;
				try {
					file = JSON.parse(text);
				} catch {
					new Notice("That file isn't valid JSON.");
					return;
				}
				new SectorOptionsModal(this.app, "Import sector", false, ({ name, start }) => {
					if (findSectorNote(this.app, this.settings, name)) void this.mergeIntoSector(file, fileName, name);
					else void this.createSector(() => planImportedSector(file, name, newSectorSeed(), this.settings, start === "live" ? "full" : start));
				}).open();
			},
			(error) => new Notice(`Couldn't read the file: ${String(error)}`),
		).open();
	}

	/** Imports into an existing sector: fills gaps and writes a report note. */
	private async mergeIntoSector(file: unknown, fileName: string, name: string): Promise<void> {
		const fail = (error: unknown) => {
			const message = error instanceof Error ? error.message : String(error);
			new Notice(error instanceof DifferentSectorError ? `Import refused. ${message}` : `Couldn't import: ${message}`, 15000);
		};

		let sector: Awaited<ReturnType<typeof readSector>>;
		let plan: ReturnType<typeof planMerge>;
		const reading = new Notice(`Reading sector ${name}…`, 0);
		try {
			const { sector: subsectors, sectorThreshold } = restoreSectorFile(file);
			sector = await readSector(this.app, this.settings, name);
			if (!sector) throw new Error(`Sector ${name} wasn't found.`);
			if (explorationOf(this.app.metadataCache.getFileCache(sector.sectorNote)?.frontmatter)) {
				throw new Error(`${sector.name} is explored hex by hex, so an import can't fill it in. To use this file, import it as a new sector and choose Rolled, revealed as explored.`);
			}
			plan = planMerge({ sector: sector.name, subsectors, threshold: sectorThreshold }, sector.notes);
		} catch (error) {
			fail(error);
			return;
		} finally {
			reading.hide();
		}

		if (!(await confirmLinkUpdates(this.app, countLinkUpdates(this.app, mergeRenameSteps(this.app, plan), sector.root)))) {
			new Notice("Import cancelled. Nothing was changed.");
			return;
		}

		const progress = new Notice(`Importing into sector ${sector.name}…`, 0);
		try {
			const report = await quietly(() => applyMerge(this.app, sector, plan, fileName));
			progress.setMessage(`Redrawing maps of ${sector.name}…`);
			await refreshMaps(this.app, this.settings, sector.sectorNote, ALL_MAPS);
			await updateWorldTitles(this.app, this.settings, sector.sectorNote);
			new Notice(
				`Imported into ${sector.name}: ${plan.applied.length} change${plan.applied.length === 1 ? "" : "s"}, ${plan.differences.length} difference${plan.differences.length === 1 ? "" : "s"} left unchanged. See the report.`,
				10000,
			);
			await this.app.workspace.getLeaf(false).openFile(report);
		} catch (error) {
			fail(error);
		} finally {
			progress.hide();
		}
	}

	private async createSector(makePlan: () => SectorPlan): Promise<void> {
		let plan: SectorPlan;
		try {
			plan = makePlan();
		} catch (error) {
			new Notice(error instanceof Error ? error.message : String(error));
			return;
		}
		const progress = new Notice(`Creating sector ${plan.sector}…`, 0);
		try {
			await quietly(() => writePlan(this.app, plan, ({ done, total }) => progress.setMessage(`Creating sector ${plan.sector}: ${done} of ${total} notes`)));
			progress.hide();
			new Notice(`Sector ${plan.sector} created: ${plan.notes.length} notes.`);
			for (const warning of plan.warnings) new Notice(warning, 10000);
			const sectorNote = plan.notes.find((n) => n.spacerType === "sector");
			if (sectorNote) await this.app.workspace.openLinkText(normalizePath(sectorNote.path), "", false);
		} catch (error) {
			progress.hide();
			new Notice(`Couldn't create the sector: ${error instanceof Error ? error.message : String(error)}`, 10000);
		}
	}

	/**
	 * Changes the Maps folder setting, offering to move every sector's map
	 * files there. False when the user cancels, which keeps the old setting.
	 */
	async changeMapsFolder(value: string): Promise<boolean> {
		const next = value.trim();
		if (next === this.settings.mapsFolder) return true;
		const moves = planMapMoves(this.app, this.settings, { ...this.settings, mapsFolder: next });
		if (moves.length > 0) {
			const files = moves.reduce((n, m) => n + m.files.length, 0);
			const sectors = moves.length === 1 ? `sector ${moves[0]?.sector ?? ""}` : `${moves.length} sectors`;
			const where = next ? `“${next}”` : "each sector's own Maps folder";
			const choice = await choose(
				this.app,
				"Move the existing maps?",
				`The ${files} map files of ${sectors} are in the current maps folder. Move them to ${where}? The map embeds and map properties in your notes follow them.\n\nIf you don't move them, the plugin draws maps in the new folder from now on, while your notes still show the old files.`,
				[
					{ value: "move", label: "Move maps", cta: true },
					{ value: "keep", label: "Don't move" },
					{ value: "cancel", label: "Cancel" },
				],
			);
			if (choice === undefined || choice === "cancel") return false;
			if (choice === "move") {
				if (!(await confirmLinkUpdates(this.app, countMapLinkUpdates(this.app, moves)))) return false;
				const progress = new Notice(`Moving ${files} map files…`, 0);
				try {
					const result = await quietly(() => moveMaps(this.app, moves, (sector, p) =>
							progress.setMessage(p.stage === "renaming" ? `Moving the maps of ${sector}: ${p.done} of ${p.total}` : `Updating map links in ${sector}: ${p.done} of ${p.total} notes`),
						));
					new Notice(
						`Moved ${result.moved} map files to ${where}.${result.skipped.length > 0 ? ` ${result.skipped.length} were left where they were, because the new folder already has a file of the same name: ${result.skipped.join(", ")}` : ""}`,
						result.skipped.length > 0 ? 20000 : 5000,
					);
				} catch (error) {
					new Notice(`Couldn't move the maps: ${error instanceof Error ? error.message : String(error)}. The setting wasn't changed.`, 15000);
					return false;
				} finally {
					progress.hide();
				}
			}
		}
		this.settings.mapsFolder = next;
		await this.saveSettings();
		return true;
	}

	async loadSettings(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<SpacerSettings> | null) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
