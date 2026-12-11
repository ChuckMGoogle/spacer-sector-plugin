// Where each kind of file lives. The layout is by type: each sector has the
// same five folders however large it grows. See §4 of the plan.
import type { SpacerSettings } from "../settings";

export interface SectorFolders {
	root: string;
	subsectors: string;
	systems: string;
	orbits: string;
	maps: string;
	bases: string;
}

/** Joins vault path segments, dropping empty ones and stray slashes. */
export function joinPath(...parts: string[]): string {
	return parts
		.flatMap((p) => p.split("/"))
		.map((p) => p.trim())
		.filter((p) => p.length > 0)
		.join("/");
}

export function sectorFolders(sector: string, settings: SpacerSettings): SectorFolders {
	const root = joinPath(settings.sectorsFolder, sector);
	return {
		root,
		subsectors: joinPath(root, "Subsectors"),
		systems: joinPath(root, "Systems"),
		orbits: joinPath(root, "Orbits"),
		maps: settings.mapsFolder.trim() ? joinPath(settings.mapsFolder) : joinPath(root, "Maps"),
		bases: settings.basesFolder.trim() ? joinPath(settings.basesFolder) : root,
	};
}

/** Path of a Markdown note. */
export function notePath(folder: string, basename: string): string {
	return joinPath(folder, `${basename}.md`);
}

/** A link with a full vault path, shown with the note's name. */
export function noteLink(path: string): string {
	const target = path.replace(/\.md$/, "");
	const display = target.slice(target.lastIndexOf("/") + 1);
	return `[[${target}|${display}]]`;
}
