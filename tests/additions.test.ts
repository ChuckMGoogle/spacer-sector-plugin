import { describe, expect, it } from "vitest";
import { generateSystem, scriptedDice } from "../src/model/generator";
import {
	customOrbit,
	customSystem,
	eventChoices,
	hexLabel,
	nextOrbitNumber,
	planOrbit,
	planSystem,
	subsectorHexes,
	type AdditionContext,
} from "../src/vault/additions";
import { FolderNames } from "../src/vault/layout";
import { indexPlan, renderNote } from "../src/vault/render";
import type { PlannedNote, SectorPlan } from "../src/vault/plan";

/** `taken`: paths of notes and folders already in the vault. */
const context = (taken: string[] = []): AdditionContext => ({
	sector: "Gamma",
	sectorPath: "Sectors/Gamma/Gamma.md",
	seed: 7,
	mapsFolder: "Sectors/Gamma/Maps",
	names: new FolderNames(taken),
});
const SR = "Sectors/Gamma/Spinward Reach";
const SUB = `${SR}/Spinward Reach.md`;
const hex = { subsector: "C", x: 2, y: 3 }; // sector hex 1803

describe("subsector hexes", () => {
	it("lists all 80, labelled with both forms", () => {
		const hexes = subsectorHexes("C");
		expect(hexes).toHaveLength(80);
		expect(hexLabel(hexes[0]!)).toBe("1701 (C 0101)");
		expect(hexLabel(hex)).toBe("1803 (C 0203)");
	});
});

describe("discovered system", () => {
	// Yellow star, 3 orbits: habitable, gas, belt; event 6.
	const system = generateSystem(scriptedDice([2, 1, 2, 4, 1, 3, 4, 3, 5, 6]));
	const added = planSystem(context(), SUB, hex, system, "discovered");
	if ("error" in added) throw new Error(added.error);
	const [sys, ...orbits] = added.notes as [PlannedNote, ...PlannedNote[]];

	it("plans the system and its orbits with placeholders", () => {
		expect(sys.path).toBe(`${SR}/Gamma 1803/Gamma 1803.md`);
		expect(sys.frontmatter).toMatchObject({
			spacer_id: "1803",
			origin: "discovered",
			subsector: `[[${SR}/Spinward Reach|Spinward Reach]]`,
			subsector_hex: "C 0203",
			star: "Yellow Star",
			orbit_count: 3,
		});
		expect(sys.mapPath).toBe("Sectors/Gamma/Maps/Gamma system 1803.svg");
		expect(orbits.map((o) => o.basename)).toEqual(["Gamma 1803 Orbit 1", "Gamma 1803 Orbit 2", "Gamma 1803 Orbit 3"]);
		expect(orbits[0]!.frontmatter).toMatchObject({ kind: "habitable", world_type: "Terrestrial", origin: "discovered" });
		expect(orbits[0]!.frontmatter.size).toBeGreaterThanOrEqual(4);
	});

	it("renders with up-links through the existing notes", () => {
		const ancestors = [
			{ ...sys, path: "Sectors/Gamma/Gamma.md", parentPath: undefined },
			{ ...sys, path: SUB, parentPath: "Sectors/Gamma/Gamma.md" },
		] as PlannedNote[];
		const plan = { notes: [...ancestors, ...added.notes], basePath: "Sectors/Gamma/Gamma.base" } as SectorPlan;
		const body = renderNote(orbits[1]!, plan, indexPlan(plan));
		expect(body).toContain(
			`**Up:** [[Sectors/Gamma/Gamma|Gamma]] › [[${SR}/Spinward Reach|Spinward Reach]] › [[${SR}/Gamma 1803/Gamma 1803|Gamma 1803]]`,
		);
	});

	it("refuses names already in use", () => {
		expect(planSystem(context([`${SR}/gamma 1803`]), SUB, hex, system, "discovered")).toEqual({
			error: `Gamma 1803 is already used in ${SR}.`,
		});
		// The same name in another subsector is fine: each subsector has its own folder.
		expect("notes" in planSystem(context(["Sectors/Gamma/Jewell/Gamma 1803"]), SUB, hex, system, "discovered")).toBe(true);
	});
});

describe("hand-made system and orbits", () => {
	it("makes a named system with no orbits", () => {
		const added = planSystem(context(), SUB, hex, customSystem("neutron", "None"), "custom", "Pulsar: Nine");
		if ("error" in added) throw new Error(added.error);
		expect(added.notes).toHaveLength(1);
		expect(added.notes[0]!.basename).toBe("Pulsar Nine");
		expect(added.notes[0]!.frontmatter).toMatchObject({
			origin: "custom",
			star: "Neutron Star",
			star_kind: "neutron",
			event: "None",
			orbit_count: 0,
			aliases: ["Pulsar: Nine"],
		});
		expect(eventChoices).toContain("None");
	});

	it("makes orbits from the tables", () => {
		const gas = customOrbit({ number: 4, kind: "gas" });
		expect(gas).toEqual({ number: 4, name: "Gas Giant", tags: ["Massive", "Host to Moons"], kind: "gas", roll: 0 });
		const world = customOrbit({ number: 2, kind: "habitable", worldType: "Oceanic", civilization: "Spacefaring", feature: "Extensive Cave Networks" });
		expect(world.planet?.name).toBe("Oceanic");
		expect(world.planet?.civilization.tags).toEqual(["Efficient", "Connected"]);

		const added = planOrbit(context(), { path: `${SR}/Kestrel/Kestrel.md`, basename: "Kestrel", hex: "0501" }, world, "custom");
		if ("error" in added) throw new Error(added.error);
		expect(added.notes[0]!.basename).toBe("Kestrel Orbit 2");
		expect(added.notes[0]!.frontmatter).toMatchObject({ spacer_id: "0501-2", system: `[[${SR}/Kestrel/Kestrel|Kestrel]]`, origin: "custom" });
	});

	it("numbers new orbits after the highest", () => {
		expect(nextOrbitNumber([])).toBe(1);
		expect(nextOrbitNumber([1, 2, 5])).toBe(6);
	});
});
