import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { restoreSectorFile } from "../src/model/generator";
import { DEFAULT_SETTINGS } from "../src/settings";
import { DifferentSectorError, planMerge, type ExistingNote } from "../src/vault/merge";
import { planGeneratedSector, planImportedSector } from "../src/vault/sources";

const sample = (): any => JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));

/** A vault holding the sample imported as "Alpha", with no notes written yet. */
function vault(): ExistingNote[] {
	return planImportedSector(sample(), "Alpha", 1, DEFAULT_SETTINGS).notes.map((n) => ({
		path: n.path,
		basename: n.basename,
		spacerType: n.spacerType,
		spacerId: n.spacerId,
		frontmatter: { ...n.frontmatter },
		notes: "",
		...(n.spacerType === "subsector" ? { locationNotes: null } : {}),
	}));
}

function merge(file: any, existing = vault()) {
	const { sector, sectorThreshold } = restoreSectorFile(file);
	return planMerge({ sector: "Alpha", subsectors: sector, threshold: sectorThreshold }, existing);
}

const firstSystemLocation = (file: any) => file.sector.flatMap((s: any) => s.locations).find((l: any) => l.system);
const hexOf = (existing: ExistingNote[]) => existing.find((n) => n.spacerType === "system")!.spacerId;

describe("importing into an existing sector", () => {
	it("changes nothing when the same file comes in again", () => {
		expect(merge(sample())).toEqual({ renames: [], notesFills: [], locationAdds: [], applied: [], differences: [] });
	});

	it("names placeholders, fills empty notes and adds location notes", () => {
		const existing = vault();
		const hex = hexOf(existing);
		const file = sample();
		const loc = firstSystemLocation(file);
		loc.system.name = "Kestrel";
		loc.notes = "Pirates.";
		loc.system.orbits[0].customName = "Haven: Prime";
		loc.system.orbits[0].notes = "Colony.";
		const empty = file.sector[0].locations.find((l: any) => !l.system);
		empty.notes = "Comet.";
		file.sector[2].name = "Spinward Reach";

		const plan = merge(file, existing);
		const renames = Object.fromEntries(plan.renames.map((r) => [r.spacerId, r]));
		expect(renames[hex]).toMatchObject({ fromBasename: `Alpha ${hex}`, toBasename: "Kestrel", toPath: "Sectors/Alpha/Jewell/Kestrel/Kestrel.md" });
		expect(renames[`${hex}-1`]).toMatchObject({ toBasename: "Haven Prime", alias: "Haven: Prime" });
		expect(renames[`${hex}-2`]?.toBasename).toBe("Kestrel Orbit 2");
		expect(renames.C?.toBasename).toBe("Spinward Reach");
		expect(plan.notesFills).toEqual([
			{ path: "Sectors/Alpha/Jewell/Kestrel/Kestrel.md", text: "Pirates." },
			{ path: "Sectors/Alpha/Jewell/Kestrel/Haven Prime.md", text: "Colony." },
		]);
		expect(plan.locationAdds).toEqual([
			{ path: "Sectors/Alpha/Jewell/Jewell.md", lines: [`- **${empty.coordinate}** (A ${empty.coordinate}): Comet.`], sectionExists: false },
		]);
		expect(plan.differences).toEqual([]);
	});

	it("leaves named items and written notes alone, and reports the difference", () => {
		const existing = vault();
		const hex = hexOf(existing);
		const system = existing.find((n) => n.spacerId === hex)!;
		system.basename = "Vega";
		system.path = "Sectors/Alpha/Jewell/Vega/Vega.md";
		system.notes = "My own notes.";
		const orbit = existing.find((n) => n.spacerId === `${hex}-1`)!;
		orbit.frontmatter.kind = orbit.frontmatter.kind === "gas" ? "rocky" : "gas";

		const file = sample();
		const loc = firstSystemLocation(file);
		loc.system.name = "Kestrel";
		loc.notes = "Pirates.";

		const plan = merge(file, existing);
		expect(plan.renames).toEqual([]);
		expect(plan.notesFills).toEqual([]);
		expect(plan.differences).toHaveLength(3);
		expect(plan.differences[0]).toContain('the vault calls it Vega, the file calls it "Kestrel"');
		expect(plan.differences.some((d) => d.includes("kind is"))).toBe(true);
		expect(plan.differences.some((d) => d.includes("already has different notes"))).toBe(true);
	});

	it("doesn't take a name that is already used", () => {
		const file = sample();
		const [a, b] = file.sector.flatMap((s: any) => s.locations).filter((l: any) => l.system);
		a.system.name = "Kestrel";
		b.system.name = "KESTREL";
		const plan = merge(file);
		expect(plan.renames.filter((r) => r.toBasename.toLowerCase() === "kestrel")).toHaveLength(1);
		expect(plan.differences.some((d) => d.includes('"KESTREL" is already used'))).toBe(true);
	});

	it("moves orbits added in play along with their system's name", () => {
		const existing = vault();
		const hex = hexOf(existing);
		existing.push({
			path: `Sectors/Alpha/Jewell/Alpha ${hex}/Alpha ${hex} Orbit 13.md`,
			basename: `Alpha ${hex} Orbit 13`,
			spacerType: "orbit",
			spacerId: `${hex}-13`,
			frontmatter: { origin: "custom", kind: "rocky" },
			notes: "",
		});
		const file = sample();
		firstSystemLocation(file).system.name = "Kestrel";
		const plan = merge(file, existing);
		expect(plan.renames.find((r) => r.spacerId === `${hex}-13`)?.toBasename).toBe("Kestrel Orbit 13");
		expect(plan.differences).toEqual([]);
	});

	it("ignores systems discovered in play", () => {
		const existing = vault();
		existing.push({
			path: "Sectors/Alpha/Alpha Subsector P/Alpha 3240/Alpha 3240.md",
			basename: "Alpha 3240",
			spacerType: "system",
			spacerId: "3240",
			frontmatter: { origin: "discovered" },
			notes: "",
		});
		expect(() => merge(sample(), existing)).not.toThrow();
	});

	it("refuses a different sector", () => {
		const other = planGeneratedSector("Alpha", 6, 99, DEFAULT_SETTINGS).notes.map((n) => ({
			path: n.path,
			basename: n.basename,
			spacerType: n.spacerType,
			spacerId: n.spacerId,
			frontmatter: { ...n.frontmatter },
			notes: "",
		}));
		expect(() => merge(sample(), other)).toThrow(DifferentSectorError);
	});
});
