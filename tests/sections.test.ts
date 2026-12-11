import { describe, expect, it } from "vitest";
import { findSection, insertSectionBefore, parseLocationNotes, replaceSectionBody } from "../src/vault/sections";

const note = "---\na: 1\n---\n\n## Summary\n- x\n\n## Notes\n";

describe("sections", () => {
	it("finds sections and their text", () => {
		expect(findSection(note, "Summary")?.text).toBe("- x");
		expect(findSection(note, "Notes")?.text).toBe("");
		expect(findSection(note, "Missing")).toBeUndefined();
	});

	it("fills an empty Notes section", () => {
		const filled = replaceSectionBody(note, "Notes", "Pirates.\nTwice.");
		expect(filled.endsWith("## Notes\nPirates.\nTwice.\n")).toBe(true);
		expect(findSection(filled, "Notes")?.text).toBe("Pirates.\nTwice.");
	});

	it("keeps later sections when replacing", () => {
		const text = "## Location notes\n\n## Notes\nmine\n";
		const out = replaceSectionBody(text, "Location notes", "- **0101** (A 0101): x");
		expect(out).toBe("## Location notes\n- **0101** (A 0101): x\n\n## Notes\nmine\n");
	});

	it("inserts a section before Notes", () => {
		const out = insertSectionBefore(note, "Location notes", "- **0101** (A 0101): Comet.", "Notes");
		expect(out).toContain("## Location notes\n- **0101** (A 0101): Comet.\n\n## Notes\n");
	});

	it("parses location note lines", () => {
		const parsed = parseLocationNotes("- **1303** (B 0503): Comet.\n- **0101**: Old style\nsomething else");
		expect([...parsed]).toEqual([
			["1303", "Comet."],
			["0101", "Old style"],
		]);
	});
});
