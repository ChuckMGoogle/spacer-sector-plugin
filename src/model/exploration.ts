// Exploration sectors: sectors explored hex by hex instead of having every
// note created at the start. See §8.1 of docs/implementation-plan.md. Pure.
import { SUBSECTOR_IDS, type LocalHex } from "./coordinates";
import { dimensions, type Location, type Random, type StarSystem, type Subsector } from "./generator";

/** A d6, rolled as the generator rolls one. */
const die = (random: Random): number => Math.floor(random() * 6) + 1;

/** How a sector starts. */
export type SectorStart = "full" | "revealed" | "live";
/** The sector note's `exploration` property: absent for a fully rolled sector. */
export type Exploration = Exclude<SectorStart, "full">;

export const SECTOR_STARTS: readonly { value: SectorStart; label: string; description: string }[] = [
	{ value: "full", label: "Fully rolled", description: "Every system and orbit gets its note now." },
	{ value: "revealed", label: "Rolled, revealed as explored", description: "The sector is rolled now and kept hidden. Explore hex reveals one hex at a time." },
	{ value: "live", label: "Empty, rolled as explored", description: "Nothing exists until Explore hex rolls it." },
];

/** A revealed sector's hidden contents, in the sector folder. A fixed name, so renaming the sector leaves it alone. */
export const CONTENTS_FILE = "sector-contents.json";

export function explorationOf(fm: Record<string, unknown> | undefined): Exploration | undefined {
	const value = fm?.exploration;
	return value === "revealed" || value === "live" ? value : undefined;
}

/** Sector hexes in a subsector's `empty_hexes`, ignoring anything that isn't a hex number. */
export function emptyHexesOf(fm: Record<string, unknown> | undefined): string[] {
	const value = fm?.empty_hexes;
	const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
	return list.map((v) => (typeof v === "number" ? String(v).padStart(4, "0") : typeof v === "string" ? v.trim() : "")).filter((v) => /^\d{4}$/.test(v));
}

/** The web generator's export format, so a revealed sector's contents can be read like an import. */
export function sectorFileText(subsectors: readonly Subsector[], threshold: number | undefined): string {
	return JSON.stringify({ format: "loner-spacer-sector", version: 1, ...(threshold !== undefined ? { sectorThreshold: threshold } : {}), sector: subsectors });
}

function emptyLocations(): Location[] {
	const locations: Location[] = [];
	for (let y = 1; y <= dimensions.rows; y++) {
		for (let x = 1; x <= dimensions.columns; x++) {
			locations.push({ x, y, coordinate: `${String(x).padStart(2, "0")}${String(y).padStart(2, "0")}`, systemRoll: undefined, system: undefined });
		}
	}
	return locations;
}

/** The sector as an exploration sector starts: subsector names kept, no systems or location notes. */
export function unexploredSubsectors(subsectors?: readonly Subsector[]): Subsector[] {
	return SUBSECTOR_IDS.map((id) => {
		const name = subsectors?.find((s) => s.id === id)?.name;
		return { id, locations: emptyLocations(), ...(name ? { name } : {}) };
	});
}

export interface HexContents {
	system?: StarSystem;
	/** Notes attached to the hex in the hidden contents. */
	notes?: string;
}

/** What a revealed sector's hidden contents hold for a hex. */
export function revealHex(contents: readonly Subsector[], local: LocalHex): HexContents {
	const location = contents.find((s) => s.id === local.subsector)?.locations.find((l) => l.x === local.x && l.y === local.y);
	const notes = location?.notes?.trim();
	return { ...(location?.system ? { system: location.system } : {}), ...(notes ? { notes } : {}) };
}

/** The occupancy roll, as the generator makes it: a system on a d6 at or above the threshold. */
export function rollOccupancy(random: Random, threshold: number): { roll: number; occupied: boolean } {
	const roll = die(random);
	return { roll, occupied: roll >= threshold };
}

/** Hexes explored in a subsector: those holding a system and those found empty. */
export function exploredHexes(systemHexes: Iterable<string>, emptyHexes: Iterable<string>): Set<string> {
	return new Set([...systemHexes, ...emptyHexes]);
}
