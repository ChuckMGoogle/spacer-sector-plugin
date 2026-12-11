// Subsector map: 8×10 hexes with hex numbers, star glyph, system name or
// hex, and world count. Pure.
import { sectorHexNumber, subsectorHexLabel } from "../model/coordinates";
import { gridSize, hexCenter, hexCorners, hexHeight, type HexGeometry } from "./hexgrid";
import { starGlyph } from "./glyphs";
import { isUnexplored, type MapModel } from "./model";
import { PALETTE, document, el, points, text } from "./svg";

const RADIUS = 48;
const MARGIN = 20;
const TITLE = 52;

/** Where the subsector map draws its hexes, for finding the hex under a click. */
export const SUBSECTOR_GEOMETRY: HexGeometry = { radius: RADIUS, originX: MARGIN, originY: MARGIN + TITLE };

export function renderSubsectorMap(model: MapModel, subsector: string): string {
	const g = SUBSECTOR_GEOMETRY;
	const [gw, gh] = gridSize(RADIUS, 8, 10);
	const width = gw + 2 * MARGIN;
	const height = gh + 2 * MARGIN + TITLE;
	const h = hexHeight(RADIUS);
	const info = model.subsectors.get(subsector);
	const systems = new Map(model.systems.filter((s) => s.local.subsector === subsector).map((s) => [s.hex, s]));

	const cells: string[] = [];
	for (let x = 1; x <= 8; x++) {
		for (let y = 1; y <= 10; y++) {
			const local = { subsector, x, y };
			const hex = sectorHexNumber(local);
			const [cx, cy] = hexCenter(g, x, y);
			const system = systems.get(hex);
			const unexplored = isUnexplored(model, hex);
			const parts = [
				el("polygon", { points: points(hexCorners(g, x, y)), fill: unexplored ? PALETTE.unexplored : PALETTE.hexFill, stroke: PALETTE.hexStroke, "stroke-width": 1 }),
				text(hex, { x: cx, y: cy - h * 0.29, "text-anchor": "middle", "font-size": 11, fill: unexplored ? PALETTE.faint : PALETTE.dimText }),
			];
			if (unexplored) parts.push(text("unexplored", { x: cx, y: cy + 4, "text-anchor": "middle", "font-size": 10, "font-style": "italic", fill: PALETTE.faint }));
			if (system) {
				parts.push(starGlyph(system.starKind, cx, cy - 2, RADIUS * 0.19));
				if (system.name) {
					parts.push(text(system.name, { id: `label-${hex}`, x: cx, y: cy + h * 0.24, "text-anchor": "middle", "font-size": system.name.length > 14 ? 10 : 12, fill: PALETTE.text }));
				}
				parts.push(text(`${system.orbits.length} worlds`, { x: cx, y: cy + h * 0.4, "text-anchor": "middle", "font-size": 9.5, fill: PALETTE.dimText }));
			}
			cells.push(
				el(
					"g",
					{
						id: `hex-${hex}`,
						"data-hex": hex,
						"data-local": subsectorHexLabel(local),
						...(model.exploration ? { "data-explored": String(!unexplored) } : {}),
						...(system ? { "data-star": system.starKind, "data-name": system.label, "data-orbits": system.orbits.length } : {}),
					},
					parts.join(""),
				),
			);
		}
	}

	const title = info?.label ?? `Subsector ${subsector}`;
	const body = [
		text(title, { id: `label-subsector-${subsector}`, x: MARGIN, y: MARGIN + 20, "font-size": 22, "font-weight": "bold", fill: PALETTE.text }),
		text(`Subsector ${subsector} of sector ${model.sector}`, { x: MARGIN, y: MARGIN + 40, "font-size": 13, fill: PALETTE.dimText }),
		el("g", { id: "hexes" }, cells.join("")),
	].join("\n");
	return document(width, height, title, body, { "data-map": "subsector", "data-sector": model.sector, "data-subsector": subsector });
}
