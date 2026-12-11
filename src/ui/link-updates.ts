// Before renaming several notes, offer to turn on Obsidian's automatic link
// updates, so the user isn't asked once per renamed note.
import { Modal, Setting, type App } from "obsidian";

const SETTING = "alwaysUpdateLinks";

/** Obsidian's vault config. Not in the public typings, so it is used with care. */
interface VaultConfig {
	getConfig?: (key: string) => unknown;
	setConfig?: (key: string, value: unknown) => void;
}

function vaultConfig(app: App): VaultConfig {
	return app.vault as unknown as VaultConfig;
}

/** True when Obsidian will ask about updating links on each rename. */
export function asksBeforeUpdatingLinks(app: App): boolean {
	const config = vaultConfig(app);
	return typeof config.getConfig === "function" && config.getConfig.call(app.vault, SETTING) !== true;
}

type Choice = "turn-on" | "ask" | "cancel";

class LinkUpdatesModal extends Modal {
	private choice: Choice = "cancel";

	constructor(
		app: App,
		private readonly count: number,
		private readonly canTurnOn: boolean,
		private readonly done: (choice: Choice) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle("Update links automatically?");
		this.contentEl.createEl("p", {
			text: `${this.count} of the notes being renamed are linked from notes outside the sector. Obsidian is set to ask about updating links each time such a note is renamed, so you would be asked ${this.count} times. Links inside the sector are updated either way.`,
		});
		this.contentEl.createEl("p", {
			text: "Turning on automatic link updates applies to this vault from now on. You can change it in Settings → Files and links.",
		});
		const buttons = new Setting(this.contentEl);
		if (this.canTurnOn) {
			buttons.addButton((b) => b.setButtonText("Turn on and continue").setCta().onClick(() => this.finish("turn-on")));
		}
		buttons
			.addButton((b) => b.setButtonText("Ask for each note").onClick(() => this.finish("ask")))
			.addButton((b) => b.setButtonText("Cancel").onClick(() => this.finish("cancel")));
	}

	private finish(choice: Choice): void {
		this.choice = choice;
		this.close();
	}

	onClose(): void {
		this.contentEl.empty();
		this.done(this.choice);
	}
}

/**
 * Resolves true to go ahead with the renames, false to cancel. Asks only when
 * more than one note is renamed and Obsidian would prompt for each.
 */
export function confirmLinkUpdates(app: App, count: number): Promise<boolean> {
	if (count < 2 || !asksBeforeUpdatingLinks(app)) return Promise.resolve(true);
	const config = vaultConfig(app);
	const canTurnOn = typeof config.setConfig === "function";
	return new Promise((resolve) => {
		new LinkUpdatesModal(app, count, canTurnOn, (choice) => {
			if (choice === "turn-on") config.setConfig?.call(app.vault, SETTING, true);
			resolve(choice !== "cancel");
		}).open();
	});
}
