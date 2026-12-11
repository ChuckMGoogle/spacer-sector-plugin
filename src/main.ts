import { Notice, Plugin, normalizePath } from "obsidian";
import { DEFAULT_SETTINGS, type SpacerSettings } from "./settings";
import { newSectorSeed } from "./model/random";
import type { SectorPlan } from "./vault/plan";
import { planGeneratedSector, planImportedSector } from "./vault/sources";
import { writePlan } from "./vault/writer";
import { ImportFileModal, SectorOptionsModal } from "./ui/modals";
import { SpacerSettingTab } from "./ui/settings-tab";

export default class LonerSpacerSectorPlugin extends Plugin {
	settings: SpacerSettings = { ...DEFAULT_SETTINGS };

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new SpacerSettingTab(this.app, this));

		this.addCommand({
			id: "generate-sector",
			name: "Generate new sector",
			callback: () => {
				new SectorOptionsModal(this.app, "Generate new sector", true, ({ name, threshold }) => {
					void this.createSector(() => planGeneratedSector(name, threshold, newSectorSeed(), this.settings));
				}).open();
			},
		});

		this.addCommand({
			id: "import-sector",
			name: "Import sector JSON",
			callback: () => {
				new ImportFileModal(
					this.app,
					this.settings.importFolder,
					(text) => {
						let file: unknown;
						try {
							file = JSON.parse(text);
						} catch {
							new Notice("That file isn't valid JSON.");
							return;
						}
						new SectorOptionsModal(this.app, "Import sector", false, ({ name }) => {
							void this.createSector(() => planImportedSector(file, name, newSectorSeed(), this.settings));
						}).open();
					},
					(error) => new Notice(`Couldn't read the file: ${String(error)}`),
				).open();
			},
		});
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
			await writePlan(this.app, plan, ({ done, total }) => progress.setMessage(`Creating sector ${plan.sector}: ${done} of ${total} notes`));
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

	async loadSettings(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...((await this.loadData()) as Partial<SpacerSettings> | null) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
