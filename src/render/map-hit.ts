// Which hex of a sector or subsector map lies under a point, in the map's own
// units. Pure.
import { SECTOR_HEIGHT, SECTOR_WIDTH, formatHex, parseSectorHex, toLocalHex, type LocalHex } from "../model/coordinates";
import { hexAt } from "./hexgrid";
import { SECTOR_GEOMETRY } from "./sector-map";
import { SUBSECTOR_GEOMETRY } from "./subsector-map";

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

/** What a map file says about itself on its root element. */
export function mapInfo(svg: string): { kind: MapKind; sector: string; subsector?: string } | undefined {
	const head = svg.slice(0, svg.indexOf(">") + 1);
	const attr = (name: string) => new RegExp(`${name}="([^"]*)"`).exec(head)?.[1];
	const kind = attr("data-map");
	const sector = attr("data-sector");
	if ((kind !== "sector" && kind !== "subsector") || sector === undefined) return undefined;
	const subsector = attr("data-subsector");
	return { kind, sector: unescape(sector), ...(subsector ? { subsector } : {}) };
}

function unescape(text: string): string {
	return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
