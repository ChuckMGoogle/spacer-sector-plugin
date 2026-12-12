// Forms for adding systems, orbits, moons and stations by hand, and the hex
// picker for discoveries.
import { App, Modal, Setting, SuggestModal, type DropdownComponent } from "obsidian";
import type { LocalHex } from "../model/coordinates";
import { orbitKinds, tables, type OrbitKind, type StarKind } from "../model/generator";
import { eventChoices, hexLabel } from "../vault/additions";
import { MOON_KINDS, MOON_SIZES, STATION_ROLES, defaultMoonWorldType, hasMoonMap, parseTraits, type MoonKind } from "../model/moons";
import { worldTypes } from "../model/properties";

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

export interface EditOrbitForm {
	kind: OrbitKind;
	worldType: string;
	size: number;
	/** Empty for none. */
	civilization: string;
	feature: string;
	drawMap: boolean;
}

const NONE = "";

/** Edit orbit: the properties that go together, set consistently. */
export class EditOrbitModal extends Modal {
	private readonly form: EditOrbitForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly orbitName: string,
		initial: Omit<EditOrbitForm, "drawMap">,
		private readonly hasMap: boolean,
		private readonly options: { kinds: readonly OrbitKind[]; worldTypes: readonly string[]; civilizations: readonly string[]; features: readonly string[]; maxSize: number; mapped: (kind: OrbitKind) => boolean; defaultWorldType: (kind: OrbitKind) => string | undefined },
		private readonly onSubmit: (form: EditOrbitForm) => void,
	) {
		super(app);
		this.form = { ...initial, drawMap: false };
	}

	onOpen(): void {
		this.setTitle(`Edit orbit ${this.orbitName}`);
		const { contentEl } = this;
		const { options, form } = this;
		const world: Setting[] = [];
		const refresh = () => {
			for (const s of world) s.settingEl.toggle(options.mapped(form.kind));
		};

		new Setting(contentEl)
			.setName("Kind")
			.setDesc("Rocky and habitable worlds have world maps.")
			.addDropdown((d) => {
				for (const kind of options.kinds) d.addOption(kind, tables.orbits.find((o) => o.kind === kind)?.name ?? kind);
				d.setValue(form.kind).onChange((v) => {
					const before = options.defaultWorldType(form.kind);
					form.kind = v as OrbitKind;
					// Follow the kind's default unless a world type was chosen.
					if (!form.worldType || form.worldType === before) form.worldType = options.defaultWorldType(form.kind) ?? "";
					worldType?.setValue(form.worldType);
					refresh();
				});
			});

		let worldType: { setValue: (v: string) => unknown } | undefined;
		world.push(
			new Setting(contentEl)
				.setName("World type")
				.setDesc("Decides the terrain. Barren is airless rock; a rocky world can also be Frozen, Arid and so on.")
				.addDropdown((d) => {
					for (const t of options.worldTypes) d.addOption(t, t);
					d.setValue(form.worldType).onChange((v) => (form.worldType = v));
					worldType = d;
				}),
			new Setting(contentEl)
				.setName("Size")
				.setDesc("Diameter is size × 1,600 km. Larger worlds have more map hexes.")
				.addDropdown((d) => {
					for (let s = 1; s <= options.maxSize; s++) d.addOption(String(s), String(s));
					d.setValue(String(form.size)).onChange((v) => (form.size = Number(v)));
				}),
		);

		const optional = (name: string, values: readonly string[], key: "civilization" | "feature") =>
			new Setting(contentEl).setName(name).addDropdown((d) => {
				d.addOption(NONE, "None");
				for (const v of values) d.addOption(v, v);
				if (form[key] && !values.includes(form[key])) d.addOption(form[key], `${form[key]} (not in the tables)`);
				d.setValue(form[key]).onChange((v) => (form[key] = v));
			});
		optional("Civilization", options.civilizations, "civilization");
		optional("Feature", options.features, "feature");

		world.push(
			new Setting(contentEl)
				.setName(this.hasMap ? "Draw the world map again" : "Draw the world map")
				.setDesc(this.hasMap ? "Replaces the existing map with one drawn from these values. Any changes made to the map file are lost." : "")
				.addToggle((t) => t.setValue(form.drawMap).onChange((v) => (form.drawMap = v))),
		);
		refresh();

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Save")
				.setCta()
				.onClick(() => {
					if (this.submitted) return;
					this.submitted = true;
					this.close();
					this.onSubmit(form);
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

export interface EditSystemForm {
	star: string;
	starKind: StarKind;
	event: string;
}

/** Edit system: the star, the colour it is drawn in, and the event. */
export class EditSystemModal extends Modal {
	private readonly form: EditSystemForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly systemName: string,
		initial: EditSystemForm,
		private readonly options: { starKinds: readonly StarKind[]; events: readonly string[] },
		private readonly onSubmit: (form: EditSystemForm) => void,
	) {
		super(app);
		this.form = { ...initial };
	}

	onOpen(): void {
		this.setTitle(`Edit system ${this.systemName}`);
		const { contentEl, form, options } = this;
		let kindDropdown: { setValue: (v: string) => unknown } | undefined;
		const own = (value: string, values: readonly string[]) => value !== "" && !values.includes(value);

		const stars = tables.stars.map((s) => s.name);
		new Setting(contentEl)
			.setName("Star")
			.setDesc("A star from the table sets its star kind too.")
			.addDropdown((d) => {
				for (const s of stars) d.addOption(s, s);
				if (own(form.star, stars)) d.addOption(form.star, `${form.star} (not in the tables)`);
				d.setValue(form.star).onChange((v) => {
					form.star = v;
					const kind = tables.stars.find((s) => s.name === v)?.kind;
					if (kind) {
						form.starKind = kind;
						kindDropdown?.setValue(kind);
					}
				});
			});
		new Setting(contentEl)
			.setName("Star kind")
			.setDesc("The star's colour on the maps. Only a star that isn't in the tables can have a kind of its own.")
			.addDropdown((d) => {
				for (const kind of options.starKinds) d.addOption(kind, `${kind} (${tables.stars.find((s) => s.kind === kind)?.name ?? kind})`);
				d.setValue(form.starKind).onChange((v) => (form.starKind = v as StarKind));
				d.setDisabled(stars.includes(form.star));
				kindDropdown = {
					setValue: (v: string) => {
						d.setValue(v);
						d.setDisabled(stars.includes(form.star));
					},
				};
			});
		new Setting(contentEl).setName("Event").addDropdown((d) => {
			for (const e of options.events) d.addOption(e, e);
			if (own(form.event, options.events)) d.addOption(form.event, `${form.event} (not in the tables)`);
			d.setValue(form.event).onChange((v) => (form.event = v));
		});

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Save")
				.setCta()
				.onClick(() => {
					if (this.submitted) return;
					this.submitted = true;
					this.close();
					this.onSubmit(form);
				}),
		);
	}

	onClose(): void {
		this.contentEl.empty();
	}
}

/** Checks a number for a new moon or station; returns the problem, if any. */
function numberProblem(what: string, n: number, used: readonly number[]): string | undefined {
	if (!Number.isInteger(n) || n < 1) return `The ${what} number must be a whole number, 1 or more.`;
	if (used.includes(n)) return `${what[0]?.toUpperCase()}${what.slice(1)} ${n} is already in use.`;
	return undefined;
}

const inUse = (used: readonly number[]): string => (used.length > 0 ? `In use: ${[...used].sort((a, b) => a - b).join(", ")}` : "");

export interface MoonForm {
	number: number;
	name: string;
	kind: MoonKind;
	traits: string[];
	size: number;
	worldType: string;
}

/** A text field for traits: the two tags the oracle procedure picks, separated by commas. */
function traitsSetting(contentEl: HTMLElement, onChange: (traits: string[]) => void): Setting {
	return new Setting(contentEl)
		.setName("Traits")
		.setDesc("The two tags that feel right, separated by a comma.")
		.addText((t) => t.setPlaceholder("Frozen, Mined Out").onChange((v) => onChange(parseTraits(v))));
}

/** Add moon: a moon found in play. */
export class AddMoonModal extends Modal {
	private readonly form: MoonForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly planetName: string,
		private readonly usedNumbers: readonly number[],
		nextNumber: number,
		private readonly onSubmit: (form: MoonForm) => void,
	) {
		super(app);
		this.form = { number: nextNumber, name: "", kind: "barren", traits: [], size: 2, worldType: defaultMoonWorldType("barren") ?? "" };
	}

	onOpen(): void {
		this.setTitle(`Add moon to ${this.planetName}`);
		const { contentEl } = this;
		const error = contentEl.createEl("p", { cls: "mod-warning" });
		new Setting(contentEl)
			.setName("Moon number")
			.setDesc(`Moon 1 is closest to the planet. ${inUse(this.usedNumbers)}`.trim())
			.addText((t) => t.setValue(String(this.form.number)).onChange((v) => (this.form.number = Number(v.trim()))));
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Leave empty for the placeholder name.")
			.addText((t) => t.onChange((v) => (this.form.name = v)));

		traitsSetting(contentEl, (traits) => (this.form.traits = traits));

		// Kind sets the map symbol, and whether the moon has a world map; size and world type are for that map.
		const sized: Setting[] = [];
		let worldType: DropdownComponent | undefined;
		new Setting(contentEl)
			.setName("Kind")
			.setDesc("Sets its symbol on the moon map, and whether it can have a world map.")
			.addDropdown((d) => {
				for (const row of MOON_KINDS) d.addOption(row.kind, row.name);
				d.setValue(this.form.kind).onChange((v) => {
					this.form.kind = v as MoonKind;
					this.form.worldType = defaultMoonWorldType(this.form.kind) ?? this.form.worldType;
					worldType?.setValue(this.form.worldType);
					for (const s of sized) s.settingEl.toggle(hasMoonMap(this.form.kind));
				});
			});
		sized.push(
			new Setting(contentEl).setName("Size").addDropdown((d) => {
				for (const size of MOON_SIZES) d.addOption(String(size.size), `${size.name}: ${size.description}`);
				d.setValue(String(this.form.size)).onChange((v) => (this.form.size = Number(v)));
			}),
			new Setting(contentEl)
				.setName("World type")
				.setDesc("The terrain of its world map.")
				.addDropdown((d) => {
					worldType = d;
					for (const type of worldTypes) d.addOption(type, type);
					d.setValue(this.form.worldType).onChange((v) => (this.form.worldType = v));
				}),
		);
		for (const s of sized) s.settingEl.toggle(hasMoonMap(this.form.kind));

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Add moon")
				.setCta()
				.onClick(() => {
					const problem = numberProblem("moon", this.form.number, this.usedNumbers);
					if (problem) {
						error.setText(problem);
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

export interface StationForm {
	number: number;
	name: string;
	role: string;
	count: string;
	traits: string[];
}

const OTHER_ROLE = "";

/** Add station: a station, or a network of satellites, around a planet. */
export class AddStationModal extends Modal {
	private readonly form: StationForm;
	private submitted = false;

	constructor(
		app: App,
		private readonly planetName: string,
		private readonly usedNumbers: readonly number[],
		nextNumber: number,
		private readonly onSubmit: (form: StationForm) => void,
	) {
		super(app);
		this.form = { number: nextNumber, name: "", role: STATION_ROLES[0] ?? "Orbital station", count: "", traits: [] };
	}

	onOpen(): void {
		this.setTitle(`Add station to ${this.planetName}`);
		const { contentEl } = this;
		const error = contentEl.createEl("p", { cls: "mod-warning" });
		new Setting(contentEl)
			.setName("Station number")
			.setDesc(inUse(this.usedNumbers))
			.addText((t) => t.setValue(String(this.form.number)).onChange((v) => (this.form.number = Number(v.trim()))));
		new Setting(contentEl)
			.setName("Name")
			.setDesc("Leave empty for the placeholder name.")
			.addText((t) => t.onChange((v) => (this.form.name = v)));
		let custom: Setting | undefined;
		new Setting(contentEl).setName("Role").addDropdown((d) => {
			for (const role of STATION_ROLES) d.addOption(role, role);
			d.addOption(OTHER_ROLE, "Other…");
			d.setValue(this.form.role).onChange((v) => {
				this.form.role = v;
				custom?.settingEl.toggle(v === OTHER_ROLE);
			});
		});
		custom = new Setting(contentEl).setName("Your role").addText((t) => t.setPlaceholder("Mining platform").onChange((v) => (this.form.role = v)));
		custom.settingEl.toggle(false);
		traitsSetting(contentEl, (traits) => (this.form.traits = traits));
		new Setting(contentEl)
			.setName("Count")
			.setDesc("For a network of satellites: how many, as a number or text such as \"about 40\". Leave empty for a single station.")
			.addText((t) => t.onChange((v) => (this.form.count = v)));

		new Setting(contentEl).addButton((b) =>
			b
				.setButtonText("Add station")
				.setCta()
				.onClick(() => {
					const problem = numberProblem("station", this.form.number, this.usedNumbers) ?? (this.form.role.trim() ? undefined : "Give the station a role.");
					if (problem) {
						error.setText(problem);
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
