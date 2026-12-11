import { describe, expect, it } from "vitest";
import { planItemRename, planOrbitsFollow, planSectorRename, placeholderOf, type NoteInfo } from "../src/vault/rename-plan";

const R = "Sectors/Alpha";
const note = (folder: string, basename: string, spacerType: string, spacerId: string, systemPath?: string): NoteInfo => ({
	path: `${R}${folder ? `/${folder}` : ""}/${basename}.md`,
	basename,
	spacerType,
	spacerId,
	...(systemPath ? { systemPath } : {}),
});

function sector(): NoteInfo[] {
	const sys1 = note("Systems", "Alpha 0501", "system", "0501");
	const sys2 = note("Systems", "Vega", "system", "0402");
	return [
		note("", "Alpha", "sector", "S"),
		note("Subsectors", "Jewell", "subsector", "A"),
		note("Subsectors", "Alpha Subsector C", "subsector", "C"),
		sys1,
		sys2,
		note("Orbits", "Alpha 0501 Orbit 1", "orbit", "0501-1", sys1.path),
		note("Orbits", "Haven", "orbit", "0501-2", sys1.path),
		note("Orbits", "Alpha 0501 Orbit 3", "orbit", "0501-3", sys1.path),
		note("Orbits", "Vega Orbit 1", "orbit", "0402-1", sys2.path),
	];
}
const find = (notes: NoteInfo[], id: string) => notes.find((n) => n.spacerId === id)!;

describe("placeholderOf", () => {
	it("follows the naming rules, orbits following their system", () => {
		const notes = sector();
		expect(placeholderOf(find(notes, "C"), notes, "Alpha")).toBe("Alpha Subsector C");
		expect(placeholderOf(find(notes, "0402"), notes, "Alpha")).toBe("Alpha 0402");
		expect(placeholderOf(find(notes, "0402-1"), notes, "Alpha")).toBe("Vega Orbit 1");
		expect(placeholderOf(find(notes, "S"), notes, "Alpha")).toBeUndefined();
	});
});

describe("planItemRename", () => {
	it("renames a system and its unnamed orbits", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0501"), "Kestrel", notes, "Alpha");
		expect(plan).toEqual({
			renames: [
				{ from: `${R}/Systems/Alpha 0501.md`, to: `${R}/Systems/Kestrel.md` },
				{ from: `${R}/Orbits/Alpha 0501 Orbit 1.md`, to: `${R}/Orbits/Kestrel Orbit 1.md` },
				{ from: `${R}/Orbits/Alpha 0501 Orbit 3.md`, to: `${R}/Orbits/Kestrel Orbit 3.md` },
			],
			warnings: [],
		});
	});

	it("goes back to the placeholder when the name is empty", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0402"), "  ", notes, "Alpha");
		expect("renames" in plan && plan.renames.map((r) => r.to)).toEqual([`${R}/Systems/Alpha 0402.md`, `${R}/Orbits/Alpha 0402 Orbit 1.md`]);
	});

	it("sanitizes and keeps the typed name as an alias", () => {
		const notes = sector();
		expect(planItemRename(find(notes, "C"), "Spinward: Reach", notes, "Alpha")).toEqual({
			renames: [{ from: `${R}/Subsectors/Alpha Subsector C.md`, to: `${R}/Subsectors/Spinward Reach.md`, alias: "Spinward: Reach" }],
			warnings: [],
		});
	});

	it("refuses a name in use and unusable names; does nothing for the same name", () => {
		const notes = sector();
		expect(planItemRename(find(notes, "0501"), "vega", notes, "Alpha")).toEqual({ error: `vega is already used in ${R}/Systems.` });
		expect("error" in planItemRename(find(notes, "0501"), "??", notes, "Alpha")).toBe(true);
		expect(planItemRename(find(notes, "0402"), "Vega", notes, "Alpha")).toEqual({ renames: [], warnings: [] });
	});

	it("lets an orbit be renamed on its own", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0501-3"), "Cinder", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([{ from: `${R}/Orbits/Alpha 0501 Orbit 3.md`, to: `${R}/Orbits/Cinder.md` }]);
	});
});

describe("repairing orbits left behind", () => {
	it("renaming a system to its current name moves orbits still under its original placeholder", () => {
		const notes = sector();
		const system = find(notes, "0501");
		system.basename = "Draco";
		system.path = `${R}/Systems/Draco.md`;
		const plan = planItemRename(system, "Draco", notes, "Alpha");
		expect("renames" in plan && plan.renames.map((r) => r.to)).toEqual([`${R}/Orbits/Draco Orbit 1.md`, `${R}/Orbits/Draco Orbit 3.md`]);
	});
});

describe("planOrbitsFollow", () => {
	it("moves unnamed orbits to a system's new name", () => {
		const notes = sector();
		const system = find(notes, "0501");
		system.basename = "Kestrel";
		system.path = `${R}/Systems/Kestrel.md`;
		const plan = planOrbitsFollow(system, "Alpha 0501", notes, "Alpha");
		expect("renames" in plan && plan.renames.map((r) => r.to)).toEqual([`${R}/Orbits/Kestrel Orbit 1.md`, `${R}/Orbits/Kestrel Orbit 3.md`]);
	});
});

describe("planSectorRename", () => {
	const input = () => ({
		oldName: "Alpha",
		newName: "Beta",
		root: R,
		notes: sector(),
		mapPaths: [`${R}/Maps/Alpha sector.svg`, `${R}/Maps/Alpha system 0501.svg`, `${R}/Maps/Other.svg`],
		sharedMapsFolder: "",
		basePath: `${R}/Alpha.base`,
	});

	it("renames the folder, the note, placeholders, maps and the base", () => {
		const plan = planSectorRename(input());
		if ("error" in plan) throw new Error(plan.error);
		const B = "Sectors/Beta";
		expect(plan.folder).toEqual({ from: R, to: B });
		expect(plan.renames).toEqual([
			{ from: `${B}/Alpha.md`, to: `${B}/Beta.md` },
			{ from: `${B}/Subsectors/Alpha Subsector C.md`, to: `${B}/Subsectors/Beta Subsector C.md` },
			{ from: `${B}/Systems/Alpha 0501.md`, to: `${B}/Systems/Beta 0501.md` },
			{ from: `${B}/Orbits/Alpha 0501 Orbit 1.md`, to: `${B}/Orbits/Beta 0501 Orbit 1.md` },
			{ from: `${B}/Orbits/Alpha 0501 Orbit 3.md`, to: `${B}/Orbits/Beta 0501 Orbit 3.md` },
			{ from: `${B}/Maps/Alpha sector.svg`, to: `${B}/Maps/Beta sector.svg` },
			{ from: `${B}/Maps/Alpha system 0501.svg`, to: `${B}/Maps/Beta system 0501.svg` },
			{ from: `${B}/Alpha.base`, to: `${B}/Beta.base` },
		]);
		expect(plan.prefixRewrites).toEqual([
			[`${R}/`, `${B}/`],
			[`${B}/Maps/Alpha `, `${B}/Maps/Beta `],
		]);
	});

	it("handles shared map and base folders", () => {
		const plan = planSectorRename({
			...input(),
			mapPaths: ["Assets/Maps/Alpha sector.svg", "Assets/Maps/Gamma sector.svg"],
			sharedMapsFolder: "Assets/Maps",
			basePath: "Bases/Alpha.base",
		});
		if ("error" in plan) throw new Error(plan.error);
		expect(plan.renames.slice(-2)).toEqual([
			{ from: "Assets/Maps/Alpha sector.svg", to: "Assets/Maps/Beta sector.svg" },
			{ from: "Bases/Alpha.base", to: "Bases/Beta.base" },
		]);
		expect(plan.prefixRewrites[1]).toEqual(["Assets/Maps/Alpha ", "Assets/Maps/Beta "]);
	});

	it("refuses empty, unchanged and case-only names", () => {
		expect(planSectorRename({ ...input(), newName: "?" })).toHaveProperty("error");
		expect(planSectorRename({ ...input(), newName: "Alpha" })).toHaveProperty("error");
		expect(planSectorRename({ ...input(), newName: "alpha" })).toHaveProperty("error");
	});
});
