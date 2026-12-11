import { describe, expect, it } from "vitest";
import { hashString, mulberry32, newSectorSeed, randomInt, seededRandom } from "../src/model/random";
import { bodyScale, rollBodyScale } from "../src/model/worlds";

describe("seeded random", () => {
	it("repeats for the same seed, item and purpose", () => {
		const a = seededRandom(42, "1303-3", "size");
		const b = seededRandom(42, "1303-3", "size");
		expect([a(), a(), a()]).toEqual([b(), b(), b()]);
	});

	it("differs between items, purposes and seeds", () => {
		const first = (r: () => number) => r();
		const base = first(seededRandom(42, "1303-3", "size"));
		expect(first(seededRandom(42, "1303-4", "size"))).not.toBe(base);
		expect(first(seededRandom(42, "1303-3", "terrain"))).not.toBe(base);
		expect(first(seededRandom(43, "1303-3", "size"))).not.toBe(base);
	});

	it("stays in range", () => {
		const r = mulberry32(hashString("range"));
		for (let i = 0; i < 1000; i++) {
			const v = r();
			expect(v >= 0 && v < 1).toBe(true);
			const n = randomInt(r, 4, 9);
			expect(n >= 4 && n <= 9).toBe(true);
		}
		expect(newSectorSeed(() => 0)).toBe(1);
		expect(newSectorSeed(() => 0.999999999)).toBeLessThanOrEqual(0xffffffff);
	});
});

describe("world scale", () => {
	it("follows the plan's formulas", () => {
		expect(bodyScale(1)).toEqual({ size: 1, diameter_km: 1600, hexes_per_edge: 2, hex_km: 503 });
		expect(bodyScale(8)).toEqual({ size: 8, diameter_km: 12800, hexes_per_edge: 8, hex_km: 1005 });
	});

	it("rolls sizes only for bodies with world maps", () => {
		expect(rollBodyScale("gas", 1, "0101-1")).toBeUndefined();
		expect(rollBodyScale("belt", 1, "0101-1")).toBeUndefined();
		expect(rollBodyScale("derelict", 1, "0101-1")).toBeUndefined();
		for (let s = 1; s <= 200; s++) {
			const rocky = rollBodyScale("rocky", s, "0101-1")?.size ?? 0;
			const habitable = rollBodyScale("habitable", s, "0101-1")?.size ?? 0;
			expect(rocky >= 1 && rocky <= 7).toBe(true);
			expect(habitable >= 4 && habitable <= 9).toBe(true);
		}
	});
});
