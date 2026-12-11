import { App, PluginSettingTab, Setting } from "obsidian";
import type LonerSpacerSectorPlugin from "../main";

export class SpacerSettingTab extends PluginSettingTab {
	constructor(
		app: App,
		private readonly plugin: LonerSpacerSectorPlugin,
	) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const settings = this.plugin.settings;

		const folder = (name: string, desc: string, key: keyof typeof settings, placeholder: string) =>
			new Setting(containerEl)
				.setName(name)
				.setDesc(desc)
				.addText((text) =>
					text
						.setPlaceholder(placeholder)
						.setValue(settings[key])
						.onChange(async (value) => {
							settings[key] = value.trim();
							await this.plugin.saveSettings();
						}),
				);

		folder("Sectors folder", "Holds one folder per sector.", "sectorsFolder", "Sectors");
		folder("Maps folder", "Leave empty to keep maps in each sector's Maps folder, or name a shared folder.", "mapsFolder", "Inside each sector");
		folder("Bases folder", "Leave empty to keep each sector's .base file in its folder, or name a shared folder.", "basesFolder", "Inside each sector");
		folder("Import folder", "JSON exports in this vault folder are offered first when importing. Empty lists every JSON file in the vault.", "importFolder", "Whole vault");
	}
}
