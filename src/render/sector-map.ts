// Sector map: 32×40 hexes, subsector boundaries and labels, system markers
// coloured by star kind, and names where set. Pure.
import { SECTOR_HEIGHT, SECTOR_WIDTH, SUBSECTOR_IDS, formatHex, toLocalHex } from "../model/coordinates";
import { edgeNeighbours, gridSize, hexCenter, hexCorners, type HexGeometry } from "./hexgrid";
import { starGlyph } from "./glyphs";
import { isUnexplored, type MapModel } from "./model";
import { PALETTE, document, el, points, round, text } from "./svg";

const RADIUS = 14;
const MARGIN = 20;
const TITLE = 34;

/** Where the sector map draws its hexes, for finding the hex under a click. */
export const SECTOR_GEOMETRY: HexGeometry = { radius: RADIUS, originX: MARGIN, originY: MARGIN + TITLE };

export function renderSectorMap(model: MapModel): string {
	const g = SECTOR_GEOMETRY;
	const [gw, gh] = gridSize(RADIUS, SECTOR_WIDTH, SECTOR_HEIGHT);
	const width = gw + 2 * MARGIN;
	const height = gh + 2 * MARGIN + TITLE;
	const subsectorOf = (col: number, row: number): string | undefined =>
		col < 1 || row < 1 || col > SECTOR_WIDTH || row > SECTOR_HEIGHT ? undefined : toLocalHex({ x: col, y: row }).subsector;

	const hexes: string[] = [];
	const boundary: string[] = [];
	for (let col = 1; col <= SECTOR_WIDTH; col++) {
		for (let row = 1; row <= SECTOR_HEIGHT; row++) {
			const hex = formatHex(col, row);
			const corners = hexCorners(g, col, row);
			const subsector = subsectorOf(col, row);
			const unexplored = isUnexplored(model, hex);
			hexes.push(
				el("polygon", {
					id: `hex-${hex}`,
					"data-hex": hex,
					"data-subsector": subsector,
					...(model.exploration ? { "data-explored": String(!unexplored) } : {}),
					points: points(corners),
					fill: unexplored ? PALETTE.unexplored : PALETTE.hexFill,
					stroke: PALETTE.hexStroke,
					"stroke-width": 0.6,
				}),
			);
			edgeNeighbours(col, row).forEach(([nc, nr], k) => {
				if (subsectorOf(nc, nr) === subsector) return;
				const [x1, y1] = corners[k] as [number, number];
				const [x2, y2] = corners[(k + 1) % 6] as [number, number];
				boundary.push(`M${round(x1)},${round(y1)}L${round(x2)},${round(y2)}`);
			});
		}
	}

	const labels = SUBSECTOR_IDS.map((id, index) => {
		const col = (index % 4) * 8 + 4.5;
		const row = Math.floor(index / 4) * 10 + 5.5;
		const [cx, cy] = hexCenter(g, Math.floor(col), Math.floor(row));
		const subsector = model.subsectors.get(id);
		return (
			text(id, { x: cx + RADIUS * 0.75, y: cy, "text-anchor": "middle", "dominant-baseline": "middle", "font-size": 64, "font-weight": "bold", fill: PALETTE.faint, opacity: 0.55 }) +
			(subsector?.name
				? text(subsector.name, { id: `label-subsector-${id}`, x: cx + RADIUS * 0.75, y: cy + 46, "text-anchor": "middle", "font-size": 12, fill: PALETTE.dimText })
				: "")
		);
	});

	const systems = model.systems.map((s) => {
		const col = Number(s.hex.slice(0, 2));
		const row = Number(s.hex.slice(2));
		const [cx, cy] = hexCenter(g, col, row);
		return el(
			"g",
			{ id: `system-${s.hex}`, "data-hex": s.hex, "data-star": s.starKind, "data-name": s.label, "data-orbits": s.orbits.length },
			starGlyph(s.starKind, cx, cy - (s.name ? 2 : 0), RADIUS * 0.34) +
				(s.name
					? text(s.name, {
							id: `label-${s.hex}`,
							x: cx,
							y: cy + RADIUS * 0.8,
							"text-anchor": "middle",
							"font-size": 9,
							"font-weight": "bold",
							fill: PALETTE.text,
							stroke: PALETTE.background,
							"stroke-width": 2.5,
							"paint-order": "stroke",
						})
					: ""),
		);
	});

	const body = [
		text(`Sector ${model.sector}`, { x: MARGIN, y: MARGIN + 18, "font-size": 20, "font-weight": "bold", fill: PALETTE.text }),
		...(model.exploration
			? [
					text(`${model.explored.size.toLocaleString("en-US")} of ${(SECTOR_WIDTH * SECTOR_HEIGHT).toLocaleString("en-US")} hexes explored`, {
						id: "explored-count",
						x: width - MARGIN,
						y: MARGIN + 18,
						"text-anchor": "end",
						"font-size": 13,
						fill: PALETTE.dimText,
					}),
				]
			: []),
		el("g", { id: "hexes" }, hexes.join("")),
		el("g", { id: "subsector-labels" }, labels.join("")),
		el("path", { id: "subsector-boundaries", d: boundary.join(""), fill: "none", stroke: PALETTE.boundary, "stroke-width": 1.6, "stroke-linecap": "round" }),
		el("g", { id: "systems" }, systems.join("")),
	].join("\n");
	return document(width, height, `Sector ${model.sector}`, body, { "data-map": "sector", "data-sector": model.sector });
}
