import { describe, expect, it } from "vitest";
import manifest from "../manifest.json";
import pkg from "../package.json";
import versions from "../versions.json";

describe("release metadata", () => {
	it("uses the settled plugin ID and name", () => {
		expect(manifest.id).toBe("loner-spacer-sector");
		expect(manifest.name).toBe("LonerRPG Spacer Sector");
	});

	it("keeps package.json, manifest.json and versions.json in step", () => {
		expect(manifest.version).toBe(pkg.version);
		expect((versions as Record<string, string>)[manifest.version]).toBe(manifest.minAppVersion);
	});

	it("follows Obsidian's naming rules", () => {
		expect(manifest.id).not.toMatch(/obsidian/i);
		expect(manifest.name).not.toMatch(/obsidian/i);
		expect(manifest.name).not.toMatch(/plugin$/i);
		expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
	});
});
