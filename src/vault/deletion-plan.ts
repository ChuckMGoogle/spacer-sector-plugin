// What follows from deleting sector notes: the map files that go with them,
// the orbit counts that drop, and the maps to redraw. Pure.
import { parseSpacerId, type ParsedId } from "../model/ids";
import { mapFileName } from "../model/naming";
import { joinPath } from "./layout";

export interface NoteRef {
	path: string;
	spacerType: string;
	spacerId: string;
}

export interface DeletionPlan {
	/** Map files of deleted notes, to move to the trash if they exist. */
	maps: string[];
	/** Remaining systems that lost orbits, with their new orbit counts. */
	orbitCounts: { path: string; count: number }[];
	/** spacer_ids whose maps need redrawing. */
	redraw: string[];
	/** Orbit notes left behind by deleted systems. */
	orphans: string[];
}

function parsed(id: string): ParsedId | undefined {
	try {
		return parseSpacerId(id);
	} catch {
		return undefined;
	}
}

export function planDeletion(sector: string, mapsFolder: string, deleted: readonly NoteRef[], remaining: readonly NoteRef[]): DeletionPlan {
	const plan: DeletionPlan = { maps: [], orbitCounts: [], redraw: [], orphans: [] };
	// A note whose spacer_id another note still has (a copy, say) takes nothing with it.
	const stillThere = new Set(remaining.map((n) => `${n.spacerType}:${n.spacerId}`));
	const mapPath = (kind: "system" | "world", id: string) => joinPath(mapsFolder, mapFileName(sector, kind, id));
	const lostOrbits = new Set<string>();
	const lostSystems = new Set<string>();

	for (const note of deleted) {
		if (stillThere.has(`${note.spacerType}:${note.spacerId}`)) continue;
		const id = parsed(note.spacerId);
		if (note.spacerType === "orbit" && id?.type === "orbit") {
			plan.maps.push(mapPath("world", note.spacerId));
			lostOrbits.add(id.hex);
			plan.redraw.push(note.spacerId);
		} else if (note.spacerType === "system" && id?.type === "system") {
			plan.maps.push(mapPath("system", note.spacerId));
			lostSystems.add(id.hex);
			plan.redraw.push(note.spacerId);
		}
	}

	const orbitsOf = (hex: string) => remaining.filter((n) => n.spacerType === "orbit" && parsed(n.spacerId)?.type === "orbit" && n.spacerId.startsWith(`${hex}-`));
	for (const hex of lostOrbits) {
		if (lostSystems.has(hex)) continue;
		const system = remaining.find((n) => n.spacerType === "system" && n.spacerId === hex);
		if (system) plan.orbitCounts.push({ path: system.path, count: orbitsOf(hex).length });
	}
	for (const hex of lostSystems) plan.orphans.push(...orbitsOf(hex).map((n) => n.path));
	return plan;
}
