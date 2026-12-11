// The Rename and Rename sector commands, and orbits following a system the
// user renamed in Obsidian.
import { Notice, TFile, TFolder, normalizePath, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { joinPath } from "../vault/layout";
import { countLinkUpdates, isRenaming, renameAll, type RenameStep } from "../vault/rename";
import { planItemRename, planOrbitsFollow, planSectorRename, placeholderOf, type FileRename } from "../vault/rename-plan";
import { confirmLinkUpdates } from "../ui/link-updates";
import { NameModal } from "../ui/modals";
import { ALL_MAPS, mapsShowing } from "../render/targets";
import { refreshMaps } from "../vault/maps";
import { updateWorldTitles } from "../vault/world-maps";
import { readSectorContext, spacerType } from "./sector-notes";

function fileAt(app: App, path: string): TFile {
	const file = app.vault.getAbstractFileByPath(normalizePath(path));
	if (!(file instanceof TFile)) throw new Error(`Missing file: ${path}`);
	return file;
}

const toSteps = (app: App, renames: FileRename[], pathNow: (p: string) => string = (p) => p): RenameStep[] =>
	renames.map((r) => ({ item: fileAt(app, pathNow(r.from)), toPath: r.to, ...(r.alias ? { alias: r.alias } : {}) }));

function showWarnings(warnings: string[]): void {
	for (const warning of warnings) new Notice(warning, 10000);
}

/** Rename: asks for a new name for the current note. */
/** Redraws the maps that show a note, after a change. Errors are reported, not thrown. */
export async function redrawFor(app: App, settings: SpacerSettings, sectorNote: TFile, spacerId: string): Promise<void> {
	try {
		await refreshMaps(app, settings, sectorNote, mapsShowing(spacerId));
		await updateWorldTitles(app, settings, sectorNote);
	} catch (error) {
		new Notice(`Couldn't redraw the maps: ${error instanceof Error ? error.message : String(error)}`, 10000);
	}
}

export function renameCurrentNote(app: App, settings: SpacerSettings, file: TFile): void {
	const type = spacerType(app, file);
	if (type === "sector") {
		renameSector(app, settings, file);
		return;
	}
	const context = readSectorContext(app, file);
	const note = context?.notes.find((n) => n.path === file.path);
	if (!context || !note) {
		new Notice("This note isn't part of a sector.");
		return;
	}
	const placeholder = placeholderOf(note, context.notes, context.sectorNote.basename);
	new NameModal(app, {
		title: `Rename ${note.spacerType} ${note.basename}`,
		description: `Leave empty to go back to the placeholder name, ${placeholder ?? "its generated name"}.${
			note.spacerType === "system" ? " Orbits still on their placeholder names follow the system's name." : ""
		}`,
		value: note.basename === placeholder ? "" : note.basename,
		placeholder: placeholder ?? "",
		button: "Rename",
		allowEmpty: true,
		onSubmit: async (name) => {
			const plan = planItemRename(note, name, context.notes, context.sectorNote.basename);
			if ("error" in plan) {
				new Notice(plan.error);
				return;
			}
			if (plan.renames.length === 0) {
				// Nothing to rename: still put links to the note back into full-path form.
				await renameAll(app, [], { scopeBefore: context.root, prior: [{ file, oldPath: file.path }] });
				await redrawFor(app, settings, context.sectorNote, note.spacerId);
				return;
			}
			const steps = toSteps(app, plan.renames);
			if (!(await confirmLinkUpdates(app, countLinkUpdates(app, steps, context.root)))) return;
			// The note itself counts as renamed even when only its orbits move,
			// so links to it are put back into full-path form too.
			const renamesItself = plan.renames.some((r) => r.from === file.path);
			await renameAll(app, steps, { scopeBefore: context.root, ...(renamesItself ? {} : { prior: [{ file, oldPath: file.path }] }) });
			await redrawFor(app, settings, context.sectorNote, note.spacerId);
			showWarnings(plan.warnings);
			new Notice(plan.renames.length > 1 ? `Renamed ${plan.renames.length} notes.` : `Renamed to ${file.basename}.`);
		},
	}).open();
}

/** Rename sector: its folder, note, placeholders, maps and .base file. */
export function renameSector(app: App, settings: SpacerSettings, file: TFile): void {
	const context = readSectorContext(app, file);
	if (!context) {
		new Notice("This note isn't part of a sector.");
		return;
	}
	const { sectorNote, root, notes } = context;
	const oldName = sectorNote.basename;
	new NameModal(app, {
		title: `Rename sector ${oldName}`,
		description: "Renames the sector's folder and note, every placeholder name that contains the sector's name, its map files and its .base file. Names you have given are kept.",
		value: oldName,
		placeholder: oldName,
		button: "Rename sector",
		allowEmpty: false,
		onSubmit: async (name) => {
			const mapsFolder = settings.mapsFolder.trim();
			const mapsIn = mapsFolder || joinPath(root, "Maps");
			const mapPaths = app.vault.getFiles().filter((f) => f.extension === "svg" && f.parent?.path === mapsIn).map((f) => f.path);
			const basePath = joinPath(settings.basesFolder.trim() || root, `${oldName}.base`);
			const hasBase = app.vault.getAbstractFileByPath(normalizePath(basePath)) instanceof TFile;
			const plan = planSectorRename({
				oldName,
				newName: name,
				root,
				notes,
				mapPaths,
				sharedMapsFolder: mapsFolder,
				...(hasBase ? { basePath } : {}),
			});
			if ("error" in plan) {
				new Notice(plan.error);
				return;
			}
			const taken = app.vault.getAllLoadedFiles().some((f) => f.path.toLowerCase() === plan.newRoot.toLowerCase());
			if (taken) {
				new Notice(`${plan.newRoot} already exists.`);
				return;
			}
			const folder = app.vault.getAbstractFileByPath(root);
			if (!(folder instanceof TFolder)) return;

			// Plan paths are after the folder move; find the files where they are now.
			const before = (path: string) => (path.startsWith(`${plan.newRoot}/`) ? root + path.slice(plan.newRoot.length) : path);
			const steps: RenameStep[] = [{ item: folder, toPath: plan.newRoot }, ...toSteps(app, plan.renames, before)];
			if (!(await confirmLinkUpdates(app, countLinkUpdates(app, steps, root)))) return;

			const progress = new Notice(`Renaming sector ${oldName}…`, 0);
			try {
				await renameAll(app, steps, {
					scopeBefore: root,
					scopeAfter: plan.newRoot,
					prefixRewrites: plan.prefixRewrites,
					onProgress: (p) => progress.setMessage(p.stage === "renaming" ? `Renaming sector ${oldName}: ${p.done} of ${p.total} files` : `Updating links: ${p.done} of ${p.total} notes`),
				});
				const newBase = plan.renames.find((r) => r.to.endsWith(".base"));
				if (newBase) {
					await app.vault.process(fileAt(app, newBase.to), (text) =>
						text.replace(`file.inFolder(${JSON.stringify(root)})`, `file.inFolder(${JSON.stringify(plan.newRoot)})`),
					);
				}
				progress.setMessage(`Redrawing maps of ${sectorNote.basename}…`);
				await refreshMaps(app, settings, sectorNote, ALL_MAPS);
				await updateWorldTitles(app, settings, sectorNote);
				showWarnings(plan.warnings);
				new Notice(`Sector renamed to ${sectorNote.basename}: ${plan.renames.length} files renamed.`);
			} finally {
				progress.hide();
			}
		},
	}).open();
}

/** After the user renames a sector note in Obsidian: orbits follow systems, and links go back to full paths. */
export function createRenameListener(app: App, settings: SpacerSettings): (file: unknown, oldPath: string) => void {
	const queue: { file: TFile; oldPath: string }[] = [];
	let timer: number | undefined;

	const process = async () => {
		timer = undefined;
		if (isRenaming()) {
			timer = window.setTimeout(() => void process(), 500);
			return;
		}
		const items = queue.splice(0);
		for (const { file, oldPath } of items) {
			try {
				await follow(file, oldPath);
			} catch (error) {
				new Notice(`Couldn't update notes after renaming ${file.basename}: ${error instanceof Error ? error.message : String(error)}`, 10000);
			}
		}
	};

	const follow = async (file: TFile, oldPath: string) => {
		const type = spacerType(app, file);
		if (!type) return;
		const context = readSectorContext(app, file);
		if (!context) return;
		const prior = [{ file, oldPath }];
		const oldBasename = oldPath.slice(oldPath.lastIndexOf("/") + 1).replace(/\.md$/, "");
		if (type === "system" && oldBasename !== file.basename) {
			const note = context.notes.find((n) => n.path === file.path);
			const plan = note ? planOrbitsFollow(note, oldBasename, context.notes, context.sectorNote.basename) : undefined;
			if (plan && !("error" in plan) && plan.renames.length > 0) {
				const steps = toSteps(app, plan.renames);
				if (await confirmLinkUpdates(app, countLinkUpdates(app, steps, context.root))) {
					await renameAll(app, steps, { scopeBefore: context.root, prior });
					showWarnings(plan.warnings);
					await redrawFor(app, settings, context.sectorNote, note?.spacerId ?? "");
					return;
				}
			}
		}
		if (type === "sector" && oldBasename !== file.basename) {
			new Notice("To rename a sector, use the Rename sector command: it also renames its folder and placeholder names.", 10000);
		}
		await renameAll(app, [], { scopeBefore: context.root, prior });
		const spacerId = context.notes.find((n) => n.path === file.path)?.spacerId;
		if (oldBasename !== file.basename && type !== "sector" && spacerId) await redrawFor(app, settings, context.sectorNote, spacerId);
	};

	return (file, oldPath) => {
		if (isRenaming() || !(file instanceof TFile) || file.extension !== "md") return;
		queue.push({ file, oldPath });
		if (timer !== undefined) window.clearTimeout(timer);
		// Give Obsidian time to finish updating links for the rename.
		timer = window.setTimeout(() => void process(), 750);
	};
}

