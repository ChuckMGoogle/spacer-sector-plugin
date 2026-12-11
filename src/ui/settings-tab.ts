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
		// Applied when the field is left, so the maps can be moved in one go.
		new Setting(containerEl)
			.setName("Maps folder")
			.setDesc("Leave empty to keep maps in each sector's Maps folder, or name a shared folder. When you change it, the plugin offers to move the existing maps.")
			.addText((text) => {
				text.setPlaceholder("Inside each sector").setValue(settings.mapsFolder);
				text.inputEl.addEventListener("change", () => {
					// Shows the setting in effect: the new folder, or the old one after Cancel.
					// The braces matter: Obsidian components have a then() method, so
					// returning one from a promise callback makes the promise wait on it
					// forever.
					void this.plugin.changeMapsFolder(text.getValue()).then(() => {
						text.setValue(settings.mapsFolder);
					});
				});
			});
		folder("Bases folder", "Leave empty to keep each sector's .base file in its folder, or name a shared folder.", "basesFolder", "Inside each sector");
		folder("Import folder", "JSON exports in this vault folder are offered first when importing. Empty lists every JSON file in the vault.", "importFolder", "Whole vault");
	}
}
