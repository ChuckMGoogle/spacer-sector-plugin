// Which map files to draw, and their content. Pure.
import { parseSectorHex, toLocalHex } from "../model/coordinates";
import { parseSpacerId } from "../model/ids";
import { mapFileName } from "../model/naming";
import { joinPath } from "../vault/layout";
import type { MapModel } from "./model";
import { renderSectorMap } from "./sector-map";
import { renderSubsectorMap } from "./subsector-map";
import { renderSystemMap } from "./system-map";

export interface MapSelection {
	sector?: boolean;
	subsectors?: Iterable<string> | "all";
	systems?: Iterable<string> | "all";
}

export const ALL_MAPS: MapSelection = { sector: true, subsectors: "all", systems: "all" };

export interface MapFile {
	path: string;
	render: () => string;
}

export function mapFiles(model: MapModel, mapsFolder: string, selection: MapSelection): MapFile[] {
	const files: MapFile[] = [];
	const path = (kind: Parameters<typeof mapFileName>[1], id?: string) => joinPath(mapsFolder, mapFileName(model.sector, kind, id));
	if (selection.sector) files.push({ path: path("sector"), render: () => renderSectorMap(model) });

	const subsectors = selection.subsectors === "all" ? [...model.subsectors.keys()] : [...new Set(selection.subsectors ?? [])];
	for (const id of subsectors.sort()) {
		if (model.subsectors.has(id)) files.push({ path: path("subsector", id), render: () => renderSubsectorMap(model, id) });
	}

	const known = new Set(model.systems.map((s) => s.hex));
	const systems = selection.systems === "all" ? [...known] : [...new Set(selection.systems ?? [])];
	for (const hex of systems.sort()) {
		if (known.has(hex)) files.push({ path: path("system", hex), render: () => renderSystemMap(model, hex) });
	}
	return files;
}

/** Maps showing a system: the sector map, its subsector's map and its own. */
export function mapsShowingSystem(model: MapModel, hex: string): MapSelection {
	const system = model.systems.find((s) => s.hex === hex);
	return { sector: true, subsectors: system ? [system.local.subsector] : [], systems: [hex] };
}

const subsectorOfHex = (hex: string): string => toLocalHex(parseSectorHex(hex)).subsector;

/** Maps that show an item, for redrawing after it changes. */
export function mapsShowing(spacerId: string): MapSelection {
	const id = parseSpacerId(spacerId);
	switch (id.type) {
		case "sector":
			return ALL_MAPS;
		case "subsector":
			return { sector: true, subsectors: [id.subsector] };
		case "system":
			return { sector: true, subsectors: [subsectorOfHex(id.hex)], systems: [id.hex] };
		default:
			return { subsectors: [subsectorOfHex(id.hex)], systems: [id.hex] };
	}
}

/** An item's own map. Orbits have world maps, drawn separately. */
export function ownMap(spacerId: string): MapSelection | undefined {
	const id = parseSpacerId(spacerId);
	switch (id.type) {
		case "sector":
			return { sector: true };
		case "subsector":
			return { subsectors: [id.subsector] };
		case "system":
			return { systems: [id.hex] };
		default:
			return undefined;
	}
}
