// What follows from deleting sector notes: the map files that go with them,
// the orbit and moon counts that drop, and the maps to redraw. Pure.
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
	/** Remaining systems that lost orbits, and planets that lost moons, with their new counts. */
	counts: { path: string; key: "orbit_count" | "moon_count"; count: number }[];
	/** spacer_ids whose maps need redrawing. */
	redraw: string[];
	/** Notes left behind by deleted systems and planets: orbits, moons and stations. */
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
	const plan: DeletionPlan = { maps: [], counts: [], redraw: [], orphans: [] };
	// A note whose spacer_id another note still has (a copy, say) takes nothing with it.
	const stillThere = new Set(remaining.map((n) => `${n.spacerType}:${n.spacerId}`));
	const mapPath = (kind: "system" | "world" | "moons", id: string) => joinPath(mapsFolder, mapFileName(sector, kind, id));
	const lostOrbits = new Set<string>();
	const lostSystems = new Set<string>();
	/** Planets (orbit ids) that lost moons, and planets deleted. */
	const lostMoons = new Set<string>();
	const lostPlanets = new Set<string>();

	for (const note of deleted) {
		if (stillThere.has(`${note.spacerType}:${note.spacerId}`)) continue;
		const id = parsed(note.spacerId);
		if (note.spacerType === "orbit" && id?.type === "orbit") {
			plan.maps.push(mapPath("world", note.spacerId), mapPath("moons", note.spacerId));
			lostOrbits.add(id.hex);
			lostPlanets.add(note.spacerId);
			plan.redraw.push(note.spacerId);
		} else if ((note.spacerType === "moon" && id?.type === "moon") || (note.spacerType === "station" && id?.type === "station")) {
			if (id.type === "moon") {
				plan.maps.push(mapPath("world", note.spacerId));
				lostMoons.add(`${id.hex}-${id.orbit}`);
			}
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
		if (system) plan.counts.push({ path: system.path, key: "orbit_count", count: orbitsOf(hex).length });
	}
	const aroundPlanet = (planet: string) =>
		remaining.filter((n) => {
			const id = parsed(n.spacerId);
			return (id?.type === "moon" || id?.type === "station") && n.spacerType === id.type && `${id.hex}-${id.orbit}` === planet;
		});
	for (const planetId of lostMoons) {
		if (lostPlanets.has(planetId)) continue;
		const planet = remaining.find((n) => n.spacerType === "orbit" && n.spacerId === planetId);
		if (planet) plan.counts.push({ path: planet.path, key: "moon_count", count: aroundPlanet(planetId).filter((n) => n.spacerType === "moon").length });
	}
	const orphans = new Set<string>();
	for (const hex of lostSystems) {
		for (const orbit of orbitsOf(hex)) {
			orphans.add(orbit.path);
			for (const n of aroundPlanet(orbit.spacerId)) orphans.add(n.path);
		}
	}
	for (const planetId of lostPlanets) for (const n of aroundPlanet(planetId)) orphans.add(n.path);
	plan.orphans.push(...orphans);
	return plan;
}
