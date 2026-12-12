// World map: the unfolded icosahedron, its hexes coloured by terrain, a
// title block and a legend of the terrain that appears. Pure.
import { BARREN, defaultWorldType } from "../model/properties";
import type { BodyScale } from "../model/worlds";
import { faces, LAYOUT_HEIGHT, LAYOUT_WIDTH, type Vec2 } from "../worldgen/icosahedron";
import { TERRAINS, type Terrain, type World } from "../worldgen/terrain";
import { PALETTE, document, el, escapeXml, points, text } from "./svg";

export interface WorldInfo {
	sector: string;
	spacerId: string;
	/** Note name: the world's name or its placeholder. */
	label: string;
	kind: string;
	worldType?: string;
	feature?: string;
	scale: BodyScale;
}

const MARGIN = 20;
const SIDE = 180;
const TITLE = 64;
const LEGEND_ROW = 28;
const LEGEND_FONT = 15;
const SWATCH = 16;
const OUTLINE = "#11151c";

/** The id of the title text, which renames update in place. */
export const WORLD_TITLE_ID = "world-title";

const fmt = (n: number): string => n.toLocaleString("en-US");

function hexCorners(cx: number, cy: number, r: number): Vec2[] {
	return [-90, -30, 30, 90, 150, 210].map((deg) => {
		const a = (deg * Math.PI) / 180;
		return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
	});
}

interface LegendItem {
	label: string;
	swatch: (x: number, y: number) => string;
}

export function worldSubtitle(info: WorldInfo, world: World): string {
	const worldType = info.worldType ?? defaultWorldType(info.kind) ?? "Unknown";
	const parts = [
		info.kind === "moon" ? `${worldType} moon` : `${worldType} ${info.kind === "rocky" ? "rocky " : ""}world`,
		`size ${info.scale.size}`,
		`${fmt(info.scale.diameter_km)} km`,
		`hexes of ${fmt(info.scale.hex_km)} km`,
		...(worldType !== BARREN ? [`${Math.round(world.water * 100)}% water`] : []),
		...(info.feature ? [info.feature] : []),
	];
	return parts.join(" · ");
}

export function renderWorldMap(world: World, info: WorldInfo): string {
	const width = MARGIN * 2 + LAYOUT_WIDTH * SIDE;
	const top = MARGIN + TITLE;
	const mapHeight = LAYOUT_HEIGHT * SIDE;
	const at = ([x, y]: Vec2): Vec2 => [MARGIN + x * SIDE, top + y * SIDE];
	const r = SIDE / world.n / Math.sqrt(3);

	const defs = [
		el("polygon", { id: "hex", points: points(hexCorners(0, 0, r)) }),
		el(
			"pattern",
			{ id: "storm", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(35)" },
			el("rect", { width: 6, height: 6, fill: "#ffffff", "fill-opacity": 0.12 }) + el("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "#ffffff", "stroke-width": 2, "stroke-opacity": 0.6 }),
		),
	];
	const used = new Set<Terrain>();
	let caves = false;
	let storms = false;
	let cities = false;

	const faceList = faces();
	const groups = faceList.map((face) => {
		const id = `face-${String(face.index).padStart(2, "0")}`;
		defs.push(el("clipPath", { id: `clip-${id}` }, el("polygon", { points: points(face.corners.map(at)) })));
		const shapes: string[] = [];
		const overlays: string[] = [];
		for (const hex of world.hexes) {
			if (hex.face !== face.index) continue;
			const cell = world.cells.get(hex.key);
			if (!cell) continue;
			used.add(cell.terrain);
			const [cx, cy] = at(hex.at);
			shapes.push(
				el("use", {
					id: `world-hex-f${String(face.index).padStart(2, "0")}-${String(hex.index).padStart(3, "0")}`,
					href: "#hex",
					x: cx,
					y: cy,
					"data-terrain": cell.terrain,
					...(cell.cave ? { "data-cave": "true" } : {}),
					...(cell.storm ? { "data-storm": "true" } : {}),
					...(cell.city ? { "data-city": "true" } : {}),
				}),
			);
			if (cell.storm) {
				storms = true;
				overlays.push(el("use", { href: "#hex", x: cx, y: cy, fill: "url(#storm)", stroke: "none" }));
			}
			if (cell.cave) {
				caves = true;
				overlays.push(caveMark(cx, cy, r));
			}
			if (cell.city) {
				cities = true;
				overlays.push(cityMark(cx, cy, r));
			}
		}
		return el("g", { id, "clip-path": `url(#clip-${id})` }, el("g", { stroke: "#000000", "stroke-opacity": 0.28, "stroke-width": 0.7 }, shapes.join("")) + overlays.join(""));
	});

	const outlines = faceList.map((face) => el("polygon", { points: points(face.corners.map(at)), fill: "none", stroke: OUTLINE, "stroke-width": 1.6, "stroke-linejoin": "round" }));

	// Legend: only what the map shows, in TERRAINS order.
	const items: LegendItem[] = (Object.keys(TERRAINS) as Terrain[])
		.filter((t) => used.has(t))
		.map((t) => ({ label: TERRAINS[t].name, swatch: (x, y) => el("rect", { x, y: y - 13, width: SWATCH, height: SWATCH, rx: 2, fill: TERRAINS[t].colour }) }));
	if (caves) items.push({ label: "Caves", swatch: (x, y) => el("rect", { x, y: y - 13, width: SWATCH, height: SWATCH, rx: 2, fill: "#6e645c" }) + caveMark(x + 8, y - 5, 12) });
	if (storms) items.push({ label: "Storm belt", swatch: (x, y) => el("rect", { x, y: y - 13, width: SWATCH, height: SWATCH, rx: 2, fill: "#2e8090" }) + el("rect", { x, y: y - 13, width: SWATCH, height: SWATCH, rx: 2, fill: "url(#storm)" }) });
	if (cities) items.push({ label: "Floating city", swatch: (x, y) => el("rect", { x, y: y - 13, width: SWATCH, height: SWATCH, rx: 2, fill: "#2e8090" }) + cityMark(x + 8, y - 5, 14) });

	const legend: string[] = [];
	let x = MARGIN;
	let row = 0;
	const legendTop = top + mapHeight + 34;
	for (const item of items) {
		const itemWidth = 26 + item.label.length * 8.5 + 20;
		if (x + itemWidth > width - MARGIN) {
			x = MARGIN;
			row++;
		}
		const y = legendTop + row * LEGEND_ROW;
		legend.push(item.swatch(x, y) + text(item.label, { x: x + 23, y, "font-size": LEGEND_FONT, fill: PALETTE.text }));
		x += itemWidth;
	}
	const height = legendTop + (row + 1) * LEGEND_ROW - 6 + MARGIN;

	// Hex fills come from their terrain, which keeps the file small.
	const style = [...used].map((t) => `[data-terrain="${t}"]{fill:${TERRAINS[t].colour}}`).join("");
	const body = [
		`<style>${style}</style>`,
		el("defs", {}, defs.join("")),
		text(info.label, { id: WORLD_TITLE_ID, x: MARGIN, y: MARGIN + 22, "font-size": 22, "font-weight": "bold", fill: PALETTE.text }),
		text(worldSubtitle(info, world), { x: MARGIN, y: MARGIN + 44, "font-size": 13, fill: PALETTE.dimText }),
		text(`${info.sector} · orbit ${info.spacerId}`, { x: width - MARGIN, y: MARGIN + 22, "text-anchor": "end", "font-size": 13, fill: PALETTE.dimText }),
		el("g", { id: "faces" }, groups.join("\n")),
		el("g", { id: "triangles" }, outlines.join("")),
		el("g", { id: "legend" }, legend.join("")),
	].join("\n");
	return document(width, height, info.label, body, {
		"data-map": "world",
		"data-sector": info.sector,
		"data-spacer-id": info.spacerId,
		"data-hexes-per-edge": world.n,
		"data-hex-km": info.scale.hex_km,
	});
}

function caveMark(cx: number, cy: number, r: number): string {
	const s = Math.max(2.5, r * 0.32);
	return el("path", { d: `M${cx - s} ${cy + s * 0.6} A${s} ${s} 0 0 1 ${cx + s} ${cy + s * 0.6} Z`, fill: "#141414", stroke: "#d8d0c4", "stroke-width": 0.8 });
}

function cityMark(cx: number, cy: number, r: number): string {
	const s = Math.max(3, r * 0.38);
	return el("circle", { cx, cy, r: s, fill: "none", stroke: "#ffd34d", "stroke-width": 1.6 }) + el("circle", { cx, cy, r: s * 0.35, fill: "#ffd34d" });
}

/** Puts a new name in a world map's title, leaving the terrain as drawn. */
export function setWorldTitle(svg: string, label: string): string {
	const safe = escapeXml(label);
	return svg
		.replace(/<title>[^<]*<\/title>/, `<title>${safe}</title>`)
		.replace(new RegExp(`(<text id="${WORLD_TITLE_ID}"[^>]*>)[^<]*(</text>)`), `$1${safe}$2`);
}
