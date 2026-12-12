// Note and map file names. See "Naming" in docs/implementation-plan.md.
import type { MapKind } from "./types";

// Not allowed in file names on some platform, plus characters that break
// wikilinks (# ^ [ ] |).
const UNSAFE = /[/\\:*?"<>|#^[\]]+/g;

/**
 * Makes a name safe as a note file name: unsafe characters become spaces,
 * whitespace collapses, and leading dots and trailing dots or spaces go.
 * Returns "" if nothing usable is left.
 */
export function sanitizeName(name: string): string {
	return name
		.replace(UNSAFE, " ")
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^\.+/, "")
		.replace(/[.\s]+$/, "")
		.trim();
}

export interface NoteName {
	/** File name without extension. */
	basename: string;
	/** The original name, when sanitizing changed it; goes into `aliases`. */
	alias?: string;
}

/** The note name for an item: its own name when it has a usable one, else its placeholder. */
export function noteName(name: string | undefined, placeholder: string): NoteName {
	const original = name?.trim() ?? "";
	const basename = sanitizeName(original);
	if (!basename) return { basename: placeholder };
	return basename === original ? { basename } : { basename, alias: original };
}

export function subsectorPlaceholder(sector: string, subsector: string): string {
	return `${sector} Subsector ${subsector}`;
}

export function systemPlaceholder(sector: string, hex: string): string {
	return `${sector} ${hex}`;
}

/** Follows the system's current name, e.g. "Alpha 1303 Orbit 3", or "Kestrel Orbit 3" once the system is named. */
export function orbitPlaceholder(systemName: string, orbit: number): string {
	return `${systemName} Orbit ${orbit}`;
}

/** Follows the planet's current name, e.g. "Kestrel Orbit 3 Moon 1", or "Haven Moon 1" once the planet is named. */
export function moonPlaceholder(orbitName: string, moon: number): string {
	return `${orbitName} Moon ${moon}`;
}

export function stationPlaceholder(orbitName: string, station: number): string {
	return `${orbitName} Station ${station}`;
}

/** An item is named when its note's file name differs from its placeholder. */
export function isNamed(basename: string, placeholder: string): boolean {
	return basename !== placeholder;
}

/**
 * Map files are named by fixed identifiers and don't change when items are
 * named: "Alpha sector.svg", "Alpha subsector A.svg", "Alpha system 1303.svg",
 * "Alpha world 1303-3.svg", "Alpha world 1303-3-m1.svg", "Alpha moons 1303-3.svg".
 */
export function mapFileName(sector: string, kind: MapKind, id?: string): string {
	if (kind === "sector") return `${sector} sector.svg`;
	if (!id) throw new Error(`A ${kind} map needs an id`);
	return `${sector} ${kind} ${id}.svg`;
}

/** True when a file name is one of the sector's map files. */
export function isMapFileOf(sector: string, fileName: string): boolean {
	if (!fileName.startsWith(`${sector} `) || !fileName.endsWith(".svg")) return false;
	const rest = fileName.slice(sector.length + 1, -4);
	return /^(sector|subsector [A-P]|system \d{4}|world \d{4}-\d+(-m\d+)?|moons \d{4}-\d+)$/.test(rest);
}
