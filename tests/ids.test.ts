import { describe, expect, it } from "vitest";
import { SECTOR_ID, moonId, orbitId, parseSpacerId, spacerTypeOf, subsectorId, systemId } from "../src/model/ids";

describe("spacer_id", () => {
	it("formats each kind", () => {
		expect(SECTOR_ID).toBe("S");
		expect(subsectorId("A")).toBe("A");
		expect(systemId("1303")).toBe("1303");
		expect(orbitId("1303", 3)).toBe("1303-3");
		expect(moonId("1303", 3, 1)).toBe("1303-3-m1");
	});

	it("parses each kind", () => {
		expect(parseSpacerId("S")).toEqual({ type: "sector" });
		expect(parseSpacerId("P")).toEqual({ type: "subsector", subsector: "P" });
		expect(parseSpacerId("1303")).toEqual({ type: "system", hex: "1303" });
		expect(parseSpacerId("1303-12")).toEqual({ type: "orbit", hex: "1303", orbit: 12 });
		expect(parseSpacerId("1303-3-m1")).toEqual({ type: "moon", hex: "1303", orbit: 3, moon: 1 });
		expect(spacerTypeOf("1303-3")).toBe("orbit");
	});

	it("rejects malformed IDs", () => {
		for (const bad of ["", "Q", "s", "13030", "1303-0", "1303-3-m0", "1303-x", "3301", "1303-3-1"]) {
			expect(() => parseSpacerId(bad), bad).toThrow();
		}
		expect(() => orbitId("1303", 0)).toThrow();
		expect(() => subsectorId("Q")).toThrow();
	});
});
