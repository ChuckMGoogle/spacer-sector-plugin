import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { DEFAULT_SETTINGS } from "../src/settings";
import { renderBase } from "../src/vault/base";
import type { PlannedNote, SectorPlan } from "../src/vault/plan";
import { indexPlan, renderFrontmatter, renderNote } from "../src/vault/render";
import { planImportedSector } from "../src/vault/sources";

const sample = (): any => JSON.parse(readFileSync(new URL("../docs/loner-spacer-sector.json", import.meta.url), "utf8"));

function split(markdown: string): { frontmatter: unknown; body: string } {
	const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(markdown);
	if (!match) throw new Error("No front matter");
	return { frontmatter: parse(match[1] as string), body: match[2] as string };
}

const byId = (plan: SectorPlan, id: string): PlannedNote => plan.notes.find((n) => n.spacerId === id) as PlannedNote;

describe("renderFrontmatter", () => {
	it("keeps types through a YAML round trip", () => {
		const fm = { hex: "0101", answer: "yes", label: "a: b # c", n: 6, aliases: ['Haven: "Prime"'] };
		expect(parse(renderFrontmatter(fm).replace(/^---\n|\n---$/g, ""))).toEqual(fm);
	});
});

describe("rendering the sample sector", () => {
	const file = sample();
	const firstSystem = file.sector.flatMap((s: any) => s.locations).find((l: any) => l.system);
	firstSystem.notes = "Pirates seen here.\nTwice.";
	file.sector[0].locations.find((l: any) => !l.system).notes = "Rogue comet.";
	const plan = planImportedSector(file, "Alpha", 1, DEFAULT_SETTINGS);
	const byPath = indexPlan(plan);

	it("writes front matter that parses back to the plan", () => {
		for (const note of plan.notes) {
			expect(split(renderNote(note, plan, byPath)).frontmatter).toEqual(note.frontmatter);
		}
	});

	it("renders a system note", () => {
		const system = plan.notes.find((n) => n.spacerType === "system") as PlannedNote;
		const { body } = split(renderNote(system, plan, byPath));
		expect(body).toContain("**Up:** [[Sectors/Alpha/Alpha|Alpha]] › [[Sectors/Alpha/Jewell/Jewell|Jewell]]");
		expect(body).toContain(`![[Sectors/Alpha/Maps/Alpha system ${system.spacerId}.svg]]`);
		expect(body).toContain("- **Star:** ");
		expect(body).toContain("## Orbits\n![[Sectors/Alpha/Alpha.base#Orbits here]]");
		expect(body.endsWith("## Notes\nPirates seen here.\nTwice.\n")).toBe(true);
	});

	it("renders an orbit note without a map or children", () => {
		const orbit = plan.notes.find((n) => n.spacerType === "orbit" && n.frontmatter.kind === "habitable") as PlannedNote;
		const { body } = split(renderNote(orbit, plan, byPath));
		expect(body.match(/\[\[/g)).toHaveLength(3); // sector › subsector › system
		expect(body).not.toContain("![[");
		expect(body).toContain("**World type:** ");
		expect(body).toContain("**Civilization:** ");
		expect(body.endsWith("## Notes\n\n")).toBe(true);
	});

	it("renders the sector and subsector notes", () => {
		const sector = split(renderNote(byId(plan, "S"), plan, byPath)).body;
		expect(sector).not.toContain("**Up:**");
		expect(sector).toContain("![[Sectors/Alpha/Alpha.base#Subsectors]]");
		expect(sector).toContain("roll of 6");
		const subsector = split(renderNote(byId(plan, "A"), plan, byPath)).body;
		expect(subsector).toContain("sector hexes 0101–0810");
		expect(subsector).toContain("![[Sectors/Alpha/Alpha.base#Systems here]]");
		expect(subsector).toMatch(/## Location notes\n- \*\*\d{4}\*\* \(A \d{4}\): Rogue comet\./);
		const d = split(renderNote(byId(plan, "D"), plan, byPath)).body;
		expect(d).toContain("sector hexes 2501–3210");
	});

	it("writes a .base file that parses and names every embedded view", () => {
		const base = parse(renderBase(plan));
		expect(base.filters.and[0]).toBe('file.path.startsWith("Sectors/Alpha/")');
		const names = base.views.map((v: { name: string }) => v.name);
		expect(names).toEqual(["Subsectors", "Systems here", "Orbits here", "Moons here", "Systems", "Worlds", "Unnamed", "Discoveries"]);
		for (const note of plan.notes) {
			if (note.children) expect(names).toContain(note.children.view);
		}
		expect(base.views[2].filters.and).toContain("system.asFile() == this.file");
		expect(typeof base.formulas.placeholder).toBe("string");
	});
});
