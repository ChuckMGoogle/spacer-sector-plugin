import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../src/settings";
import { orbitKinds, starKinds } from "../src/model/generator";
import { noteLink } from "../src/vault/layout";
import type { PlannedNote, SectorPlan } from "../src/vault/plan";
import { planGeneratedSector, planImportedSector } from "../src/vault/sources";

const sample = (): any => JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));
const SEED = 12345;

function byType(plan: SectorPlan, type: PlannedNote["spacerType"]): PlannedNote[] {
	return plan.notes.filter((n) => n.spacerType === type);
}

function byId(plan: SectorPlan, id: string): PlannedNote {
	const note = plan.notes.find((n) => n.spacerId === id);
	if (!note) throw new Error(`No note ${id}`);
	return note;
}

describe("importing the sample export", () => {
	const plan = planImportedSector(sample(), "Alpha", SEED, DEFAULT_SETTINGS);
	const systems = byType(plan, "system");
	const orbits = byType(plan, "orbit");

	it("plans one note per sector, subsector, system and orbit", () => {
		expect(byType(plan, "sector")).toHaveLength(1);
		expect(byType(plan, "subsector")).toHaveLength(16);
		expect(systems).toHaveLength(207);
		expect(orbits).toHaveLength(1497);
		expect(new Set(plan.notes.map((n) => n.path.toLowerCase())).size).toBe(plan.notes.length);
		expect(new Set(plan.notes.map((n) => n.spacerId)).size).toBe(plan.notes.length);
		expect(plan.warnings).toEqual([]);
	});

	it("nests subsectors, systems and orbits in folders, beside the sector's own files", () => {
		const folders = plan.folders;
		expect(folders.slice(0, 2)).toEqual(["Sectors/Alpha", "Sectors/Alpha/Maps"]);
		expect(folders).toContain("Sectors/Alpha/Jewell");
		expect(new Set(folders).size).toBe(folders.length);
		expect(plan.basePath).toBe("Sectors/Alpha/Alpha.base");
		expect(byId(plan, "S").path).toBe("Sectors/Alpha/Alpha.md");
		const byPath = new Map(plan.notes.map((n) => [n.path, n]));
		const dir = (path: string) => path.slice(0, path.lastIndexOf("/"));
		for (const note of plan.notes) {
			switch (note.spacerType) {
				case "subsector":
					expect(note.path).toBe(`Sectors/Alpha/${note.basename}/${note.basename}.md`);
					break;
				case "system": {
					const subsector = byPath.get(note.parentPath!)!;
					expect(note.path).toBe(`${dir(subsector.path)}/${note.basename}/${note.basename}.md`);
					expect(folders).toContain(dir(note.path));
					break;
				}
				case "orbit": {
					const system = byPath.get(note.parentPath!)!;
					expect(note.path).toBe(`${dir(system.path)}/${note.basename}.md`);
					break;
				}
			}
		}
	});

	it("plans the sector, subsector and system maps", () => {
		expect(plan.mapPaths).toHaveLength(1 + 16 + 207);
		expect(new Set(plan.mapPaths).size).toBe(plan.mapPaths.length);
		expect(byId(plan, "S").mapPath).toBe("Sectors/Alpha/Maps/Alpha sector.svg");
		expect(byId(plan, "B").mapPath).toBe("Sectors/Alpha/Maps/Alpha subsector B.svg");
		expect(orbits.every((o) => o.mapPath === undefined)).toBe(true);
	});

	it("uses subsector names from the export, and placeholders elsewhere", () => {
		expect(byId(plan, "A").basename).toBe("Jewell");
		expect(byId(plan, "B").basename).toBe("Sword Worlds");
		expect(byId(plan, "C").basename).toBe("Alpha Subsector C");
		expect(byId(plan, "C").placeholder).toBe("Alpha Subsector C");
		expect(systems.every((s) => s.basename === s.placeholder)).toBe(true);
		expect(orbits.every((o) => o.basename === o.placeholder)).toBe(true);
	});

	it("matches every system to the export", () => {
		const file = sample();
		let checked = 0;
		file.sector.forEach((subsector: any, index: number) => {
			for (const location of subsector.locations) {
				if (!location.system) continue;
				const x = location.x + 8 * (index % 4);
				const y = location.y + 10 * Math.floor(index / 4);
				const hex = String(x).padStart(2, "0") + String(y).padStart(2, "0");
				const note = byId(plan, hex);
				const fm = note.frontmatter;
				expect(note.basename).toBe(`Alpha ${hex}`);
				expect(fm.subsector_hex).toBe(`${subsector.id} ${location.coordinate}`);
				expect(fm.subsector).toBe(noteLink(byId(plan, subsector.id).path));
				expect(fm.star).toBe(location.system.star.name);
				expect(fm.event).toBe(location.system.event.name);
				expect(fm.orbit_count).toBe(location.system.orbits.length);
				for (const orbit of location.system.orbits) {
					const o = byId(plan, `${hex}-${orbit.number}`);
					expect(o.basename).toBe(`Alpha ${hex} Orbit ${orbit.number}`);
					expect(o.frontmatter.kind).toBe(orbit.kind);
					expect(o.frontmatter.system).toBe(noteLink(note.path));
					expect(o.parentPath).toBe(note.path);
					if (orbit.planet) {
						expect(o.frontmatter.world_type).toBe(orbit.planet.name);
						expect(o.frontmatter.civilization).toBe(orbit.planet.civilization.name);
						expect(o.frontmatter.feature).toBe(orbit.planet.feature.name);
					}
					checked++;
				}
			}
		});
		expect(checked).toBe(1497);
	});

	it("writes consistent front matter", () => {
		const sectorLink = noteLink("Sectors/Alpha/Alpha.md");
		expect(sectorLink).toBe("[[Sectors/Alpha/Alpha|Alpha]]");
		expect(byId(plan, "S").frontmatter).toEqual({
			spacer_type: "sector",
			spacer_id: "S",
			origin: "imported",
			sector_seed: SEED,
			threshold: 6,
		});
		for (const note of plan.notes) {
			expect(note.frontmatter.spacer_type).toBe(note.spacerType);
			expect(note.frontmatter.spacer_id).toBe(note.spacerId);
			expect(note.frontmatter.origin).toBe("imported");
			if (note.spacerType !== "sector") expect(note.frontmatter.sector).toBe(sectorLink);
			expect(note.frontmatter.aliases).toBeUndefined();
		}
		for (const s of systems) expect(starKinds).toContain(s.frontmatter.star_kind);
		for (const o of orbits) {
			const kind = o.frontmatter.kind as (typeof orbitKinds)[number];
			expect(orbitKinds).toContain(kind);
			expect("world_type" in o.frontmatter).toBe(kind === "habitable" || kind === "rocky");
			if (kind === "rocky") expect(o.frontmatter.world_type).toBe("Barren");
			const mapped = kind === "rocky" || kind === "habitable";
			expect("size" in o.frontmatter).toBe(mapped);
			if (mapped) {
				const size = o.frontmatter.size as number;
				expect(o.frontmatter.diameter_km).toBe(size * 1600);
			}
		}
	});

	it("gives the same plan for the same seed", () => {
		expect(planImportedSector(sample(), "Alpha", SEED, DEFAULT_SETTINGS)).toEqual(plan);
		const other = planImportedSector(sample(), "Alpha", SEED + 1, DEFAULT_SETTINGS);
		const sizes = (p: SectorPlan) => byType(p, "orbit").map((o) => o.frontmatter.size);
		expect(sizes(other)).not.toEqual(sizes(plan));
	});

	it("refuses a file that isn't an export", () => {
		expect(() => planImportedSector({ format: "something-else" }, "Alpha", SEED, DEFAULT_SETTINGS)).toThrow();
	});
});

describe("names and notes from an export", () => {
	// A copy of the sample with names and notes added.
	const file = sample();
	const subsectorA = file.sector[0];
	const systemLocations = file.sector.flatMap((s: any) => s.locations).filter((l: any) => l.system);
	const [first, second, third] = systemLocations;
	first.system.name = "Kestrel";
	first.notes = "  Pirates seen here.  ";
	first.system.orbits[0].customName = "Haven: Prime";
	first.system.orbits[0].notes = "Colony founded 3102.";
	second.system.name = "kestrel"; // same name, different case
	third.system.name = "Alpha 0101 Orbit 1"; // nonsense, but must not collide
	const empty = subsectorA.locations.find((l: any) => !l.system);
	empty.notes = "Rogue comet.";
	file.sector[2].name = "Sword Worlds"; // same as subsector B

	const plan = planImportedSector(file, "Alpha", SEED, DEFAULT_SETTINGS);
	const firstHex = systemLocations.length && byType(plan, "system")[0]!.spacerId;

	it("names notes and keeps sanitized originals as aliases", () => {
		const kestrel = byId(plan, firstHex as string);
		expect(kestrel.basename).toBe("Kestrel");
		expect(kestrel.placeholder).toBe(`Alpha ${firstHex}`);
		expect(kestrel.notes).toBe("Pirates seen here.");
		const haven = byId(plan, `${firstHex}-1`);
		expect(haven.basename).toBe("Haven Prime");
		expect(haven.frontmatter.aliases).toEqual(["Haven: Prime"]);
		expect(haven.notes).toBe("Colony founded 3102.");
	});

	it("lets unnamed orbits follow their system's name", () => {
		expect(byId(plan, `${firstHex}-2`).basename).toBe("Kestrel Orbit 2");
	});

	it("keeps placeholders when a name is already taken", () => {
		const secondNote = byType(plan, "system")[1]!;
		expect(secondNote.basename).toBe(secondNote.placeholder);
		expect(secondNote.frontmatter.aliases).toEqual(["kestrel"]);
		expect(byId(plan, "C").basename).toBe("Alpha Subsector C");
		expect(byId(plan, "C").frontmatter.aliases).toEqual(["Sword Worlds"]);
		expect(plan.warnings).toHaveLength(2);
		expect(new Set(plan.notes.map((n) => n.path.toLowerCase())).size).toBe(plan.notes.length);
	});

	it("puts notes from empty hexes on the subsector note", () => {
		const local = empty.coordinate as string;
		expect(byId(plan, "A").locationNotes).toEqual([{ hex: local, subsectorHex: `A ${local}`, text: "Rogue comet." }]);
		expect(byId(plan, "B").locationNotes).toBeUndefined();
	});
});

describe("generating a sector", () => {
	it("is repeatable from its seed", () => {
		const a = planGeneratedSector("Beta", 5, 777, DEFAULT_SETTINGS);
		expect(planGeneratedSector("Beta", 5, 777, DEFAULT_SETTINGS)).toEqual(a);
		expect(planGeneratedSector("Beta", 5, 778, DEFAULT_SETTINGS)).not.toEqual(a);
		expect(byId(a, "S").frontmatter).toMatchObject({ origin: "generated", sector_seed: 777, threshold: 5 });
	});

	it("follows the threshold", () => {
		const count = (t: number) => byType(planGeneratedSector("Beta", t, 777, DEFAULT_SETTINGS), "system").length;
		expect(count(1)).toBe(1280);
		expect(count(6)).toBeLessThan(count(4));
	});

	it("needs a usable name", () => {
		expect(() => planGeneratedSector(" ?/ ", 6, 1, DEFAULT_SETTINGS)).toThrow();
		const plan = planGeneratedSector("Far: Reach", 6, 1, DEFAULT_SETTINGS);
		expect(plan.sector).toBe("Far Reach");
		expect(byId(plan, "S").frontmatter.aliases).toEqual(["Far: Reach"]);
	});

	it("honours shared map and base folders", () => {
		const settings = { ...DEFAULT_SETTINGS, sectorsFolder: "Campaign/Sectors/", mapsFolder: "09 - Assets/Maps", basesFolder: "10 - Bases" };
		const plan = planGeneratedSector("Beta", 6, 1, settings);
		expect(plan.folders.slice(0, 3)).toEqual(["Campaign/Sectors/Beta", "09 - Assets/Maps", "10 - Bases"]);
		expect(plan.folders).toContain("Campaign/Sectors/Beta/Beta Subsector A");
		expect(plan.basePath).toBe("10 - Bases/Beta.base");
		expect(byId(plan, "S").mapPath).toBe("09 - Assets/Maps/Beta sector.svg");
	});
});
