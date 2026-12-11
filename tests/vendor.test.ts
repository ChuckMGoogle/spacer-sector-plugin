import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The generator repo is a sibling checkout. It isn't there in CI, so the check
// only runs locally.
const upstream = new URL("../../LonerSpacerSystemGenerator/js/generator.js", import.meta.url);
const copy = new URL("../src/vendor/generator.js", import.meta.url);

describe("vendored generator", () => {
	it.skipIf(!existsSync(upstream))("matches js/generator.js in LonerSpacerSystemGenerator", () => {
		const same = readFileSync(copy, "utf8") === readFileSync(upstream, "utf8");
		expect(
			same,
			"src/vendor/generator.js differs from the generator repo. If the change should come across, copy the file again and update generator.d.ts.",
		).toBe(true);
	});
});
