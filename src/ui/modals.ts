import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile } from "obsidian";
import { SECTOR_STARTS, type SectorStart } from "../model/exploration";

export interface SectorOptions {
	name: string;
	threshold: number;
	start: SectorStart;
}

/** Asks for a sector name and, when generating, the system threshold. */
export class SectorOptionsModal extends Modal {
	private name = "";
	private threshold = 6;
	private start: SectorStart = "full";
	private submitted = false;

	constructor(
		app: App,
		private readonly heading: string,
		private readonly askThreshold: boolean,
		private readonly onSubmit: (options: SectorOptions) => void,
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		this.setTitle(this.heading);

		new Setting(contentEl)
			.setName("Sector name")
			.setDesc(
				this.askThreshold
					? "Used for the sector's folder and note, and in placeholder names."
					: "A new name creates the sector. The name of an existing sector fills its gaps: names where it still has placeholders, and empty notes.",
			)
			.addText((text) => {
				text.setPlaceholder("Alpha").onChange((value) => (this.name = value));
				text.inputEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter") this.submit();
				});
				window.setTimeout(() => text.inputEl.focus(), 0);
			});

		if (this.askThreshold) {
			new Setting(contentEl)
				.setName("System threshold")
				.setDesc("A hex holds a system when its d6 roll is at least this. 6 gives about one hex in six.")
				.addDropdown((dropdown) => {
					for (let t = 1; t <= 6; t++) dropdown.addOption(String(t), `${t}${t < 6 ? "+" : ""}`);
					dropdown.setValue(String(this.threshold)).onChange((value) => (this.threshold = Number(value)));
				});
		}

		// Importing has no live start: the file is already rolled.
		const starts = SECTOR_STARTS.filter((s) => this.askThreshold || s.value !== "live");
		const startSetting = new Setting(contentEl).setName("Start").setDesc(starts[0]?.description ?? "");
		startSetting.addDropdown((dropdown) => {
			for (const s of starts) dropdown.addOption(s.value, s.label);
			dropdown.setValue(this.start).onChange((value) => {
				this.start = value as SectorStart;
				startSetting.setDesc(starts.find((s) => s.value === value)?.description ?? "");
			});
		});
		if (!this.askThreshold) contentEl.createEl("p", { cls: "setting-item-description", text: "Start applies to a new sector only." });

		new Setting(contentEl).addButton((button) =>
			button
				.setButtonText(this.askThreshold ? "Create" : "Import")
				.setCta()
				.onClick(() => this.submit()),
		);
	}

	private submit(): void {
		if (this.submitted || !this.name.trim()) return;
		this.submitted = true;
		this.close();
		this.onSubmit({ name: this.name.trim(), threshold: this.threshold, start: this.start });
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

const OUTSIDE = "Choose a file outside the vault…";

/** Picks a JSON export: one in the vault (under the import folder, if set), or any file through the system picker. */
export class ImportFileModal extends FuzzySuggestModal<TFile | typeof OUTSIDE> {
	constructor(
		app: App,
		private readonly importFolder: string,
		private readonly onPick: (text: string, fileName: string) => void,
		private readonly onError: (error: unknown) => void,
	) {
		super(app);
		this.setPlaceholder("Choose a sector JSON export");
	}

	getItems(): (TFile | typeof OUTSIDE)[] {
		const folder = this.importFolder.replace(/^\/+|\/+$/g, "");
		const files = this.app.vault
			.getFiles()
			.filter((f) => f.extension === "json" && !f.path.startsWith(`${this.app.vault.configDir}/`))
			.filter((f) => !folder || f.path.startsWith(`${folder}/`))
			.sort((a, b) => a.path.localeCompare(b.path));
		return [OUTSIDE, ...files];
	}

	getItemText(item: TFile | typeof OUTSIDE): string {
		return item === OUTSIDE ? OUTSIDE : item.path;
	}

	onChooseItem(item: TFile | typeof OUTSIDE): void {
		if (item !== OUTSIDE) {
			this.app.vault.cachedRead(item).then(
				(text) => this.onPick(text, item.name),
				(error: unknown) => this.onError(error),
			);
			return;
		}
		const input = document.createElement("input");
		input.type = "file";
		input.accept = ".json,application/json";
		input.addEventListener("change", () => {
			const file = input.files?.[0];
			if (!file) return;
			file.text().then(
				(text) => this.onPick(text, file.name),
				(error: unknown) => this.onError(error),
			);
		});
		input.click();
	}
}

export interface NameModalOptions {
	title: string;
	description: string;
	value: string;
	placeholder: string;
	button: string;
	allowEmpty: boolean;
	onSubmit: (name: string) => void | Promise<void>;
}

/** Asks for a name. */
export class NameModal extends Modal {
	private value: string;
	private submitted = false;

	constructor(
		app: App,
		private readonly options: NameModalOptions,
	) {
		super(app);
		this.value = options.value;
	}

	onOpen(): void {
		this.setTitle(this.options.title);
		new Setting(this.contentEl)
			.setName("Name")
			.setDesc(this.options.description)
			.addText((text) => {
				text.setPlaceholder(this.options.placeholder).setValue(this.value).onChange((v) => (this.value = v));
				text.inputEl.addEventListener("keydown", (event) => {
					if (event.key === "Enter") this.submit();
				});
				window.setTimeout(() => {
					text.inputEl.focus();
					text.inputEl.select();
				}, 0);
			});
		new Setting(this.contentEl).addButton((b) => b.setButtonText(this.options.button).setCta().onClick(() => this.submit()));
	}

	private submit(): void {
		if (this.submitted || (!this.options.allowEmpty && !this.value.trim())) return;
		this.submitted = true;
		this.close();
		void Promise.resolve(this.options.onSubmit(this.value)).catch((error: unknown) =>
			new Notice(`Couldn't rename: ${error instanceof Error ? error.message : String(error)}`, 10000),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Asks before doing something that can't be undone. */
export function confirm(app: App, title: string, message: string, button: string): Promise<boolean> {
	return new Promise((resolve) => {
		let answered = false;
		const modal = new (class extends Modal {
			onOpen(): void {
				this.setTitle(title);
				this.contentEl.createEl("p", { text: message });
				new Setting(this.contentEl)
					.addButton((b) =>
						b
							.setButtonText(button)
							.setWarning()
							.onClick(() => {
								answered = true;
								resolve(true);
								this.close();
							}),
					)
					.addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()));
			}
			onClose(): void {
				this.contentEl.empty();
				if (!answered) resolve(false);
			}
		})(app);
		modal.open();
	});
}

/** Asks which of several things to do. Resolves to the chosen value, or undefined when dismissed. */
export function choose<T extends string>(app: App, title: string, message: string, choices: readonly { value: T; label: string; cta?: boolean }[]): Promise<T | undefined> {
	return new Promise((resolve) => {
		let answer: T | undefined;
		const modal = new (class extends Modal {
			onOpen(): void {
				this.setTitle(title);
				for (const paragraph of message.split("\n\n")) this.contentEl.createEl("p", { text: paragraph });
				const buttons = new Setting(this.contentEl);
				for (const choice of choices) {
					buttons.addButton((b) => {
						b.setButtonText(choice.label).onClick(() => {
							answer = choice.value;
							this.close();
						});
						if (choice.cta) b.setCta();
					});
				}
			}
			onClose(): void {
				this.contentEl.empty();
				resolve(answer);
			}
		})(app);
		modal.open();
	});
}
