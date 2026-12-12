// Which hex of a sector or subsector map, which orbit of a system map, or
// which body of a moon map lies under a point, in the map's own units. Pure.
import { SECTOR_HEIGHT, SECTOR_WIDTH, formatHex, parseSectorHex, toLocalHex, type LocalHex } from "../model/coordinates";
import { hexAt } from "./hexgrid";
import { SECTOR_GEOMETRY } from "./sector-map";
import { SUBSECTOR_GEOMETRY } from "./subsector-map";
import { SYSTEM_GEOMETRY } from "./system-map";

export type MapKind = "sector" | "subsector";

/** The hex under a point of a sector map, or of subsector `subsector`'s map. */
export function hexUnder(kind: MapKind, x: number, y: number, subsector?: string): LocalHex | undefined {
	if (kind === "sector") {
		const at = hexAt(SECTOR_GEOMETRY, SECTOR_WIDTH, SECTOR_HEIGHT, x, y);
		return at ? toLocalHex(parseSectorHex(formatHex(at[0], at[1]))) : undefined;
	}
	if (!subsector) return undefined;
	const at = hexAt(SUBSECTOR_GEOMETRY, 8, 10, x, y);
	return at ? { subsector, x: at[0], y: at[1] } : undefined;
}

/**
 * The slot under a point of a system map with `count` orbits, counted from 0
 * in drawing order. Each slot is a column of the row, a full row high.
 */
export function orbitSlotUnder(x: number, y: number, count: number): number | undefined {
	const { left, slot, perRow, axis, row } = SYSTEM_GEOMETRY;
	const column = Math.floor((x - left) / slot);
	const line = Math.floor((y - (axis - row / 2)) / row);
	if (column < 0 || column >= perRow || line < 0) return undefined;
	const index = line * perRow + column;
	return index < count ? index : undefined;
}

export type MapInfo =
	| { kind: "sector"; sector: string }
	| { kind: "subsector"; sector: string; subsector: string }
	/** `orbits`: orbit numbers in drawing order. */
	| { kind: "system"; sector: string; hex: string; orbits: number[] }
	/** `bodies`: the planet ("planet"), moons ("m1") and stations ("s1"), where they are drawn. */
	| { kind: "moons"; sector: string; planet: string; bodies: MapBody[] };

export interface MapBody {
	key: string;
	cx: number;
	cy: number;
	r: number;
	/** A ring around the centre, such as a satellite network, rather than a point. */
	ring: boolean;
}

/** The body under a point of a moon map: the nearest within reach, a little beyond its glyph. */
export function bodyUnder(bodies: readonly MapBody[], x: number, y: number): string | undefined {
	const REACH = 8;
	let best: { key: string; distance: number } | undefined;
	for (const b of bodies) {
		const d = Math.hypot(x - b.cx, y - b.cy);
		const distance = b.ring ? Math.abs(d - b.r) : d - b.r;
		if (distance <= REACH && (!best || distance < best.distance)) best = { key: b.key, distance };
	}
	return best?.key;
}

/** What a map file says about itself: on its root element, and for a system map its orbits. */
export function mapInfo(svg: string): MapInfo | undefined {
	const head = svg.slice(0, svg.indexOf(">", svg.indexOf("<svg")) + 1);
	const attr = (name: string) => new RegExp(`${name}="([^"]*)"`).exec(head)?.[1];
	const kind = attr("data-map");
	const raw = attr("data-sector");
	if (raw === undefined) return undefined;
	const sector = unescape(raw);
	if (kind === "sector") return { kind, sector };
	const subsector = attr("data-subsector");
	if (kind === "subsector" && subsector) return { kind, sector, subsector };
	const hex = attr("data-hex");
	if (kind === "system" && hex) return { kind, sector, hex, orbits: [...svg.matchAll(/data-orbit="(\d+)"/g)].map((m) => Number(m[1])) };
	const planet = attr("data-planet");
	if (kind === "moons" && planet) {
		const bodies = [...svg.matchAll(/<g data-body="([^"]+)" data-cx="([\d.-]+)" data-cy="([\d.-]+)" data-r="([\d.]+)"([^>]*)>/g)].map((m) => ({
			key: m[1] as string,
			cx: Number(m[2]),
			cy: Number(m[3]),
			r: Number(m[4]),
			ring: (m[5] ?? "").includes('data-ring="1"'),
		}));
		return { kind, sector, planet, bodies };
	}
	return undefined;
}

function unescape(text: string): string {
	return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
