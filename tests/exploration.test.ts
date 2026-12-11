import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../src/settings";
import { CONTENTS_FILE, emptyHexesOf, explorationOf, revealHex, rollOccupancy, sectorFileText, unexploredSubsectors } from "../src/model/exploration";
import { restoreSectorFile, scriptedDice } from "../src/model/generator";
import { buildModel } from "../src/render/model";
import { renderSectorMap } from "../src/render/sector-map";
import { renderSubsectorMap } from "../src/render/subsector-map";
import { planSystem, type AdditionContext } from "../src/vault/additions";
import { FolderNames } from "../src/vault/layout";
import { planGeneratedSector, planImportedSector } from "../src/vault/sources";

const sample = (): any => JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));

describe("exploration properties", () => {
	it("reads the exploration property", () => {
		expect(explorationOf({ exploration: "revealed" })).toBe("revealed");
		expect(explorationOf({ exploration: "live" })).toBe("live");
		expect(explorationOf({ exploration: "yes" })).toBeUndefined();
		expect(explorationOf({})).toBeUndefined();
	});

	it("reads empty hexes, whether YAML gave text or numbers", () => {
		expect(emptyHexesOf({ empty_hexes: ["0101", 203, " 1303 ", "junk", 12345] })).toEqual(["0101", "0203", "1303"]);
		expect(emptyHexesOf({ empty_hexes: "0405" })).toEqual(["0405"]);
		expect(emptyHexesOf({})).toEqual([]);
	});
});

describe("hidden contents", () => {
	const { sector, sectorThreshold } = restoreSectorFile(sample());

	it("are saved in the web generator's own format", () => {
		const again = restoreSectorFile(JSON.parse(sectorFileText(sector, sectorThreshold)));
		expect(again.sectorThreshold).toBe(sectorThreshold);
		expect(again.sector).toEqual(sector);
	});

	it("reveal a hex's system and notes", () => {
		const withSystem = sector.flatMap((s) => s.locations.filter((l) => l.system).map((l) => ({ subsector: s.id, x: l.x, y: l.y, system: l.system })))[0]!;
		expect(revealHex(sector, withSystem).system).toEqual(withSystem.system);
		const emptyLocation = sector[0]!.locations.find((l) => !l.system)!;
		expect(revealHex(sector, { subsector: "A", x: emptyLocation.x, y: emptyLocation.y }).system).toBeUndefined();
	});

	it("start as subsectors without systems, keeping their names", () => {
		const named = [{ ...sector[0]!, name: "Sword Worlds" }, ...sector.slice(1)];
		const empty = unexploredSubsectors(named);
		expect(empty).toHaveLength(16);
		expect(empty[0]!.name).toBe("Sword Worlds");
		expect(empty.every((s) => s.locations.length === 80 && s.locations.every((l) => !l.system && !l.notes))).toBe(true);
	});
});

describe("the occupancy roll", () => {
	it("finds a system at or above the threshold", () => {
		expect(rollOccupancy(scriptedDice([5]), 5)).toEqual({ roll: 5, occupied: true });
		expect(rollOccupancy(scriptedDice([4]), 5)).toEqual({ roll: 4, occupied: false });
	});
});

describe("starting a sector", () => {
	it("revealed: only the sector and subsectors, with the rolled sector kept whole", () => {
		const plan = planGeneratedSector("Alpha", 5, 99, DEFAULT_SETTINGS, "revealed");
		expect(plan.notes.map((n) => n.spacerType).sort()).toEqual(["sector", ...Array(16).fill("subsector")].sort());
		expect(plan.notes.find((n) => n.spacerType === "sector")?.frontmatter.exploration).toBe("revealed");
		expect(plan.files?.map((f) => f.path)).toEqual([`Sectors/Alpha/${CONTENTS_FILE}`]);
		// The hidden contents are the same sector a full start would create.
		const full = planGeneratedSector("Alpha", 5, 99, DEFAULT_SETTINGS, "full");
		const hidden = restoreSectorFile(JSON.parse(plan.files![0]!.text));
		const hiddenSystems = hidden.sector.flatMap((s) => s.locations.filter((l) => l.system)).length;
		expect(hiddenSystems).toBe(full.notes.filter((n) => n.spacerType === "system").length);
	});

	it("live: only the sector and subsectors, and nothing hidden", () => {
		const plan = planGeneratedSector("Alpha", 5, 99, DEFAULT_SETTINGS, "live");
		expect(plan.notes).toHaveLength(17);
		expect(plan.files ?? []).toEqual([]);
		const sectorNote = plan.notes.find((n) => n.spacerType === "sector")!;
		expect(sectorNote.frontmatter).toMatchObject({ exploration: "live", threshold: 5 });
		expect(sectorNote.summary.join(" ")).toContain("Exploration");
	});

	it("imported and revealed: subsector names now, the rest hidden", () => {
		const file = sample();
		file.sector[1].name = "Sword Worlds";
		const plan = planImportedSector(file, "Alpha", 1, DEFAULT_SETTINGS, "revealed");
		expect(plan.notes).toHaveLength(17);
		expect(plan.notes.some((n) => n.basename === "Sword Worlds")).toBe(true);
		expect(plan.files).toHaveLength(1);
	});
});

describe("maps of an exploration sector", () => {
	const plan = planGeneratedSector("Alpha", 5, 99, DEFAULT_SETTINGS, "live");
	const notes = plan.notes.map((n) => (n.spacerId === "A" ? { ...n, frontmatter: { ...n.frontmatter, empty_hexes: ["0101", "0201"] } } : n));
	const model = buildModel("Alpha", notes);

	it("knows which hexes are explored", () => {
		expect(model.exploration).toBe("live");
		expect([...model.explored].sort()).toEqual(["0101", "0201"]);
	});

	it("shade the hexes not explored", () => {
		const sectorSvg = renderSectorMap(model);
		expect(sectorSvg).toContain('id="hex-0101" data-hex="0101" data-subsector="A" data-explored="true"');
		expect(sectorSvg).toContain('id="hex-0301" data-hex="0301" data-subsector="A" data-explored="false"');
		expect(sectorSvg).toContain("2 of 1,280 hexes explored");
		const subsectorSvg = renderSubsectorMap(model, "A");
		expect(subsectorSvg.match(/data-explored="false"/g)).toHaveLength(78);
	});

	it("leave a fully rolled sector's maps as they were", () => {
		const full = buildModel("Alpha", planGeneratedSector("Alpha", 5, 99, DEFAULT_SETTINGS).notes);
		expect(renderSectorMap(full)).not.toContain("data-explored");
	});
});

describe("revealing a system with names", () => {
	const context: AdditionContext = {
		sector: "Alpha",
		sectorPath: "Sectors/Alpha/Alpha.md",
		seed: 1,
		mapsFolder: "Sectors/Alpha/Maps",
		names: new FolderNames(["Sectors/Alpha/Alpha Subsector A/Kestrel/Kestrel.md", "Sectors/Alpha/Alpha Subsector A/Kestrel"]),
	};
	const { sector } = restoreSectorFile(sample());
	const found = sector.flatMap((s) => s.locations.filter((l) => l.system).map((l) => ({ local: { subsector: s.id, x: l.x, y: l.y }, system: l.system! })))[0]!;

	it("falls back to the placeholder when the name is taken, keeping it as an alias", () => {
		const system = { ...found.system, name: "Kestrel", orbits: found.system.orbits.map((o, i) => (i === 0 ? { ...o, customName: "Haven" } : o)) };
		const added = planSystem(context, "Sectors/Alpha/Alpha Subsector A/Alpha Subsector A.md", found.local, system, "generated", { wantedName: "Kestrel", fallBack: true });
		if ("error" in added) throw new Error(added.error);
		const [systemNote, firstOrbit] = added.notes;
		expect(systemNote!.basename).toBe(systemNote!.placeholder);
		expect(systemNote!.frontmatter.aliases).toEqual(["Kestrel"]);
		expect(systemNote!.frontmatter.origin).toBe("generated");
		expect(firstOrbit!.basename).toBe("Haven");
	});

	it("still refuses a taken name for a system made by hand", () => {
		expect(planSystem(context, "Sectors/Alpha/Alpha Subsector A/Alpha Subsector A.md", found.local, found.system, "custom", "Kestrel")).toHaveProperty("error");
	});
});
