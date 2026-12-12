import { describe, expect, it } from "vitest";
import { scriptedDice } from "../src/model/generator";
import { moonId, parseSpacerId, planetIdOf, stationId } from "../src/model/ids";
import { customMoon, moonCount, rollMoons } from "../src/model/moons";
import { isMapFileOf } from "../src/model/naming";
import { summaryLines, syncMoon } from "../src/model/properties";
import { planMoons, planStation, type AdditionContext, type Planet } from "../src/vault/additions";
import { FolderNames } from "../src/vault/layout";

describe("moon and station ids", () => {
	it("round-trip and know their planet", () => {
		expect(moonId("1303", 3, 1)).toBe("1303-3-m1");
		expect(stationId("1303", 3, 2)).toBe("1303-3-s2");
		expect(parseSpacerId("1303-3-s2")).toEqual({ type: "station", hex: "1303", orbit: 3, station: 2 });
		expect(parseSpacerId("1303-3-m1")).toEqual({ type: "moon", hex: "1303", orbit: 3, moon: 1 });
		expect(planetIdOf("1303-3-s2")).toBe("1303-3");
		expect(planetIdOf("1303-3")).toBeUndefined();
	});

	it("name world maps of moons, and moon maps", () => {
		expect(isMapFileOf("Alpha", "Alpha world 1303-3-m1.svg")).toBe(true);
		expect(isMapFileOf("Alpha", "Alpha moons 1303-3.svg")).toBe(true);
		expect(isMapFileOf("Alpha", "Alpha world 1303-3-s1.svg")).toBe(false);
	});
});

describe("house rules for moons", () => {
	it("count moons by planet", () => {
		expect([1, 2, 3, 4, 5, 6].map((r) => moonCount("gas", r))).toEqual([1, 2, 3, 4, 5, 6]);
		expect([1, 2, 3, 4, 5, 6].map((r) => moonCount("rocky", r))).toEqual([0, 0, 0, 1, 1, 2]);
		expect(moonCount("belt", 6)).toBe(0);
	});

	it("roll the worked example of the proposal", () => {
		// 3 moons; Ice (2) size 4; Habitable (5) size 6, Jungle (5), Pre-Industrial (1), Caves (2); Asteroid (4); rings roll 2.
		const rolled = rollMoons("gas", scriptedDice([3, 2, 4, 5, 6, 5, 1, 2, 4, 2]));
		expect(rolled.rings).toBeUndefined();
		expect(rolled.moons.map((m) => [m.number, m.kind, m.size, m.worldType])).toEqual([
			[1, "ice", 2, "Frozen"],
			[2, "habitable", 4, "Jungle"],
			[3, "asteroid", undefined, undefined],
		]);
		expect(rolled.moons[1]).toMatchObject({ civilization: "Pre-Industrial", feature: "Extensive Cave Networks" });
	});

	it("give a gas giant rings on a 5 or 6", () => {
		expect(rollMoons("gas", scriptedDice([1, 6, 5, 3])).rings).toBe("Bright, Icy");
		expect(rollMoons("rocky", scriptedDice([1])).moons).toEqual([]);
	});

	it("make moons by hand", () => {
		expect(customMoon({ number: 2, kind: "volcanic", size: 3 })).toMatchObject({ kind: "volcanic", size: 3, worldType: "Exotic" });
		expect(customMoon({ number: 1, kind: "outpost" }).size).toBeUndefined();
	});
});

describe("moon properties", () => {
	it("summarize moons and stations", () => {
		expect(summaryLines("moon", { moon: 1, kind: "ice", world_type: "Frozen", size: 2 })).toEqual([
			"**Moon 1:** Ice Moon (Frozen Surface, Subsurface Ocean)",
			expect.stringContaining("**World type:** Frozen."),
			"**Size:** Medium (2), 3,200 km across; map hexes of 1,005 km",
		]);
		expect(summaryLines("station", { station: 1, role: "Communications network", count: "about 40" })).toEqual([
			"**Station 1:** Communications network",
			"**Count:** about 40",
		]);
		expect(summaryLines("orbit", { orbit: 3, kind: "gas", rings: "Faint, Dusty", moon_count: 0 })).toEqual([
			expect.stringContaining("**Orbit 3:** Gas Giant"),
			"**Rings:** Faint, Dusty",
			"**Moons:** none",
		]);
	});

	it("keep a moon's scale in step with its size", () => {
		expect(syncMoon({ kind: "barren", world_type: "Barren", size: 1 }, 1, "1303-3-m1")).toMatchObject({ diameter_km: 1600, hexes_per_edge: 2 });
		expect(syncMoon({ kind: "outpost" }, 1, "1303-3-m1")).toEqual({});
	});
});

describe("planning moons and stations", () => {
	const S = "Sectors/Alpha/Jewell/Kestrel";
	const context = (taken: string[] = []): AdditionContext => ({
		sector: "Alpha",
		sectorPath: "Sectors/Alpha/Alpha.md",
		seed: 1,
		mapsFolder: "Sectors/Alpha/Maps",
		names: new FolderNames(taken),
	});
	const planet: Planet = { path: `${S}/Kestrel Orbit 3.md`, basename: "Kestrel Orbit 3", hex: "0501", orbit: 3, systemPath: `${S}/Kestrel.md` };

	it("move a planet into its own folder with its first moons", () => {
		const added = planMoons(context(), planet, [{ moon: customMoon({ number: 1, kind: "ice" }) }, { moon: customMoon({ number: 2, kind: "barren" }), wantedName: "Selene" }], "custom");
		if ("error" in added) throw new Error(added.error);
		const P = `${S}/Kestrel Orbit 3`;
		expect(added.move).toEqual({ from: planet.path, to: `${P}/Kestrel Orbit 3.md` });
		expect(added.notes.map((n) => n.path)).toEqual([`${P}/Kestrel Orbit 3 Moon 1.md`, `${P}/Selene.md`]);
		expect(added.notes[0]!.frontmatter).toMatchObject({
			spacer_type: "moon",
			spacer_id: "0501-3-m1",
			planet: `[[${P}/Kestrel Orbit 3|Kestrel Orbit 3]]`,
			system: `[[${S}/Kestrel|Kestrel]]`,
			moon: 1,
			kind: "ice",
		});
		expect(added.notes[0]!.parentPath).toBe(`${P}/Kestrel Orbit 3.md`);
	});

	it("add to a planet that is already a folder note, refusing names in use", () => {
		const P = `${S}/Haven`;
		const home = { ...planet, path: `${P}/Haven.md`, basename: "Haven" };
		const added = planStation(context([`${P}/Haven.md`]), home, { number: 1, role: "Communications network", count: "40" });
		if ("error" in added) throw new Error(added.error);
		expect(added.move).toBeUndefined();
		expect(added.notes[0]!.path).toBe(`${P}/Haven Station 1.md`);
		expect(added.notes[0]!.frontmatter).toMatchObject({ spacer_type: "station", spacer_id: "0501-3-s1", role: "Communications network", count: 40 });
		expect(planStation(context([`${P}/Haven.md`, `${P}/Watch.md`]), home, { number: 2, role: "Shipyard", name: "Watch" })).toEqual({ error: `Watch is already used in ${P}.` });
	});
});

describe("sector .base files from before moons", () => {
	it("gain the Moons here view and moon placeholders once, keeping the rest", async () => {
		const { renderBase, withMoonViews } = await import("../src/vault/base");
		const { parse } = await import("yaml");
		const { planGeneratedSector } = await import("../src/vault/sources");
		const { DEFAULT_SETTINGS } = await import("../src/settings");
		const current = renderBase(planGeneratedSector("Alpha", 6, 1, DEFAULT_SETTINGS));
		// A file as written before: no moons view, no moon placeholders.
		const old = current
			.replace(/  - type: table\n    name: "Moons here"[\s\S]*?(?=  - type: table)/, "")
			.replace(/ if\(spacer_type == "moon"[^']*/, ' "")))');
		expect(old).not.toContain("Moons here");
		const updated = withMoonViews(old);
		expect(withMoonViews(updated)).toBe(updated);
		const base = parse(updated);
		expect(base.views.map((v: { name: string }) => v.name)).toContain("Moons here");
		expect(base.formulas.placeholder).toContain(' " Station " + station');
		expect(withMoonViews(current)).toBe(current);
	});
});
