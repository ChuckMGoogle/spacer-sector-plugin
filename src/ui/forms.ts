// Forms for adding systems and orbits by hand, and the hex picker for discoveries.
import { App, Modal, Setting, SuggestModal } from "obsidian";
import type { LocalHex } from "../model/coordinates";
import { orbitKinds, tables, type OrbitKind, type StarKind } from "../model/generator";
import { eventChoices, hexLabel } from "../vault/additions";

export class HexPickerModal extends SuggestModal<LocalHex> {
	constructor(
		app: App,
		private readonly hexes: LocalHex[],
		private readonly onPick: (hex: LocalHex) => void,
	) {
		super(app);
		this.setPlaceholder("Choose an empty hex");
	}

	getSuggestions(query: string): LocalHex[] {
		const q = query.trim().toLowerCase();
		return this.hexes.filter((h) => hexLabel(h).toLowerCase().includes(q));
	}

	renderSuggestion(hex: LocalHex, el: HTMLElement): void {
		el.setText(hexLabel(hex));
	}

	onChooseSuggestion(hex: LocalHex): void {
		this.onPick(hex);
	}
}

export interface SystemForm {
	hex: LocalHex;
	name: string;
	star: StarKind;
	event: string;
}

export class AddSystemModal extends Modal {
	private readonly form: SystemForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly hexes: LocalHex[],
		private readonly onSubmit: (form: SystemForm) => void,
	) {
		super(app);
		const first = hexes[0] as LocalHex;
		this.form = { hex: first, name: "", star: tables.stars[0]?.kind ?? "red", event: eventChoices[0] ?? "None" };
	}

	onOpen(): void {
		this.setTitle("Add system");
		const { contentEl } = this;
		new Setting(contentEl).setName("Hex").addDropdown((d) => {
			this.hexes.forEach((h, i) => d.addOption(String(i), hexLabel(h)));
			d.onChange((v) => (this.form.hex = this.hexes[Number(v)] as LocalHex));
		});
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Leave empty for the placeholder name.")
			.addText((t) => t.onChange((v) => (this.form.name = v)));
		new Setting(contentEl).setName("Star").addDropdown((d) => {
			for (const star of tables.stars) d.addOption(star.kind, star.name);
			d.setValue(this.form.star).onChange((v) => (this.form.star = v as StarKind));
		});
		new Setting(contentEl).setName("Event").addDropdown((d) => {
			for (const event of eventChoices) d.addOption(event, event);
			d.setValue(this.form.event).onChange((v) => (this.form.event = v));
		});
		contentEl.createEl("p", { text: "The system starts with no orbits. Add them with Add orbit.", cls: "setting-item-description" });
		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Add system")
				.setCta()
				.onClick(() => {
					if (this.submitted) return;
					this.submitted = true;
					this.close();
					this.onSubmit(this.form);
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export interface OrbitForm {
	number: number;
	name: string;
	kind: OrbitKind;
	worldType: string;
	civilization: string;
	feature: string;
}

export class AddOrbitModal extends Modal {
	private readonly form: OrbitForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly systemName: string,
		private readonly usedNumbers: readonly number[],
		nextNumber: number,
		private readonly onSubmit: (form: OrbitForm) => void,
	) {
		super(app);
		this.form = {
			number: nextNumber,
			name: "",
			kind: "rocky",
			worldType: tables.planetTypes[0]?.name ?? "",
			civilization: tables.civilizations[0]?.name ?? "",
			feature: tables.features[0]?.name ?? "",
		};
	}

	onOpen(): void {
		this.setTitle(`Add orbit to ${this.systemName}`);
		const { contentEl } = this;
		const error = contentEl.createEl("p", { cls: "mod-warning" });
		new Setting(contentEl)
			.setName("Orbit number")
			.setDesc(this.usedNumbers.length > 0 ? `In use: ${[...this.usedNumbers].sort((a, b) => a - b).join(", ")}` : "")
			.addText((t) => t.setValue(String(this.form.number)).onChange((v) => (this.form.number = Number(v.trim()))));
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Leave empty for the placeholder name.")
			.addText((t) => t.onChange((v) => (this.form.name = v)));

		const habitable: Setting[] = [];
		new Setting(contentEl).setName("Kind").addDropdown((d) => {
			for (const kind of orbitKinds) d.addOption(kind, tables.orbits.find((o) => o.kind === kind)?.name ?? kind);
			d.setValue(this.form.kind).onChange((v) => {
				this.form.kind = v as OrbitKind;
				for (const s of habitable) s.settingEl.toggle(this.form.kind === "habitable");
			});
		});
		const choice = (name: string, rows: readonly { name: string }[], key: "worldType" | "civilization" | "feature") =>
			new Setting(contentEl).setName(name).addDropdown((d) => {
				for (const row of rows) d.addOption(row.name, row.name);
				d.setValue(this.form[key]).onChange((v) => (this.form[key] = v));
			});
		habitable.push(
			choice("World type", tables.planetTypes, "worldType"),
			choice("Civilization", tables.civilizations, "civilization"),
			choice("Feature", tables.features, "feature"),
		);
		for (const s of habitable) s.settingEl.toggle(false);

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Add orbit")
				.setCta()
				.onClick(() => {
					const n = this.form.number;
					if (!Number.isInteger(n) || n < 1) {
						error.setText("The orbit number must be a whole number, 1 or more.");
						return;
					}
					if (this.usedNumbers.includes(n)) {
						error.setText(`Orbit ${n} is already in use.`);
						return;
					}
					if (this.submitted) return;
					this.submitted = true;
					this.close();
					this.onSubmit(this.form);
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}
