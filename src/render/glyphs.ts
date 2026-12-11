// Star and orbit glyphs shared by the maps. Pure.
import { el } from "./svg";

export const STAR_COLOURS: Record<string, string> = {
	red: "#e2583e",
	yellow: "#f4cc4f",
	blue: "#7fb2ff",
	binary: "#f4cc4f",
	neutron: "#dce6ff",
	black: "#0b0b0f",
};

/** A star glyph of radius r centred at (cx, cy). */
export function starGlyph(kind: string, cx: number, cy: number, r: number): string {
	switch (kind) {
		case "binary":
			return (
				el("circle", { cx: cx - r * 0.45, cy, r: r * 0.7, fill: STAR_COLOURS.yellow }) +
				el("circle", { cx: cx + r * 0.55, cy: cy + r * 0.15, r: r * 0.5, fill: STAR_COLOURS.red })
			);
		case "neutron": {
			const rays = [0, 45, 90, 135]
				.map((deg) => {
					const a = (deg * Math.PI) / 180;
					const dx = Math.cos(a) * r * 1.2;
					const dy = Math.sin(a) * r * 1.2;
					return el("line", { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy, stroke: STAR_COLOURS.neutron, "stroke-width": r * 0.12 });
				})
				.join("");
			return rays + el("circle", { cx, cy, r: r * 0.45, fill: STAR_COLOURS.neutron });
		}
		case "black":
			// A dark core with a bright rim inside a tilted accretion disc.
			return (
				el("ellipse", { cx, cy, rx: r * 1.25, ry: r * 0.55, fill: "none", stroke: "#f08a3a", "stroke-width": r * 0.26, transform: `rotate(-20 ${cx} ${cy})` }) +
				el("circle", { cx, cy, r: r * 0.62, fill: STAR_COLOURS.black, stroke: "#ffb070", "stroke-width": r * 0.16 })
			);
		default:
			return el("circle", { cx, cy, r, fill: STAR_COLOURS[kind] ?? "#cccccc" });
	}
}

export const ORBIT_COLOURS: Record<string, string> = {
	rocky: "#a39280",
	habitable: "#3f9c74",
	gas: "#d9a066",
	belt: "#9a9a9a",
	derelict: "#c7ccd6",
};

/** An orbit glyph roughly of radius r centred at (cx, cy). */
export function orbitGlyph(kind: string, cx: number, cy: number, r: number): string {
	switch (kind) {
		case "habitable":
			return el("circle", { cx, cy, r: r * 0.8, fill: ORBIT_COLOURS.habitable, stroke: "#8fd8ff", "stroke-width": r * 0.12 });
		case "gas":
			return (
				el("circle", { cx, cy, r: r * 1.2, fill: ORBIT_COLOURS.gas }) +
				el("ellipse", { cx, cy: cy - r * 0.35, rx: r * 1.1, ry: r * 0.12, fill: "#b07a45" }) +
				el("ellipse", { cx, cy: cy + r * 0.3, rx: r * 1.15, ry: r * 0.15, fill: "#b07a45" })
			);
		case "belt": {
			const dots: string[] = [];
			for (let i = 0; i < 7; i++) {
				const a = -Math.PI / 2 + (i - 3) * 0.32;
				const rr = r * (1.1 + (i % 2) * 0.25);
				dots.push(el("circle", { cx: cx + Math.cos(a) * rr * 0.35, cy: cy + (i - 3) * r * 0.32, r: r * (0.14 + (i % 3) * 0.04), fill: ORBIT_COLOURS.belt }));
			}
			return dots.join("");
		}
		case "derelict": {
			const s = r * 0.75;
			return (
				el("rect", { x: cx - s / 2, y: cy - s / 2, width: s, height: s, fill: "none", stroke: ORBIT_COLOURS.derelict, "stroke-width": r * 0.12, transform: `rotate(45 ${cx} ${cy})` }) +
				el("line", { x1: cx - s * 0.9, y1: cy, x2: cx + s * 0.9, y2: cy, stroke: ORBIT_COLOURS.derelict, "stroke-width": r * 0.08 })
			);
		}
		default:
			return el("circle", { cx, cy, r: r * 0.6, fill: ORBIT_COLOURS.rocky });
	}
}
