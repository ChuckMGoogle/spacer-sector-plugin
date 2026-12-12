import { describe, expect, it } from "vitest";
import { planFolderFollows, planItemRename, planNoteFollows, planSectorRename, placeholderOf, type NoteInfo } from "../src/vault/rename-plan";

const R = "Sectors/Alpha";
const A = `${R}/Jewell`;
const at = (path: string, basename: string, spacerType: string, spacerId: string, systemPath?: string): NoteInfo => ({
	path: `${path}/${basename}.md`,
	basename,
	spacerType,
	spacerId,
	...(systemPath ? { systemPath } : {}),
});

// Alpha/
//   Alpha.md
//   Jewell/                    subsector A, named
//     Jewell.md
//     Alpha 0501/              unnamed system
//       Alpha 0501.md, Alpha 0501 Orbit 1.md, Haven.md (orbit 2), Alpha 0501 Orbit 3.md
//     Vega/                    named system
//       Vega.md, Vega Orbit 1.md
//   Alpha Subsector C/
//     Alpha Subsector C.md
function sector(): NoteInfo[] {
	const sys1 = at(`${A}/Alpha 0501`, "Alpha 0501", "system", "0501");
	const sys2 = at(`${A}/Vega`, "Vega", "system", "0402");
	return [
		at(R, "Alpha", "sector", "S"),
		at(A, "Jewell", "subsector", "A"),
		at(`${R}/Alpha Subsector C`, "Alpha Subsector C", "subsector", "C"),
		sys1,
		sys2,
		at(`${A}/Alpha 0501`, "Alpha 0501 Orbit 1", "orbit", "0501-1", sys1.path),
		at(`${A}/Alpha 0501`, "Haven", "orbit", "0501-2", sys1.path),
		at(`${A}/Alpha 0501`, "Alpha 0501 Orbit 3", "orbit", "0501-3", sys1.path),
		at(`${A}/Vega`, "Vega Orbit 1", "orbit", "0402-1", sys2.path),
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
	it("renames a system's folder and note, then its unnamed orbits inside", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0501"), "Kestrel", notes, "Alpha");
		expect(plan).toEqual({
			renames: [
				{ from: `${A}/Alpha 0501`, to: `${A}/Kestrel` },
				{ from: `${A}/Alpha 0501/Alpha 0501.md`, to: `${A}/Kestrel/Kestrel.md` },
				{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 1.md`, to: `${A}/Kestrel/Kestrel Orbit 1.md` },
				{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 3.md`, to: `${A}/Kestrel/Kestrel Orbit 3.md` },
			],
			warnings: [],
		});
	});

	it("goes back to the placeholder when the name is empty", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0402"), "  ", notes, "Alpha");
		expect("renames" in plan && plan.renames.map((r) => r.to)).toEqual([`${A}/Alpha 0402`, `${A}/Alpha 0402/Alpha 0402.md`, `${A}/Alpha 0402/Alpha 0402 Orbit 1.md`]);
	});

	it("sanitizes and keeps the typed name as an alias", () => {
		const notes = sector();
		const C = `${R}/Alpha Subsector C`;
		expect(planItemRename(find(notes, "C"), "Spinward: Reach", notes, "Alpha")).toEqual({
			renames: [
				{ from: C, to: `${R}/Spinward Reach` },
				{ from: `${C}/Alpha Subsector C.md`, to: `${R}/Spinward Reach/Spinward Reach.md`, alias: "Spinward: Reach" },
			],
			warnings: [],
		});
	});

	it("refuses a name in use, reserved and unusable names; does nothing for the same name", () => {
		const notes = sector();
		expect(planItemRename(find(notes, "0501"), "vega", notes, "Alpha")).toEqual({ error: `vega is already used in ${A}.` });
		expect(planItemRename(find(notes, "C"), "Maps", notes, "Alpha")).toEqual({ error: `Maps is already used in ${R}.` });
		expect("error" in planItemRename(find(notes, "0501"), "??", notes, "Alpha")).toBe(true);
		expect(planItemRename(find(notes, "0402"), "Vega", notes, "Alpha")).toEqual({ renames: [], warnings: [] });
	});

	it("allows the same system name in another subsector", () => {
		const notes = sector();
		notes.push(at(`${R}/Alpha Subsector C/Alpha 1201`, "Alpha 1201", "system", "1201"));
		const plan = planItemRename(find(notes, "1201"), "Vega", notes, "Alpha");
		expect("renames" in plan && plan.renames[0]).toEqual({ from: `${R}/Alpha Subsector C/Alpha 1201`, to: `${R}/Alpha Subsector C/Vega` });
	});

	it("lets an orbit be renamed on its own, but not to its system's name", () => {
		const notes = sector();
		const plan = planItemRename(find(notes, "0501-3"), "Cinder", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 3.md`, to: `${A}/Alpha 0501/Cinder.md` }]);
		expect(planItemRename(find(notes, "0501-3"), "Alpha 0501", notes, "Alpha")).toHaveProperty("error");
	});
});

describe("repairing orbits left behind", () => {
	it("renaming a system to its current name moves orbits still under its original placeholder", () => {
		const notes = sector();
		const system = find(notes, "0501");
		system.basename = "Draco";
		system.path = `${A}/Draco/Draco.md`;
		for (const n of notes) if (n.spacerType === "orbit" && n.spacerId.startsWith("0501-")) n.path = `${A}/Draco/${n.basename}.md`;
		const plan = planItemRename(system, "Draco", notes, "Alpha");
		expect("renames" in plan && plan.renames.map((r) => r.to)).toEqual([`${A}/Draco/Draco Orbit 1.md`, `${A}/Draco/Draco Orbit 3.md`]);
	});
});

describe("keeping folder notes and folders together", () => {
	it("after the user renames a system note, its folder and unnamed orbits follow", () => {
		const notes = sector();
		const system = find(notes, "0501");
		system.basename = "Kestrel";
		system.path = `${A}/Alpha 0501/Kestrel.md`;
		const plan = planFolderFollows(system, "Alpha 0501", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([
			{ from: `${A}/Alpha 0501`, to: `${A}/Kestrel` },
			{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 1.md`, to: `${A}/Kestrel/Kestrel Orbit 1.md` },
			{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 3.md`, to: `${A}/Kestrel/Kestrel Orbit 3.md` },
		]);
	});

	it("after the user renames a system's folder, its note and unnamed orbits follow", () => {
		const notes = sector().map((n) => (n.path.startsWith(`${A}/Alpha 0501/`) ? { ...n, path: n.path.replace(`${A}/Alpha 0501/`, `${A}/Kestrel/`) } : n));
		const plan = planNoteFollows(`${A}/Kestrel`, "Alpha 0501", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([
			{ from: `${A}/Kestrel/Alpha 0501.md`, to: `${A}/Kestrel/Kestrel.md` },
			{ from: `${A}/Kestrel/Alpha 0501 Orbit 1.md`, to: `${A}/Kestrel/Kestrel Orbit 1.md` },
			{ from: `${A}/Kestrel/Alpha 0501 Orbit 3.md`, to: `${A}/Kestrel/Kestrel Orbit 3.md` },
		]);
	});

	it("a folder rename with no folder note inside changes nothing", () => {
		expect(planNoteFollows(`${R}/Elsewhere`, "Other", sector(), "Alpha")).toEqual({ renames: [], warnings: [] });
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

	it("renames the folder, the note, placeholders with their folders, maps and the base", () => {
		const plan = planSectorRename(input());
		if ("error" in plan) throw new Error(plan.error);
		const B = "Sectors/Beta";
		expect(plan.folder).toEqual({ from: R, to: B });
		expect(plan.renames).toEqual([
			{ from: `${R}/Alpha.md`, to: `${B}/Beta.md` },
			{ from: `${R}/Alpha Subsector C`, to: `${B}/Beta Subsector C` },
			{ from: `${R}/Alpha Subsector C/Alpha Subsector C.md`, to: `${B}/Beta Subsector C/Beta Subsector C.md` },
			{ from: `${A}/Alpha 0501`, to: `${B}/Jewell/Beta 0501` },
			{ from: `${A}/Alpha 0501/Alpha 0501.md`, to: `${B}/Jewell/Beta 0501/Beta 0501.md` },
			{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 1.md`, to: `${B}/Jewell/Beta 0501/Beta 0501 Orbit 1.md` },
			{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 3.md`, to: `${B}/Jewell/Beta 0501/Beta 0501 Orbit 3.md` },
			{ from: `${R}/Maps/Alpha sector.svg`, to: `${B}/Maps/Beta sector.svg` },
			{ from: `${R}/Maps/Alpha system 0501.svg`, to: `${B}/Maps/Beta system 0501.svg` },
			{ from: `${R}/Alpha.base`, to: `${B}/Beta.base` },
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

describe("sectors made before the nested layout", () => {
	// Alpha/Systems/Alpha 0501.md, Alpha/Orbits/Alpha 0501 Orbit 1.md: shared type folders.
	const old = (): NoteInfo[] => {
		const sys = at(`${R}/Systems`, "Alpha 0501", "system", "0501");
		return [at(R, "Alpha", "sector", "S"), at(`${R}/Subsectors`, "Jewell", "subsector", "A"), sys, at(`${R}/Orbits`, "Alpha 0501 Orbit 1", "orbit", "0501-1", sys.path)];
	};

	it("renames only the note, never the shared folder", () => {
		const notes = old();
		const plan = planItemRename(find(notes, "0501"), "Kestrel", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([
			{ from: `${R}/Systems/Alpha 0501.md`, to: `${R}/Systems/Kestrel.md` },
			{ from: `${R}/Orbits/Alpha 0501 Orbit 1.md`, to: `${R}/Orbits/Kestrel Orbit 1.md` },
		]);
	});

	it("doesn't rename the folder after the user renames the note", () => {
		const notes = old();
		const system = find(notes, "0501");
		system.basename = "Kestrel";
		system.path = `${R}/Systems/Kestrel.md`;
		const plan = planFolderFollows(system, "Alpha 0501", notes, "Alpha");
		expect("renames" in plan && plan.renames.every((r) => r.from.endsWith(".md"))).toBe(true);
	});
});

describe("planets with moons and stations", () => {
	// Alpha 0501/Alpha 0501 Orbit 1/ holds the planet, two moons (one named) and a station.
	const P = `${A}/Alpha 0501/Alpha 0501 Orbit 1`;
	const withMoons = (): NoteInfo[] => {
		const notes = sector().filter((n) => n.spacerId !== "0501-1");
		const system = find(notes, "0501");
		const planet = at(P, "Alpha 0501 Orbit 1", "orbit", "0501-1", system.path);
		const around = (basename: string, id: string, type = "moon") => ({ ...at(P, basename, type, id), planetPath: planet.path });
		return [...notes, planet, around("Alpha 0501 Orbit 1 Moon 1", "0501-1-m1"), around("Selene", "0501-1-m2"), around("Alpha 0501 Orbit 1 Station 1", "0501-1-s1", "station")];
	};

	it("gives moons and stations placeholders under their planet", () => {
		const notes = withMoons();
		expect(placeholderOf(find(notes, "0501-1-m2"), notes, "Alpha")).toBe("Alpha 0501 Orbit 1 Moon 2");
		expect(placeholderOf(find(notes, "0501-1-s1"), notes, "Alpha")).toBe("Alpha 0501 Orbit 1 Station 1");
	});

	it("renaming a planet renames its folder, and its unnamed moons and stations follow", () => {
		const notes = withMoons();
		const plan = planItemRename(find(notes, "0501-1"), "Arcadia", notes, "Alpha");
		if ("error" in plan) throw new Error(plan.error);
		const H = `${A}/Alpha 0501/Arcadia`;
		expect("renames" in plan && plan.renames).toEqual([
			{ from: P, to: H },
			{ from: `${P}/Alpha 0501 Orbit 1.md`, to: `${H}/Arcadia.md` },
			{ from: `${P}/Alpha 0501 Orbit 1 Moon 1.md`, to: `${H}/Arcadia Moon 1.md` },
			{ from: `${P}/Alpha 0501 Orbit 1 Station 1.md`, to: `${H}/Arcadia Station 1.md` },
		]);
	});

	it("renaming the system carries through to its orbits' moons", () => {
		const notes = withMoons();
		const plan = planItemRename(find(notes, "0501"), "Kestrel", notes, "Alpha");
		const K = `${A}/Kestrel`;
		expect("renames" in plan && plan.renames).toEqual([
			{ from: `${A}/Alpha 0501`, to: K },
			{ from: `${A}/Alpha 0501/Alpha 0501.md`, to: `${K}/Kestrel.md` },
			{ from: `${A}/Alpha 0501/Alpha 0501 Orbit 3.md`, to: `${K}/Kestrel Orbit 3.md` },
			{ from: P, to: `${K}/Kestrel Orbit 1` },
			{ from: `${P}/Alpha 0501 Orbit 1.md`, to: `${K}/Kestrel Orbit 1/Kestrel Orbit 1.md` },
			{ from: `${P}/Alpha 0501 Orbit 1 Moon 1.md`, to: `${K}/Kestrel Orbit 1/Kestrel Orbit 1 Moon 1.md` },
			{ from: `${P}/Alpha 0501 Orbit 1 Station 1.md`, to: `${K}/Kestrel Orbit 1/Kestrel Orbit 1 Station 1.md` },
		]);
	});

	it("a moon is renamed on its own, in its planet's folder", () => {
		const notes = withMoons();
		const plan = planItemRename(find(notes, "0501-1-m1"), "Phobos", notes, "Alpha");
		expect("renames" in plan && plan.renames).toEqual([{ from: `${P}/Alpha 0501 Orbit 1 Moon 1.md`, to: `${P}/Phobos.md` }]);
		expect(planItemRename(find(notes, "0501-1-m1"), "selene", notes, "Alpha")).toHaveProperty("error");
	});

	it("renaming the sector reaches placeholder moons inside renamed folders", () => {
		const plan = planSectorRename({ oldName: "Alpha", newName: "Beta", root: R, notes: withMoons(), mapPaths: [], sharedMapsFolder: "" });
		if ("error" in plan) throw new Error(plan.error);
		const B = `Sectors/Beta/Jewell/Beta 0501/Beta 0501 Orbit 1`;
		expect(plan.renames).toContainEqual({ from: P, to: B });
		expect(plan.renames).toContainEqual({ from: `${P}/Alpha 0501 Orbit 1 Moon 1.md`, to: `${B}/Beta 0501 Orbit 1 Moon 1.md` });
		expect(plan.renames).toContainEqual({ from: `${P}/Alpha 0501 Orbit 1 Station 1.md`, to: `${B}/Beta 0501 Orbit 1 Station 1.md` });
		expect(plan.renames.some((r) => r.from.endsWith("Selene.md"))).toBe(false);
	});
});
