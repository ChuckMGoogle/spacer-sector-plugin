// System map: a strip with the star on the left and one slot per orbit,
// each with a glyph for its kind, its number and its name. Pure.
import { subsectorHexLabel } from "../model/coordinates";
import { orbitGlyph, starGlyph } from "./glyphs";
import type { MapModel } from "./model";
import { PALETTE, document, el, text } from "./svg";

const MARGIN = 20;
const STAR_SLOT = 110;
const SLOT = 92;
const HEIGHT = 200;

export function renderSystemMap(model: MapModel, hex: string): string {
	const system = model.systems.find((s) => s.hex === hex);
	if (!system) throw new Error(`No system at ${hex}`);
	const width = MARGIN * 2 + STAR_SLOT + Math.max(1, system.orbits.length) * SLOT;
	const axis = 130;

	const slots = system.orbits.map((orbit, i) => {
		const cx = MARGIN + STAR_SLOT + i * SLOT + SLOT / 2;
		const label = orbit.name ?? `Orbit ${orbit.number}`;
		return el(
			"g",
			{ id: `orbit-${orbit.number}`, "data-orbit": orbit.number, "data-kind": orbit.kind, "data-name": orbit.label },
			text(String(orbit.number), { x: cx, y: axis - 42, "text-anchor": "middle", "font-size": 12, fill: PALETTE.dimText }) +
				orbitGlyph(orbit.kind, cx, axis, 14) +
				text(label, {
					id: `label-orbit-${orbit.number}`,
					x: cx,
					y: axis + 40,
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
		el("g", { id: "star", "data-star": system.starKind }, starGlyph(system.starKind, MARGIN + 45, axis, 32)),
		el("g", { id: "orbits" }, slots.join("")),
		system.orbits.length === 0 ? text("No orbits yet", { x: MARGIN + STAR_SLOT + SLOT / 2, y: axis + 4, "text-anchor": "middle", "font-size": 11, fill: PALETTE.dimText }) : "",
	].join("\n");
	return document(width, HEIGHT, title, body, { "data-map": "system", "data-sector": model.sector, "data-hex": hex });
}
