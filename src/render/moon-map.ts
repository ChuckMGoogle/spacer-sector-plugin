// Moon map: a planet in the middle, its rings, satellite networks as dotted
// circles close in, single stations on an inner ring, and each moon on an
// orbit of its own further out. Every body carries its position, so a click
// can find it. Pure.
import { orbitGlyph } from "./glyphs";
import type { MapModel, MapSatellite } from "./model";
import { PALETTE, document, el, text } from "./svg";

const HEADER = 72;
const MARGIN = 20;
const PLANET_R = 22;
/** Radius of the first network ring, and the gap between networks. */
const NETWORK_R = 46;
const NETWORK_GAP = 8;
const STATION_R = 84;
const FIRST_MOON_R = 128;
const MOON_GAP = 46;
const MOON_R = 9;
const MIN_WIDTH = 440;
/** Room around the outermost orbit for labels. */
const LABEL_ROOM = 64;

export const MOON_COLOURS: Record<string, string> = {
	barren: "#a39280",
	ice: "#cfe8ff",
	volcanic: "#e2583e",
	asteroid: "#9a9a9a",
	habitable: "#3f9c74",
	outpost: "#c7ccd6",
	station: "#c7ccd6",
};

/** A moon's glyph, roughly of radius r. */
function moonGlyph(kind: string, cx: number, cy: number, r: number): string {
	switch (kind) {
		case "ice":
			return el("circle", { cx, cy, r, fill: MOON_COLOURS.ice }) + el("line", { x1: cx - r * 0.7, y1: cy - r * 0.2, x2: cx + r * 0.6, y2: cy + r * 0.4, stroke: "#8fb8de", "stroke-width": r * 0.15 });
		case "volcanic":
			return el("circle", { cx, cy, r, fill: "#7a2e22" }) + el("circle", { cx: cx - r * 0.3, cy: cy - r * 0.2, r: r * 0.3, fill: MOON_COLOURS.volcanic }) + el("circle", { cx: cx + r * 0.35, cy: cy + r * 0.3, r: r * 0.22, fill: "#f4a03a" });
		case "asteroid": {
			const pts = [0, 1, 2, 3, 4, 5, 6].map((i) => {
				const a = (i / 7) * Math.PI * 2;
				const rr = r * (i % 2 === 0 ? 0.75 : 0.5);
				return `${(cx + Math.cos(a) * rr).toFixed(2)},${(cy + Math.sin(a) * rr).toFixed(2)}`;
			});
			return el("polygon", { points: pts.join(" "), fill: MOON_COLOURS.asteroid });
		}
		case "habitable":
			return el("circle", { cx, cy, r, fill: MOON_COLOURS.habitable, stroke: "#8fd8ff", "stroke-width": r * 0.15 });
		case "outpost":
			return el("rect", { x: cx - r * 0.6, y: cy - r * 0.6, width: r * 1.2, height: r * 1.2, fill: "none", stroke: MOON_COLOURS.outpost, "stroke-width": r * 0.18, transform: `rotate(45 ${cx} ${cy})` });
		default:
			return el("circle", { cx, cy, r, fill: MOON_COLOURS.barren }) + el("circle", { cx: cx + r * 0.3, cy: cy - r * 0.25, r: r * 0.22, fill: "#857463" });
	}
}

/** A station: a hub with two panels. */
function stationGlyph(cx: number, cy: number, r: number): string {
	const colour = MOON_COLOURS.station;
	return (
		el("rect", { x: cx - r * 0.35, y: cy - r * 0.35, width: r * 0.7, height: r * 0.7, fill: colour }) +
		el("rect", { x: cx - r * 1.3, y: cy - r * 0.25, width: r * 0.75, height: r * 0.5, fill: "none", stroke: colour, "stroke-width": r * 0.12 }) +
		el("rect", { x: cx + r * 0.55, y: cy - r * 0.25, width: r * 0.75, height: r * 0.5, fill: "none", stroke: colour, "stroke-width": r * 0.12 })
	);
}

const isNetwork = (s: MapSatellite): boolean => s.count !== undefined;

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** A body on the map, with what a click needs: its key and where it is. */
function body(key: string, cx: number, cy: number, r: number, attrs: Record<string, string | number>, children: string): string {
	return el("g", { "data-body": key, "data-cx": Math.round(cx), "data-cy": Math.round(cy), "data-r": Math.round(r), ...attrs }, children);
}

export function renderMoonMap(model: MapModel, planetId: string): string {
	const planet = model.planets.get(planetId);
	if (!planet) throw new Error(`No moon map for ${planetId}`);
	const networks = planet.stations.filter(isNetwork);
	const stations = planet.stations.filter((s) => !isNetwork(s));
	const moons = planet.moons;

	const outer = moons.length > 0 ? FIRST_MOON_R + (moons.length - 1) * MOON_GAP : stations.length > 0 ? STATION_R : NETWORK_R + networks.length * NETWORK_GAP;
	const span = 2 * (outer + LABEL_ROOM);
	const width = Math.max(MIN_WIDTH, span);
	const height = HEADER + Math.max(span, 260);
	const cx = width / 2;
	const cy = HEADER + (height - HEADER) / 2;
	const at = (r: number, degrees: number): [number, number] => {
		const a = (degrees * Math.PI) / 180;
		return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
	};

	const parts: string[] = [];
	parts.push(text(planet.label, { id: `label-${planet.id}`, x: MARGIN, y: MARGIN + 20, "font-size": 20, "font-weight": "bold", fill: PALETTE.text }));
	const summary = [plural(moons.length, "moon"), plural(planet.stations.length, "station"), ...(planet.rings ? [`rings: ${planet.rings}`] : [])].join(" · ");
	parts.push(text(summary, { x: MARGIN, y: MARGIN + 40, "font-size": 12, fill: PALETTE.dimText }));
	// Networks are named here rather than on their rings, where labels would crowd the planet.
	if (networks.length > 0) {
		const names = networks.map((n) => `${n.label} (${n.count})`).join(", ");
		parts.push(text(`${networks.length === 1 ? "Network" : "Networks, inside out"}: ${names}`, { x: MARGIN, y: MARGIN + 58, "font-size": 11, fill: PALETTE.dimText }));
	}

	// Orbits, inside out, so bodies draw over them.
	moons.forEach((_, i) => parts.push(el("circle", { cx, cy, r: FIRST_MOON_R + i * MOON_GAP, fill: "none", stroke: PALETTE.faint, "stroke-width": 1 })));
	if (stations.length > 0) parts.push(el("circle", { cx, cy, r: STATION_R, fill: "none", stroke: PALETTE.faint, "stroke-width": 1, "stroke-dasharray": "4 4" }));

	// Networks: a dotted circle each. A click anywhere on the circle opens it.
	networks.forEach((network, i) => {
		const r = NETWORK_R + i * NETWORK_GAP;
		parts.push(
			body(
				`s${network.number}`,
				cx,
				cy,
				r,
				{ id: `station-${network.number}`, "data-ring": 1 },
				el("circle", { cx, cy, r, fill: "none", stroke: MOON_COLOURS.station, "stroke-width": 1.5, "stroke-dasharray": "1 4", "stroke-linecap": "round" }),
			),
		);
	});

	// The planet, with its rings.
	const planetGlyph = [
		...(planet.rings ? [el("ellipse", { cx, cy, rx: PLANET_R * 2, ry: PLANET_R * 0.5, fill: "none", stroke: "#c9b48a", "stroke-width": 3, opacity: 0.8, transform: `rotate(-15 ${cx} ${cy})` })] : []),
		orbitGlyph(planet.kind, cx, cy, PLANET_R),
	].join("");
	parts.push(body("planet", cx, cy, PLANET_R * 1.3, { id: "planet", "data-kind": planet.kind }, planetGlyph));
	if (moons.length === 0 && planet.stations.length === 0) parts.push(text("No moons", { x: cx, y: cy + PLANET_R + 34, "text-anchor": "middle", "font-size": 12, fill: PALETTE.dimText }));

	// Stations on the inner ring, spread around it.
	stations.forEach((station, i) => {
		const [x, y] = at(STATION_R, -90 + 30 + (i * 360) / stations.length);
		parts.push(
			body(`s${station.number}`, x, y, 12, { id: `station-${station.number}`, "data-role": station.role ?? "" }, [
				stationGlyph(x, y, 9),
				text(station.label, { x, y: y + 22, "text-anchor": "middle", "font-size": station.label.length > 20 ? 9 : 10, fill: station.name ? PALETTE.text : PALETTE.dimText }),
			].join("")),
		);
	});

	// Moons, each on its own orbit, spread by the golden angle so labels rarely meet.
	moons.forEach((moon, i) => {
		// Starting low on the right keeps the first moons clear of the stations, which start at the top.
		const [x, y] = at(FIRST_MOON_R + i * MOON_GAP, 20 + i * 137.5);
		parts.push(
			body(`m${moon.number}`, x, y, MOON_R + 4, { id: `moon-${moon.number}`, "data-kind": moon.kind }, [
				moonGlyph(moon.kind, x, y, MOON_R),
				text(moon.label, { id: `label-moon-${moon.number}`, x, y: y + 24, "text-anchor": "middle", "font-size": moon.label.length > 18 ? 9 : 11, fill: moon.name ? PALETTE.text : PALETTE.dimText }),
			].join("")),
		);
	});

	return document(width, height, planet.label, parts.join("\n"), { "data-map": "moons", "data-sector": model.sector, "data-planet": planet.id });
}

