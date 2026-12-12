// System map: the star on the left and one slot per orbit, each with a glyph
// for its kind, its number and its name. Long systems wrap onto more rows so
// the map stays readable at note width. Pure.
import { subsectorHexLabel } from "../model/coordinates";
import { orbitGlyph, starGlyph } from "./glyphs";
import type { MapModel } from "./model";
import { PALETTE, document, el, text } from "./svg";

const MARGIN = 20;
const STAR_SLOT = 110;
const SLOT = 92;
const HEIGHT = 200;
/** Orbit slots per row before wrapping. */
export const PER_ROW = 6;
const ROW = 120;
/** The first row's axis. */
const AXIS = 130;

/** Where orbit slots sit, for finding the one under a click. */
export const SYSTEM_GEOMETRY = { left: MARGIN + STAR_SLOT, slot: SLOT, perRow: PER_ROW, axis: AXIS, row: ROW } as const;

/** Under a planet: a dot per moon, then a small square per station, each run cut short with "+n". */
function satelliteDots(moons: number, stations: number, cx: number, y: number): string {
	if (moons + stations === 0) return "";
	const STEP = 6;
	const parts: string[] = [];
	let x = 0;
	const run = (count: number, max: number, mark: (x: number) => string) => {
		if (count === 0) return;
		if (parts.length > 0) x += 4;
		for (let i = 0; i < Math.min(count, max); i++, x += STEP) parts.push(mark(x));
		if (count > max) {
			parts.push(text(`+${count - max}`, { x: x - 2, y: y + 3, "font-size": 8, fill: PALETTE.dimText }));
			x += 12;
		}
	};
	run(moons, 5, (at) => el("circle", { cx: at, cy: y, r: 2.2, fill: PALETTE.text }));
	run(stations, 3, (at) => el("rect", { x: at - 2, y: y - 2, width: 4, height: 4, fill: PALETTE.dimText }));
	// Centre the row under the planet.
	const shift = cx - (x - STEP) / 2;
	return el("g", { class: "satellites", "data-moons": moons, "data-stations": stations, transform: `translate(${Math.round(shift * 100) / 100} 0)` }, parts.join(""));
}

export function renderSystemMap(model: MapModel, hex: string): string {
	const system = model.systems.find((s) => s.hex === hex);
	if (!system) throw new Error(`No system at ${hex}`);
	const columns = Math.min(PER_ROW, Math.max(1, system.orbits.length));
	const rows = Math.max(1, Math.ceil(system.orbits.length / PER_ROW));
	const width = MARGIN * 2 + STAR_SLOT + columns * SLOT;
	const height = HEIGHT + (rows - 1) * ROW;
	const axis = AXIS;
	const rowAxis = (row: number) => axis + row * ROW;

	const slots = system.orbits.map((orbit, i) => {
		const cx = MARGIN + STAR_SLOT + (i % PER_ROW) * SLOT + SLOT / 2;
		const cy = rowAxis(Math.floor(i / PER_ROW));
		const label = orbit.name ?? `Orbit ${orbit.number}`;
		return el(
			"g",
			{ id: `orbit-${orbit.number}`, "data-orbit": orbit.number, "data-kind": orbit.kind, "data-name": orbit.label },
			text(String(orbit.number), { x: cx, y: cy - 42, "text-anchor": "middle", "font-size": 12, fill: PALETTE.dimText }) +
				orbitGlyph(orbit.kind, cx, cy, 14) +
				satelliteDots(orbit.moons, orbit.stations, cx, cy + 24) +
				text(label, {
					id: `label-orbit-${orbit.number}`,
					x: cx,
					y: cy + 40,
					"text-anchor": "middle",
					"font-size": label.length > 14 ? 9 : 11,
					fill: orbit.name ? PALETTE.text : PALETTE.dimText,
				}),
		);
	});

	const title = system.label;
	const body = [
		text(title, { id: `label-${hex}`, x: MARGIN, y: MARGIN + 20, "font-size": 20, "font-weight": "bold", fill: PALETTE.text }),
		text(`${system.starName} · hex ${hex} (${subsectorHexLabel(system.local)})`, {
			x: MARGIN,
			y: MARGIN + 40,
			"font-size": 12,
			fill: PALETTE.dimText,
		}),
		el("line", { x1: MARGIN + 40, y1: axis, x2: width - MARGIN, y2: axis, stroke: PALETTE.faint, "stroke-width": 1.5 }),
		...Array.from({ length: rows - 1 }, (_, r) =>
			el("line", {
				x1: MARGIN + STAR_SLOT,
				y1: rowAxis(r + 1),
				x2: width - MARGIN,
				y2: rowAxis(r + 1),
				stroke: PALETTE.faint,
				"stroke-width": 1.5,
				"stroke-dasharray": "4 4",
			}),
		),
		el("g", { id: "star", "data-star": system.starKind }, starGlyph(system.starKind, MARGIN + 45, axis, 32)),
		el("g", { id: "orbits" }, slots.join("")),
		system.orbits.length === 0 ? text("No orbits yet", { x: MARGIN + STAR_SLOT + SLOT / 2, y: axis + 4, "text-anchor": "middle", "font-size": 11, fill: PALETTE.dimText }) : "",
	].join("\n");
	return document(width, height, title, body, { "data-map": "system", "data-sector": model.sector, "data-hex": hex });
}
