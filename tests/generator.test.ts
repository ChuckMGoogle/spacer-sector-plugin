import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateSector, generateSystem, restoreSectorFile, scriptedDice, tables } from "../src/model/generator";

describe("tables", () => {
	it("reads every table with six rows in roll order", () => {
		for (const table of Object.values(tables)) {
			expect(table.map((r: { roll: number }) => r.roll)).toEqual([1, 2, 3, 4, 5, 6]);
		}
	});

	it("matches the generator's rows", () => {
		expect(tables.stars[0]).toEqual({ roll: 1, name: "Red Dwarf", tags: ["Dim", "Cool", "Long-Lived"], kind: "red" });
		expect(tables.orbits.map((r) => r.kind)).toEqual(["rocky", "rocky", "gas", "habitable", "belt", "derelict"]);
		expect(tables.planetTypes[1]?.name).toBe("Oceanic");
		expect(tables.civilizations[5]?.name).toBe("Alien Civilization");
		expect(tables.features[0]?.tags).toEqual(["Hazardous", "Rich in Minerals"]);
		expect(tables.events[3]?.name).toBe("Trade Hub or Spaceport");
	});
});

describe("generation", () => {
	it("rolls a system from scripted dice", () => {
		const system = generateSystem(scriptedDice([2, 1, 2, 4, 1, 3, 4, 3, 5, 6]));
		expect(system.star.kind).toBe("yellow");
		expect(system.orbits.map((o) => o.kind)).toEqual(["habitable", "gas", "belt"]);
		expect(system.orbits[0]?.planet?.name).toBe("Terrestrial");
		expect(system.event.roll).toBe(6);
	});

	it("generates 16 subsectors of 80 locations", () => {
		const sector = generateSector(() => 0.5, 6);
		expect(sector.map((s) => s.id).join("")).toBe("ABCDEFGHIJKLMNOP");
		expect(sector.every((s) => s.locations.length === 80)).toBe(true);
	});
});

describe("sample export", () => {
	const file: unknown = JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));

	it("restores through the generator", () => {
		const { sector, sectorThreshold } = restoreSectorFile(file);
		expect(sector).toHaveLength(16);
		expect(sectorThreshold).toBe(6);
		expect(sector.flatMap((s) => s.locations).some((l) => l.system)).toBe(true);
	});
});
