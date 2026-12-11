import { describe, expect, it } from "vitest";
import {
	SUBSECTOR_IDS,
	parseSectorHex,
	sectorHexNumber,
	subsectorGridPosition,
	subsectorHexLabel,
	toLocalHex,
	toSectorHex,
} from "../src/model/coordinates";

describe("coordinates", () => {
	it("lays subsectors out 4×4, A–D on top", () => {
		expect(subsectorGridPosition("A")).toEqual({ col: 0, row: 0 });
		expect(subsectorGridPosition("D")).toEqual({ col: 3, row: 0 });
		expect(subsectorGridPosition("E")).toEqual({ col: 0, row: 1 });
		expect(subsectorGridPosition("P")).toEqual({ col: 3, row: 3 });
	});

	it("converts the plan's example, B 0503 → 1303", () => {
		expect(sectorHexNumber({ subsector: "B", x: 5, y: 3 })).toBe("1303");
		expect(subsectorHexLabel({ subsector: "B", x: 5, y: 3 })).toBe("B 0503");
	});

	it("covers the corners", () => {
		expect(sectorHexNumber({ subsector: "A", x: 1, y: 1 })).toBe("0101");
		expect(sectorHexNumber({ subsector: "P", x: 8, y: 10 })).toBe("3240");
	});

	it("round-trips every location to a unique sector hex", () => {
		const seen = new Set<string>();
		for (const subsector of SUBSECTOR_IDS) {
			for (let y = 1; y <= 10; y++) {
				for (let x = 1; x <= 8; x++) {
					const local = { subsector, x, y };
					const hex = sectorHexNumber(local);
					seen.add(hex);
					expect(toLocalHex(parseSectorHex(hex))).toEqual(local);
				}
			}
		}
		expect(seen.size).toBe(16 * 80);
	});

	it("rejects out-of-range input", () => {
		expect(() => toSectorHex({ subsector: "Q", x: 1, y: 1 })).toThrow();
		expect(() => toSectorHex({ subsector: "A", x: 9, y: 1 })).toThrow();
		expect(() => toSectorHex({ subsector: "A", x: 1, y: 11 })).toThrow();
		expect(() => parseSectorHex("3301")).toThrow();
		expect(() => parseSectorHex("0041")).toThrow();
		expect(() => parseSectorHex("130")).toThrow();
	});
});
