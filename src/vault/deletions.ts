// After sector notes are deleted: their map files go too, systems that lost
// orbits get their orbit_count lowered, and the maps that showed them are
// redrawn. A deleted system's orbit notes are deleted only if the user agrees.
import { Notice, TFile, normalizePath, type App, type CachedMetadata } from "obsidian";
import type { SpacerSettings } from "../settings";
import { mapsShowing, type MapSelection } from "../render/targets";
import { confirm } from "../ui/modals";
import { quietly } from "./activity";
import { planDeletion, type NoteRef } from "./deletion-plan";
import { mapsFolderFor, refreshMaps } from "./maps";

interface Deleted extends NoteRef {
	/** The sector note's path, resolved when the note was deleted. */
	sectorPath: string;
}

function merge(selections: MapSelection[]): MapSelection {
	const subsectors = new Set<string>();
	const systems = new Set<string>();
	let sector = false;
	for (const s of selections) {
		sector ||= s.sector === true;
		if (s.subsectors && s.subsectors !== "all") for (const id of s.subsectors) subsectors.add(id);
		if (s.systems && s.systems !== "all") for (const id of s.systems) systems.add(id);
	}
	return { sector, subsectors, systems };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function createDeleteListener(app: App, settings: SpacerSettings): (file: TFile, prevCache: CachedMetadata | null) => void {
	const queue: Deleted[] = [];
	let timer: number | undefined;

	const remainingIn = (root: string): NoteRef[] => {
		const notes: NoteRef[] = [];
		for (const file of app.vault.getMarkdownFiles()) {
			if (!file.path.startsWith(`${root}/`)) continue;
			const fm = app.metadataCache.getFileCache(file)?.frontmatter;
			const type = fm?.spacer_type;
			const id = fm?.spacer_id;
			if (typeof type === "string" && (typeof id === "string" || typeof id === "number")) notes.push({ path: file.path, spacerType: type, spacerId: String(id) });
		}
		return notes;
	};

	const handle = async (sectorNote: TFile, deleted: Deleted[]) => {
		const root = sectorNote.parent?.path ?? "";
		const plan = planDeletion(sectorNote.basename, mapsFolderFor(settings, root), deleted, remainingIn(root));
		let removedMaps = 0;
		await quietly(async () => {
			for (const path of plan.maps) {
				const map = app.vault.getAbstractFileByPath(normalizePath(path));
				if (map instanceof TFile) {
					await app.fileManager.trashFile(map);
					removedMaps++;
				}
			}
			for (const { path, count } of plan.orbitCounts) {
				const system = app.vault.getAbstractFileByPath(path);
				if (system instanceof TFile) {
					await app.fileManager.processFrontMatter(system, (fm: Record<string, unknown>) => {
						if (fm.orbit_count !== count) fm.orbit_count = count;
					});
				}
			}
			if (plan.redraw.length > 0) await refreshMaps(app, settings, sectorNote, merge(plan.redraw.map(mapsShowing)));
		});

		const what = deleted.length === 1 ? (deleted[0]?.path.split("/").pop()?.replace(/\.md$/, "") ?? "note") : plural(deleted.length, "note");
		const parts = [];
		if (removedMaps > 0) parts.push(`${plural(removedMaps, "map file")} moved to the trash`);
		if (plan.orbitCounts.length > 0) parts.push(`orbit count updated on ${plural(plan.orbitCounts.length, "system")}`);
		if (parts.length > 0) new Notice(`Deleted ${what}: ${parts.join(", ")}, maps redrawn.`);

		const orphans = plan.orphans.map((p) => app.vault.getAbstractFileByPath(p)).filter((f): f is TFile => f instanceof TFile);
		if (orphans.length === 0) return;
		const ok = await confirm(
			app,
			`Delete the orbits of ${what} too?`,
			`${plural(orphans.length, "orbit note")} of the deleted system remain. Without their system they no longer appear on any map. Delete them, and their world maps, too? They go to the trash, following Obsidian's setting for deleted files.`,
			"Delete orbits",
		);
		const folder = orphans[0]?.parent;
		if (!ok) {
			new Notice(`The orbit notes were kept, in ${folder?.path ?? root}.`);
			return;
		}
		for (const orbit of orphans) await app.fileManager.trashFile(orbit);
		// The system's folder held only the system and its orbits: once empty, it goes too.
		if (folder && folder.children.length === 0) await app.fileManager.trashFile(folder);
	};

	const process = async () => {
		timer = undefined;
		const items = queue.splice(0);
		const bySector = new Map<string, Deleted[]>();
		for (const item of items) bySector.set(item.sectorPath, [...(bySector.get(item.sectorPath) ?? []), item]);
		for (const [sectorPath, deleted] of bySector) {
			// When the sector note is gone too, the whole sector is being deleted.
			const sectorNote = app.vault.getAbstractFileByPath(sectorPath);
			if (!(sectorNote instanceof TFile)) continue;
			try {
				await handle(sectorNote, deleted);
			} catch (error) {
				new Notice(`Couldn't tidy up after deleting notes: ${error instanceof Error ? error.message : String(error)}`, 10000);
			}
		}
	};

	return (file, prevCache) => {
		const fm = prevCache?.frontmatter;
		const type = fm?.spacer_type;
		const id = fm?.spacer_id;
		if ((type !== "orbit" && type !== "system") || (typeof id !== "string" && typeof id !== "number")) return;
		const link = prevCache?.frontmatterLinks?.find((l) => l.key === "sector");
		const sector = link ? app.metadataCache.getFirstLinkpathDest(link.link, file.path) : null;
		if (!sector) return;
		queue.push({ path: file.path, spacerType: type, spacerId: String(id), sectorPath: sector.path });
		if (timer !== undefined) window.clearTimeout(timer);
		// Deleting a folder deletes its notes one by one: wait for the last.
		timer = window.setTimeout(() => void process(), 750);
	};
}
