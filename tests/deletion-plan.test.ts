import { describe, expect, it } from "vitest";
import { planDeletion, type NoteRef } from "../src/vault/deletion-plan";

const note = (spacerType: string, spacerId: string, path = `${spacerType}/${spacerId}.md`): NoteRef => ({ path, spacerType, spacerId });

describe("planDeletion", () => {
	const system = note("system", "1303", "Systems/Kestrel.md");
	const orbits = [note("orbit", "1303-1"), note("orbit", "1303-2"), note("orbit", "1303-3")];

	it("takes a deleted orbit's world map and lowers its system's orbit count", () => {
		const plan = planDeletion("Alpha", "Sectors/Alpha/Maps", [orbits[1] as NoteRef], [system, orbits[0] as NoteRef, orbits[2] as NoteRef]);
		expect(plan.maps).toEqual(["Sectors/Alpha/Maps/Alpha world 1303-2.svg", "Sectors/Alpha/Maps/Alpha moons 1303-2.svg"]);
		expect(plan.counts).toEqual([{ path: "Systems/Kestrel.md", key: "orbit_count", count: 2 }]);
		expect(plan.redraw).toEqual(["1303-2"]);
		expect(plan.orphans).toEqual([]);
	});

	it("counts once for several orbits of one system", () => {
		const plan = planDeletion("Alpha", "Maps", orbits, [system]);
		expect(plan.maps).toHaveLength(6);
		expect(plan.counts).toEqual([{ path: "Systems/Kestrel.md", key: "orbit_count", count: 0 }]);
	});

	it("takes a deleted system's map and lists the orbits it leaves behind", () => {
		const plan = planDeletion("Alpha", "Maps", [system], orbits);
		expect(plan.maps).toEqual(["Maps/Alpha system 1303.svg"]);
		expect(plan.counts).toEqual([]);
		expect(plan.orphans).toEqual(orbits.map((o) => o.path));
	});

	it("doesn't count orbits of the deleted system when both go", () => {
		const plan = planDeletion("Alpha", "Maps", [system, ...orbits], []);
		expect(plan.maps).toHaveLength(7);
		expect(plan.counts).toEqual([]);
		expect(plan.orphans).toEqual([]);
	});

	it("takes nothing when another note still has the spacer_id", () => {
		const copy = note("orbit", "1303-2", "Orbits/copy.md");
		expect(planDeletion("Alpha", "Maps", [orbits[1] as NoteRef], [system, copy]).maps).toEqual([]);
	});

	it("ignores subsector and sector notes", () => {
		expect(planDeletion("Alpha", "Maps", [note("subsector", "A"), note("sector", "S")], [])).toEqual({ maps: [], counts: [], redraw: [], orphans: [] });
	});

	describe("around a planet", () => {
		const planet = note("orbit", "1303-3", "Kestrel/Kestrel Orbit 3/Kestrel Orbit 3.md");
		const moons = [note("moon", "1303-3-m1"), note("moon", "1303-3-m2")];
		const station = note("station", "1303-3-s1");

		it("takes a deleted moon's world map and lowers its planet's moon count; stations don't count", () => {
			const plan = planDeletion("Alpha", "Maps", [moons[0] as NoteRef, station], [system, planet, moons[1] as NoteRef]);
			expect(plan.maps).toEqual(["Maps/Alpha world 1303-3-m1.svg"]);
			expect(plan.counts).toEqual([{ path: planet.path, key: "moon_count", count: 1 }]);
			expect(plan.redraw).toEqual(["1303-3-m1", "1303-3-s1"]);
		});

		it("lists a deleted planet's moons and stations as left behind", () => {
			const plan = planDeletion("Alpha", "Maps", [planet], [system, ...moons, station]);
			expect(plan.orphans).toEqual([...moons, station].map((n) => n.path));
			expect(plan.counts).toEqual([{ path: "Systems/Kestrel.md", key: "orbit_count", count: 0 }]);
		});

		it("lists a deleted system's orbits and their moons", () => {
			expect(planDeletion("Alpha", "Maps", [system], [planet, ...moons]).orphans).toEqual([planet, ...moons].map((n) => n.path));
		});
	});
});
