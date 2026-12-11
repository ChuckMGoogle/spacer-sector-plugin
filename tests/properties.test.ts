import { describe, expect, it } from "vitest";
import { orbitPatch, problems, starKindOf, summaryLines, syncOrbit, syncSystem, systemPatch } from "../src/model/properties";

describe("orbit properties", () => {
	it("works out scale from size and fills in a missing world type", () => {
		expect(syncOrbit({ kind: "rocky", size: 3, diameter_km: 4800, hexes_per_edge: 3, hex_km: 1005, world_type: "Barren" }, 1, "0101-1")).toEqual({});
		expect(syncOrbit({ kind: "rocky", size: 5, diameter_km: 4800, hexes_per_edge: 3, hex_km: 1005 }, 1, "0101-1")).toEqual({
			world_type: "Barren",
			diameter_km: 8000,
			hexes_per_edge: 5,
		});
		const rolled = syncOrbit({ kind: "habitable" }, 1, "0101-1");
		expect(rolled.world_type).toBe("Terrestrial");
		expect(rolled.size).toBeGreaterThanOrEqual(4);
		expect(syncOrbit({ kind: "gas" }, 1, "0101-1")).toEqual({});
		// An invalid size is reported, not replaced.
		expect(syncOrbit({ kind: "rocky", size: "big", world_type: "Barren" }, 1, "0101-1")).toEqual({});
	});

	it("explains values it can't use", () => {
		expect(problems("orbit", { kind: "Frozen" })[0]).toMatch(/kind "Frozen" isn't one of .*world_type/);
		expect(problems("orbit", { kind: "rocky", world_type: "Lava", size: 40 })).toHaveLength(2);
		expect(problems("orbit", { kind: "rocky", world_type: "Frozen", size: 3 })).toEqual([]);
		expect(problems("system", { star_kind: "green" })).toHaveLength(1);
	});

	it("summarises current properties", () => {
		const lines = summaryLines("orbit", { orbit: 13, kind: "rocky", world_type: "Frozen", size: 3, feature: "Extensive Cave Networks" });
		expect(lines).toEqual([
			"**Orbit 13:** Rocky Planet (Resource-Rich, Dense Atmosphere)",
			expect.stringMatching(/^\*\*World type:\*\* Frozen\. Covered in ice/),
			"**Feature:** Extensive Cave Networks (Hidden, Mysterious)",
			"**Size:** 3, 4,800 km across; map hexes of 1,005 km",
		]);
		expect(summaryLines("system", { star: "Red Dwarf", event: "Alien Ruins" })).toEqual(["**Star:** Red Dwarf (Dim, Cool, Long-Lived)", "**Event:** Alien Ruins"]);
	});

	it("sets an edited orbit's properties together", () => {
		const current = { kind: "rocky", world_type: "Barren", size: 3, diameter_km: 4800, hexes_per_edge: 3, hex_km: 1005 };
		expect(orbitPatch({ kind: "habitable", worldType: "Frozen", size: 6, civilization: "Spacefaring", feature: "" }, current)).toEqual({
			kind: "habitable",
			world_type: "Frozen",
			size: 6,
			diameter_km: 9600,
			hexes_per_edge: 6,
			hex_km: 1005,
			civilization: "Spacefaring",
		});
		expect(orbitPatch({ kind: "gas", worldType: "", size: 3, civilization: "", feature: "" }, current)).toEqual({
			kind: "gas",
			world_type: undefined,
			size: undefined,
			diameter_km: undefined,
			hexes_per_edge: undefined,
			hex_km: undefined,
		});
	});
});

describe("system properties", () => {
	it("gives a star from the table its star kind", () => {
		expect(starKindOf("Blue Giant")).toBe("blue");
		expect(starKindOf("Kestrel's Eye")).toBeUndefined();
		expect(syncSystem({ star: "Blue Giant", star_kind: "red" })).toEqual({ star_kind: "blue" });
		expect(syncSystem({ star: "Blue Giant", star_kind: "blue" })).toEqual({});
	});

	it("leaves the star kind of a star of your own alone", () => {
		expect(syncSystem({ star: "Kestrel's Eye", star_kind: "neutron" })).toEqual({});
	});

	it("sets star, star kind and event together", () => {
		expect(systemPatch({ star: "Neutron Star", starKind: "neutron", event: "Alien Ruins" })).toEqual({ star: "Neutron Star", star_kind: "neutron", event: "Alien Ruins" });
	});
});
