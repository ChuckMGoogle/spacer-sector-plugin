// The Rename and Rename sector commands, and keeping folder notes, their
// folders and placeholder orbits in step after the user renames something in
// Obsidian.
import { Notice, TAbstractFile, TFile, TFolder, normalizePath, type App } from "obsidian";
import type { SpacerSettings } from "../settings";
import { folderOf, isFolderNote, joinPath, nameOf } from "../vault/layout";
import { countLinkUpdates, isRenaming, renameAll, type RenameStep } from "../vault/rename";
import { planFolderFollows, planItemRename, planNoteFollows, planSectorRename, placeholderOf, type FileRename, type RenamePlan } from "../vault/rename-plan";
import { confirmLinkUpdates } from "../ui/link-updates";
import { NameModal } from "../ui/modals";
import { ALL_MAPS, mapsShowing } from "../render/targets";
import { refreshMaps } from "../vault/maps";
import { updateWorldTitles } from "../vault/world-maps";
import { readSectorContext, spacerType } from "./sector-notes";

function itemAt(app: App, path: string): TAbstractFile {
	const item = app.vault.getAbstractFileByPath(normalizePath(path));
	if (!item) throw new Error(`Missing file or folder: ${path}`);
	return item;
}

/** Steps for a plan's renames. Items are found before any rename, by their paths now. */
const toSteps = (app: App, renames: FileRename[]): RenameStep[] =>
	renames.map((r) => ({ item: itemAt(app, r.from), toPath: r.to, ...(r.alias ? { alias: r.alias } : {}) }));

const notesIn = (renames: FileRename[]): number => renames.filter((r) => r.from.endsWith(".md")).length;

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
			note.spacerType === "system"
				? " Orbits still on their placeholder names follow the system's name, and their moons and stations follow them."
				: note.spacerType === "orbit"
					? " Moons and stations still on their placeholder names follow the planet's name."
					: ""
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
			new Notice(notesIn(plan.renames) > 1 ? `Renamed ${notesIn(plan.renames)} notes.` : `Renamed to ${file.basename}.`);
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

			const steps: RenameStep[] = [{ item: folder, toPath: plan.newRoot }, ...toSteps(app, plan.renames)];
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
					const base = itemAt(app, newBase.to);
					if (base instanceof TFile) await app.vault.process(base, (text) => text.split(JSON.stringify(`${root}/`)).join(JSON.stringify(`${plan.newRoot}/`)));
				}
				progress.setMessage(`Redrawing maps of ${sectorNote.basename}…`);
				await refreshMaps(app, settings, sectorNote, ALL_MAPS);
				await updateWorldTitles(app, settings, sectorNote);
				showWarnings(plan.warnings);
				new Notice(`Sector renamed to ${sectorNote.basename}: ${plan.renames.length} files and folders renamed.`);
			} finally {
				progress.hide();
			}
		},
	}).open();
}

/**
 * After the user renames something of a sector in Obsidian: a folder note and
 * its folder keep the same name, a system's unnamed orbits follow its name,
 * and links go back to full paths.
 */
export function createRenameListener(app: App, settings: SpacerSettings): (file: TAbstractFile, oldPath: string) => void {
	const queue: { item: TAbstractFile; oldPath: string }[] = [];
	let timer: number | undefined;

	const process = async () => {
		timer = undefined;
		if (isRenaming()) {
			timer = window.setTimeout(() => void process(), 500);
			return;
		}
		const items = queue.splice(0);
		// Renaming a folder also reports every file inside it, moved but not renamed: those need nothing of their own.
		const movedFolders = items.filter((i) => i.item instanceof TFolder).map((i) => i.oldPath);
		const movedWith = (oldPath: string) => movedFolders.some((f) => oldPath.startsWith(`${f}/`));
		for (const { item, oldPath } of items) {
			if (item instanceof TFile && movedWith(oldPath) && nameOf(oldPath) === item.name) continue;
			try {
				if (item instanceof TFolder) await followFolder(item, oldPath);
				else if (item instanceof TFile) await followNote(item, oldPath);
			} catch (error) {
				new Notice(`Couldn't update notes after renaming ${item.name}: ${error instanceof Error ? error.message : String(error)}`, 10000);
			}
		}
	};

	const apply = async (plan: RenamePlan, root: string, prior: { file: TFile; oldPath: string }[]): Promise<boolean> => {
		if ("error" in plan) {
			new Notice(plan.error, 10000);
			return false;
		}
		if (plan.renames.length === 0) return false;
		const steps = toSteps(app, plan.renames);
		if (!(await confirmLinkUpdates(app, countLinkUpdates(app, steps, root)))) return false;
		await renameAll(app, steps, { scopeBefore: root, prior });
		showWarnings(plan.warnings);
		return true;
	};

	/** A note was renamed: a folder note's folder follows, then a system's orbits. */
	const followNote = async (file: TFile, oldPath: string) => {
		const type = spacerType(app, file);
		if (!type) return;
		const context = readSectorContext(app, file);
		if (!context) return;
		const prior = [{ file, oldPath }];
		const oldBasename = nameOf(oldPath).replace(/\.md$/, "");
		if (type === "sector" && oldBasename !== file.basename) {
			new Notice("To rename a sector, use the Rename sector command: it also renames its folder and placeholder names.", 10000);
		}
		const note = context.notes.find((n) => n.path === file.path);
		const followed = note && oldBasename !== file.basename && (isFolderNote(type) || type === "orbit") && (await apply(planFolderFollows(note, oldBasename, context.notes, context.sectorNote.basename), context.root, prior));
		if (!followed) await renameAll(app, [], { scopeBefore: context.root, prior });
		if (oldBasename !== file.basename && type !== "sector" && note) await redrawFor(app, settings, context.sectorNote, note.spacerId);
	};

	/** A folder was renamed: the folder note inside takes its name, then a system's orbits follow. */
	const followFolder = async (folder: TFolder, oldPath: string) => {
		const oldName = nameOf(oldPath);
		if (oldName === folder.name) return;
		const inside = folder.children.find((c): c is TFile => c instanceof TFile && c.basename === oldName && isFolderNote(spacerType(app, c) ?? ""));
		if (!inside) return;
		const context = readSectorContext(app, inside);
		if (!context) return;
		const prior = [{ file: inside, oldPath: `${oldPath}/${inside.name}` }];
		const followed = await apply(planNoteFollows(folder.path, oldName, context.notes, context.sectorNote.basename), context.root, prior);
		if (!followed) await renameAll(app, [], { scopeBefore: context.root, prior });
		const note = context.notes.find((n) => n.path === inside.path);
		if (note) await redrawFor(app, settings, context.sectorNote, note.spacerId);
	};

	return (item, oldPath) => {
		if (isRenaming()) return;
		if (item instanceof TFile && item.extension !== "md") return;
		queue.push({ item, oldPath });
		if (timer !== undefined) window.clearTimeout(timer);
		// Give Obsidian time to finish updating links for the rename.
		timer = window.setTimeout(() => void process(), 750);
	};
}
