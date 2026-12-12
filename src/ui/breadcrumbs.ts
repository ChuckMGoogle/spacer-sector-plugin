// Clicking a breadcrumb above a note opens the folder's note, for the folders
// that have one: a sector, subsector, system or a planet with moons. Other folders keep Obsidian's
// behaviour, revealing the folder in the file explorer.
//
// On a folder note itself, the last breadcrumb is the note's own folder, the
// same name as the title beside it: that crumb is hidden.
//
// Obsidian has no API for breadcrumbs: they are spans in the view header, one
// per folder of the note's path. If that markup changes, clicks fall through
// to Obsidian's default.
import { Keymap, MarkdownView, TFile, type App, type Plugin, type TFolder } from "obsidian";

const FOLDER_NOTE_TYPES = ["sector", "subsector", "system", "orbit"];
const HIDDEN = "spacer-hidden-crumb";

/** The folder's note: a note of the folder's name inside it, made by this plugin. */
function folderNote(app: App, folder: TFolder): TFile | undefined {
	const note = folder.children.find((c): c is TFile => c instanceof TFile && c.extension === "md" && c.basename === folder.name);
	const type = note ? app.metadataCache.getFileCache(note)?.frontmatter?.spacer_type : undefined;
	return note && FOLDER_NOTE_TYPES.includes(type) ? note : undefined;
}

/** The folder a breadcrumb stands for, from the note shown in its view. */
function folderOf(app: App, crumb: HTMLElement): TFolder | undefined {
	let file: TFile | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (!file && leaf.view.containerEl.contains(crumb)) file = (leaf.view as { file?: TFile | null }).file ?? null;
	});
	const parent = (file as TFile | null)?.parent;
	if (!parent) return undefined;
	const crumbs = Array.from(crumb.parentElement?.querySelectorAll(".view-header-breadcrumb") ?? []);
	const index = crumbs.indexOf(crumb);
	const segments = parent.path.split("/");
	// The crumbs must match the path, or this isn't the markup we expect.
	if (index < 0 || crumbs.length !== segments.length || crumb.textContent !== segments[index]) return undefined;
	const folder = app.vault.getFolderByPath(segments.slice(0, index + 1).join("/"));
	return folder ?? undefined;
}

export function registerBreadcrumbClicks(plugin: Plugin): void {
	const { app } = plugin;
	plugin.registerDomEvent(
		document,
		"click",
		(event) => {
			const target = event.target;
			if (!(target instanceof HTMLElement)) return;
			const crumb = target.closest<HTMLElement>(".view-header-title-parent .view-header-breadcrumb");
			if (!crumb) return;
			const folder = folderOf(app, crumb);
			const note = folder ? folderNote(app, folder) : undefined;
			if (!note) return;
			event.preventDefault();
			event.stopPropagation();
			void app.workspace.getLeaf(Keymap.isModEvent(event)).openFile(note);
		},
		{ capture: true },
	);
}

/** Hides the last crumb of every open folder note, where it repeats the title. */
function hideOwnFolders(app: App): void {
	app.workspace.iterateAllLeaves((leaf) => {
		const view = leaf.view;
		if (!(view instanceof MarkdownView)) return;
		const crumbs = Array.from(view.containerEl.querySelectorAll<HTMLElement>(".view-header-title-parent .view-header-breadcrumb"));
		const last = crumbs[crumbs.length - 1];
		const file = view.file;
		const own = file?.parent && file.parent.name === file.basename && folderNote(app, file.parent) === file;
		for (const crumb of crumbs) {
			const hide = own === true && crumb === last && crumb.textContent === file?.basename;
			crumb.toggleClass(HIDDEN, hide);
			const separator = crumb.nextElementSibling;
			if (separator instanceof HTMLElement && separator.matches(".view-header-breadcrumb-separator")) separator.toggleClass(HIDDEN, hide);
		}
	});
}

export function registerBreadcrumbTidying(plugin: Plugin): void {
	const { app } = plugin;
	// Obsidian redraws the breadcrumbs when a note opens or is renamed: tidy after it has.
	const later = () => window.setTimeout(() => hideOwnFolders(app), 0);
	plugin.registerEvent(app.workspace.on("file-open", later));
	plugin.registerEvent(app.workspace.on("layout-change", later));
	plugin.registerEvent(app.vault.on("rename", later));
	plugin.registerEvent(app.metadataCache.on("resolved", later));
	app.workspace.onLayoutReady(later);
}
