import { describe, expect, it } from "vitest";
import { SECTOR_HEIGHT, SECTOR_WIDTH, formatHex } from "../src/model/coordinates";
import { mulberry32 } from "../src/model/random";
import { hexAt, hexCenter, type HexGeometry } from "../src/render/hexgrid";
import { hexUnder, mapInfo } from "../src/render/map-hit";
import { SECTOR_GEOMETRY } from "../src/render/sector-map";
import { SUBSECTOR_GEOMETRY } from "../src/render/subsector-map";

/** The slow, obviously right answer: the nearest of every centre. */
function bruteForce(g: HexGeometry, cols: number, rows: number, x: number, y: number): [number, number] | undefined {
	let best: [number, number] | undefined;
	let bestDistance = Infinity;
	for (let c = 1; c <= cols; c++) {
		for (let r = 1; r <= rows; r++) {
			const [cx, cy] = hexCenter(g, c, r);
			const d = Math.hypot(x - cx, y - cy);
			if (d < bestDistance) {
				bestDistance = d;
				best = [c, r];
			}
		}
	}
	return bestDistance <= g.radius ? best : undefined;
}

describe("hexAt", () => {
	it("finds every hex at its centre", () => {
		for (let c = 1; c <= 8; c++) for (let r = 1; r <= 10; r++) expect(hexAt(SUBSECTOR_GEOMETRY, 8, 10, ...hexCenter(SUBSECTOR_GEOMETRY, c, r))).toEqual([c, r]);
	});

	it("agrees with checking every hex, edges and corners included", () => {
		const random = mulberry32(42);
		for (const [g, cols, rows] of [
			[SUBSECTOR_GEOMETRY, 8, 10],
			[SECTOR_GEOMETRY, SECTOR_WIDTH, SECTOR_HEIGHT],
		] as const) {
			const [maxX, maxY] = hexCenter(g, cols, rows);
			for (let i = 0; i < 4000; i++) {
				const x = random() * (maxX + 2 * g.radius);
				const y = random() * (maxY + 2 * g.radius);
				expect(hexAt(g, cols, rows, x, y)).toEqual(bruteForce(g, cols, rows, x, y));
			}
		}
	});

	it("finds nothing outside the grid", () => {
		expect(hexAt(SUBSECTOR_GEOMETRY, 8, 10, 0, 0)).toBeUndefined();
	});
});

describe("hexUnder", () => {
	it("turns a point on the sector map into its subsector hex", () => {
		const [x, y] = hexCenter(SECTOR_GEOMETRY, 13, 3);
		expect(formatHex(13, 3)).toBe("1303");
		expect(hexUnder("sector", x, y)).toEqual({ subsector: "B", x: 5, y: 3 });
	});

	it("turns a point on a subsector map into its hex", () => {
		const [x, y] = hexCenter(SUBSECTOR_GEOMETRY, 4, 7);
		expect(hexUnder("subsector", x, y, "F")).toEqual({ subsector: "F", x: 4, y: 7 });
	});
});

describe("mapInfo", () => {
	it("reads what a map says about itself", () => {
		expect(mapInfo('<svg xmlns="x" width="1" data-map="subsector" data-sector="Kestrel &amp; Co" data-subsector="C">')).toEqual({ kind: "subsector", sector: "Kestrel & Co", subsector: "C" });
		expect(mapInfo('<svg data-map="sector" data-sector="Alpha">')).toEqual({ kind: "sector", sector: "Alpha" });
		expect(mapInfo('<svg data-map="world" data-sector="Alpha">')).toBeUndefined();
	});
});
