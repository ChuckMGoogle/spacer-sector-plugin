// spacer_id values: sector "S", subsector "A", system "1303", orbit "1303-3",
// moon "1303-3-m1". Unique within a sector, and they never change.
import { isSubsectorId, parseSectorHex } from "./coordinates";
import type { SpacerType } from "./types";

export const SECTOR_ID = "S";

export type ParsedId =
	| { type: "sector" }
	| { type: "subsector"; subsector: string }
	| { type: "system"; hex: string }
	| { type: "orbit"; hex: string; orbit: number }
	| { type: "moon"; hex: string; orbit: number; moon: number };

export function subsectorId(subsector: string): string {
	if (!isSubsectorId(subsector)) throw new RangeError(`Not a subsector: ${subsector}`);
	return subsector;
}

export function systemId(hex: string): string {
	parseSectorHex(hex);
	return hex;
}

export function orbitId(hex: string, orbit: number): string {
	return `${systemId(hex)}-${positive(orbit, "orbit")}`;
}

export function moonId(hex: string, orbit: number, moon: number): string {
	return `${orbitId(hex, orbit)}-m${positive(moon, "moon")}`;
}

export function parseSpacerId(id: string): ParsedId {
	if (id === SECTOR_ID) return { type: "sector" };
	if (isSubsectorId(id)) return { type: "subsector", subsector: id };
	const match = /^(\d{4})(?:-(\d+)(?:-m(\d+))?)?$/.exec(id);
	if (!match?.[1]) throw new RangeError(`Not a spacer_id: ${id}`);
	const hex = systemId(match[1]);
	if (match[2] === undefined) return { type: "system", hex };
	const orbit = positive(Number(match[2]), "orbit");
	if (match[3] === undefined) return { type: "orbit", hex, orbit };
	return { type: "moon", hex, orbit, moon: positive(Number(match[3]), "moon") };
}

export function spacerTypeOf(id: string): SpacerType {
	return parseSpacerId(id).type;
}

function positive(n: number, what: string): number {
	if (!Number.isInteger(n) || n < 1) throw new RangeError(`Not a valid ${what} number: ${n}`);
	return n;
}
