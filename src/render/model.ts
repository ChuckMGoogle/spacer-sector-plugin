// What the sector, subsector and system maps show, read from notes'
// current names and properties. Pure: works on planned notes and on notes
// read from the vault alike.
import { parseSectorHex, toLocalHex, type LocalHex } from "../model/coordinates";
import { parseSpacerId } from "../model/ids";
import { orbitPlaceholder, subsectorPlaceholder, systemPlaceholder } from "../model/naming";

export interface NoteRecord {
	basename: string;
	spacerType: string;
	spacerId: string;
	frontmatter: Record<string, unknown>;
}

export interface MapOrbit {
	number: number;
	kind: string;
	/** Note name. */
	label: string;
	/** Set when the orbit has been named. */
	name?: string;
}

export interface MapSystem {
	hex: string;
	local: LocalHex;
	starKind: string;
	starName: string;
	label: string;
	name?: string;
	orbits: MapOrbit[];
}

export interface MapSubsector {
	id: string;
	label: string;
	name?: string;
}

export interface MapModel {
	sector: string;
	subsectors: Map<string, MapSubsector>;
	systems: MapSystem[];
}

const str = (v: unknown): string => (typeof v === "string" || typeof v === "number" ? String(v) : "");

export function buildModel(sector: string, records: readonly NoteRecord[]): MapModel {
	const subsectors = new Map<string, MapSubsector>();
	const systems = new Map<string, MapSystem>();
	const orbits: { hex: string; number: number; record: NoteRecord }[] = [];

	for (const record of records) {
		let id;
		try {
			id = parseSpacerId(record.spacerId);
		} catch {
			continue;
		}
		if (id.type === "subsector") {
			const placeholder = subsectorPlaceholder(sector, id.subsector);
			subsectors.set(id.subsector, {
				id: id.subsector,
				label: record.basename,
				...(record.basename !== placeholder ? { name: record.basename } : {}),
			});
		} else if (id.type === "system") {
			const placeholder = systemPlaceholder(sector, id.hex);
			systems.set(id.hex, {
				hex: id.hex,
				local: toLocalHex(parseSectorHex(id.hex)),
				starKind: str(record.frontmatter.star_kind),
				starName: str(record.frontmatter.star),
				label: record.basename,
				...(record.basename !== placeholder ? { name: record.basename } : {}),
				orbits: [],
			});
		} else if (id.type === "orbit") {
			orbits.push({ hex: id.hex, number: id.orbit, record });
		}
	}

	for (const { hex, number, record } of orbits) {
		const system = systems.get(hex);
		if (!system) continue;
		const placeholder = orbitPlaceholder(system.label, number);
		system.orbits.push({
			number,
			kind: str(record.frontmatter.kind),
			label: record.basename,
			...(record.basename !== placeholder ? { name: record.basename } : {}),
		});
	}
	for (const system of systems.values()) system.orbits.sort((a, b) => a.number - b.number);

	return { sector, subsectors, systems: [...systems.values()].sort((a, b) => a.hex.localeCompare(b.hex)) };
}
