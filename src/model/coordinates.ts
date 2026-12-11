// Subsectors A–P sit in a 4×4 grid, A–D on the top row. Each is 8×10 hexes
// with local coordinates 0101–0810. Sector-wide hexes run 0101–3240.
import { dimensions } from "./generator";

const { sectorColumns, sectorRows, columns, rows } = dimensions;

export const SUBSECTOR_IDS: readonly string[] = Array.from({ length: sectorColumns * sectorRows }, (_, i) =>
	String.fromCharCode(65 + i),
);

export const SECTOR_WIDTH = sectorColumns * columns; // 32
export const SECTOR_HEIGHT = sectorRows * rows; // 40

export interface LocalHex {
	subsector: string;
	x: number;
	y: number;
}

export interface SectorHex {
	x: number;
	y: number;
}

export function isSubsectorId(id: string): boolean {
	return SUBSECTOR_IDS.includes(id);
}

export function subsectorIndex(id: string): number {
	const index = SUBSECTOR_IDS.indexOf(id);
	if (index < 0) throw new RangeError(`Not a subsector: ${id}`);
	return index;
}

export function subsectorGridPosition(id: string): { col: number; row: number } {
	const index = subsectorIndex(id);
	return { col: index % sectorColumns, row: Math.floor(index / sectorColumns) };
}

export function toSectorHex({ subsector, x, y }: LocalHex): SectorHex {
	if (!isLocalInRange(x, y)) throw new RangeError(`Not a subsector hex: ${x},${y}`);
	const { col, row } = subsectorGridPosition(subsector);
	return { x: x + columns * col, y: y + rows * row };
}

export function toLocalHex({ x, y }: SectorHex): LocalHex {
	if (!isSectorInRange(x, y)) throw new RangeError(`Not a sector hex: ${x},${y}`);
	const col = Math.floor((x - 1) / columns);
	const row = Math.floor((y - 1) / rows);
	const subsector = SUBSECTOR_IDS[row * sectorColumns + col];
	if (subsector === undefined) throw new RangeError(`Not a sector hex: ${x},${y}`);
	return { subsector, x: x - columns * col, y: y - rows * row };
}

/** Formats a hex as XXYY, e.g. 1303. */
export function formatHex(x: number, y: number): string {
	return String(x).padStart(2, "0") + String(y).padStart(2, "0");
}

/** Parses a sector-wide XXYY hex number. */
export function parseSectorHex(hex: string): SectorHex {
	const match = /^(\d{2})(\d{2})$/.exec(hex);
	const x = Number(match?.[1]);
	const y = Number(match?.[2]);
	if (!match || !isSectorInRange(x, y)) throw new RangeError(`Not a sector hex: ${hex}`);
	return { x, y };
}

/** Sector-wide hex number for a subsector location, e.g. B 0503 → 1303. */
export function sectorHexNumber(local: LocalHex): string {
	const { x, y } = toSectorHex(local);
	return formatHex(x, y);
}

/** The generator's local form, kept as a property for cross-reference, e.g. "B 0503". */
export function subsectorHexLabel(local: LocalHex): string {
	if (!isLocalInRange(local.x, local.y)) throw new RangeError(`Not a subsector hex: ${local.x},${local.y}`);
	subsectorIndex(local.subsector);
	return `${local.subsector} ${formatHex(local.x, local.y)}`;
}

function isLocalInRange(x: number, y: number): boolean {
	return Number.isInteger(x) && Number.isInteger(y) && x >= 1 && x <= columns && y >= 1 && y <= rows;
}

function isSectorInRange(x: number, y: number): boolean {
	return Number.isInteger(x) && Number.isInteger(y) && x >= 1 && x <= SECTOR_WIDTH && y >= 1 && y <= SECTOR_HEIGHT;
}
